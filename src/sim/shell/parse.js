/** Bash lexer and parser. parse(src) -> syntax tree. Throws Incomplete when more input is needed (open quote, missing `done`). */

export class Incomplete extends Error {}
export class ShellSyntaxError extends Error { constructor(msg, ln) { super(msg); this.ln = ln; } }

const OPS = ["&>>", "<<<", "<<-", "&&", "||", ";;", "<<", ">>", "&>", ">&", "<&", ">|", "|&", ";", "&", "|", "<", ">", "(", ")"];
const REDIR = new Set(["&>>", "<<<", ">>", "&>", ">&", "<&", ">|", "<", ">"]);
const KEYWORDS = new Set(["if", "then", "elif", "else", "fi", "for", "while", "until", "do", "done", "case", "esac", "in", "function", "{", "}", "!", "time"]);
const LEADS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "{", "time"]);
const NAME = /^[A-Za-z_]\w*/;

/** Index just past the `)` that closes the group starting at i. */
function closeParen(s, i) {
  for (let d = 1; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "'") { i = s.indexOf("'", i + 1); if (i < 0) break; }
    else if (c === '"') { i = closeQuote(s, i + 1); }
    else if (c === "(") d++;
    else if (c === ")" && --d === 0) return i + 1;
  }
  throw new Incomplete("(");
}
function closeQuote(s, i) {
  for (; i < s.length; i++) {
    if (s[i] === "\\") i++;
    else if (s[i] === '"') return i;
    else if (s[i] === "$" && s[i + 1] === "(") i = closeParen(s, i + 2) - 1;
  }
  throw new Incomplete('"');
}
function closeBrace(s, i) {
  for (let d = 1; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "'") { const j = s.indexOf("'", i + 1); if (j > 0) i = j; }
    else if (c === '"') i = closeQuote(s, i + 1);
    else if (c === "{") d++;
    else if (c === "}" && --d === 0) return i;
  }
  throw new Incomplete("{");
}

const ANSI_C = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', a: "\x07", e: "\x1b", 0: "\0" };

/** Parse the `$...` or backtick at s[i]. Returns { part, i } or null when the dollar is literal. */
function dollar(s, i, q) {
  if (s[i] === "`") {
    let j = i + 1, src = "";
    for (; j < s.length && s[j] !== "`"; j++) { if (s[j] === "\\" && "`\\$".includes(s[j + 1])) j++; src += s[j]; }
    if (j >= s.length) throw new Incomplete("`");
    return { part: { k: "c", src, q }, i: j + 1 };
  }
  const r = s.slice(i + 1);
  if (r.startsWith("((")) {
    const j = closeParen(s, i + 2);
    if (s[j - 2] === ")") return { part: { k: "a", src: s.slice(i + 3, j - 2), q }, i: j };
  }
  if (r[0] === "(") { const j = closeParen(s, i + 2); return { part: { k: "c", src: s.slice(i + 2, j - 1), q }, i: j }; }
  if (r[0] === "{") { const j = closeBrace(s, i + 2); return { part: { k: "v", ...param(s.slice(i + 2, j)), q }, i: j + 1 }; }
  if (r[0] === "'" && !q) {
    let j = i + 2, v = "";
    for (; j < s.length && s[j] !== "'"; j++) { if (s[j] === "\\") { j++; v += ANSI_C[s[j]] ?? "\\" + s[j]; } else v += s[j]; }
    if (j >= s.length) throw new Incomplete("'");
    return { part: { k: "s", v, q: 1 }, i: j + 1 };
  }
  const m = NAME.exec(r) || /^[0-9?$!#@*-]/.exec(r);
  return m ? { part: { k: "v", name: m[0], q }, i: i + 1 + m[0].length } : null;
}
/** The inside of ${...}. */
function param(t) {
  let m = /^#([A-Za-z_]\w*|[@*]|\d+)(?:\[([^\]]*)\])?$/.exec(t);
  if (m) return { name: m[1], idx: m[2], len: true };
  m = /^!([A-Za-z_]\w*)$/.exec(t);
  if (m) return { name: m[1], ref: true };
  m = /^([A-Za-z_]\w*|\d+|[@*#?$!-])(?:\[([^\]]*)\])?(:-|:=|:\?|:\+|##|%%|\/\/|\/#|\/%|\^\^|,,|[-=?+#%\/^,:])?([\s\S]*)$/.exec(t);
  if (!m || (!m[3] && m[4])) return { name: t, bad: true };
  return { name: m[1], idx: m[2], op: m[3], arg: m[4] };
}

/** Parts of a double-quoted string or heredoc body. */
export function quotedParts(s, heredoc = false) {
  const parts = []; let lit = "";
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && (heredoc ? "$`\\\n" : '$`"\\\n').includes(s[i + 1])) { if (s[i + 1] !== "\n") lit += s[i + 1]; i += 2; continue; }
    if (c === "$" || c === "`") {
      const d = dollar(s, i, 1);
      if (d) { if (lit) { parts.push({ k: "s", v: lit, q: 1 }); lit = ""; } parts.push(d.part); i = d.i; continue; }
    }
    lit += c; i++;
  }
  if (lit || !parts.length) parts.push({ k: "s", v: lit, q: 1 });
  return parts;
}

/** Read one shell word starting at i. `regex` keeps ( ) | < > as ordinary text, for the right side of =~. */
function readWord(s, i, regex = false) {
  const start = i, parts = []; let lit = "", depth = 0;
  const flush = () => { if (lit) { parts.push({ k: "s", v: lit, q: 0 }); lit = ""; } };
  while (i < s.length) {
    const c = s[i];
    if (regex) { if (/\s/.test(c) && !depth) break; if (c === "(") depth++; if (c === ")") { if (!depth) break; depth--; } }
    else if (c === "(" && /^[A-Za-z_]\w*\+?=$/.test(lit) && !parts.length) {      // name=(array elements)
      i++; const words = [];
      for (;;) {
        while (i < s.length && /\s/.test(s[i])) i++;
        if (i >= s.length) throw new Incomplete("(");
        if (s[i] === ")") { i++; break; }
        const w = readWord(s, i);
        if (w.i === i) throw new ShellSyntaxError(`syntax error near unexpected token \`${s[i]}'`);
        words.push(w.word); i = w.i;
      }
      flush(); parts.push({ k: "arr", words }); break;
    } else if ((c === "<" || c === ">") && s[i + 1] === "(") {      // <(command): its output as a file
      const j = closeParen(s, i + 2); flush(); parts.push({ k: "fd", src: s.slice(i + 2, j - 1), to: c === ">" }); i = j; continue;
    } else if (/[\s;&|<>()]/.test(c)) break;
    if (c === "\\") {
      if (i + 1 >= s.length) throw new Incomplete("\\");
      if (s[i + 1] !== "\n") { flush(); parts.push({ k: "s", v: regex ? "\\" + s[i + 1] : s[i + 1], q: regex ? 0 : 1 }); }
      i += 2;
    } else if (c === "'") {
      const j = s.indexOf("'", i + 1); if (j < 0) throw new Incomplete("'");
      flush(); parts.push({ k: "s", v: s.slice(i + 1, j), q: 1 }); i = j + 1;
    } else if (c === '"') {
      const j = closeQuote(s, i + 1);
      flush(); parts.push(...quotedParts(s.slice(i + 1, j))); i = j + 1;
    } else if (c === "$" || c === "`") {
      const d = dollar(s, i, 0);
      if (d) { flush(); parts.push(d.part); i = d.i; } else { lit += c; i++; }
    } else { lit += c; i++; }
  }
  flush();
  return { word: { parts, raw: s.slice(start, i) }, i };
}

function lex(s, bodies) {
  const toks = [], pend = []; let i = 0, ln = 1, lp = 0;
  const line = at => { while (lp < at) if (s[lp++] === "\n") ln++; return ln; };
  const push = t => { t.ln = line(i); t.at = i; toks.push(t); }, ended = () => { const t = toks[toks.length - 1]; if (t) t.end ??= i; };
  const bare = t => t?.t === "word" && t.w.parts.length === 1 && t.w.parts[0].k === "s" && !t.w.parts[0].q ? t.w.parts[0].v : null;
  const atCommand = () => { const p = toks[toks.length - 1]; return !p || p.t === "nl" || (p.t === "op" && !REDIR.has(p.v)) || LEADS.has(bare(p)); };
  while (i < s.length) {
    const c = s[i]; ended();
    if (c === " " || c === "\t" || c === "\r") { i++; continue; }
    if (c === "\\" && s[i + 1] === "\n") { i += 2; if (i >= s.length) throw new Incomplete("\\"); continue; }
    if (c === "#") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "\n") {
      push({ t: "nl" }); i++;
      for (const h of pend.splice(0)) {
        const from = i; let body = "", done = false;
        while (i < s.length) {
          let e = s.indexOf("\n", i); if (e < 0) e = s.length;
          let l = s.slice(i, e); i = Math.min(e + 1, s.length);
          if (h.strip) l = l.replace(/^\t+/, "");
          if (l === h.delim) { done = true; break; }
          body += l + "\n";
        }
        if (!done) throw new Incomplete("heredoc");
        h.tok.body = body; bodies?.push([from, i]);
      }
      continue;
    }
    if (s.startsWith("((", i) && (atCommand() || bare(toks[toks.length - 1]) === "for")) {
      const j = closeParen(s, i + 1);
      if (s[j - 2] === ")") { push({ t: "arith", src: s.slice(i + 2, j - 2) }); i = j; continue; }
    }
    const io = /^(\d)(?=[<>])/.exec(s.slice(i, i + 2));
    if (io && (i === 0 || /[\s;&|(]/.test(s[i - 1]))) { push({ t: "fd", v: +io[1] }); i++; continue; }
    const op = /^[<>]\($/.test(s.slice(i, i + 2)) ? null : OPS.find(o => s.startsWith(o, i));
    if (op) {
      if (op === "<<" || op === "<<-") {
        i += op.length; while (s[i] === " " || s[i] === "\t") i++;
        const w = readWord(s, i); i = w.i;
        const tok = { t: "here", quoted: w.word.parts.some(p => p.q), body: "" };
        push(tok); pend.push({ tok, strip: op === "<<-", delim: w.word.parts.map(p => p.v ?? "").join("") });
        continue;
      }
      push({ t: "op", v: op }); i += op.length; continue;
    }
    const cmd = atCommand(), { word, i: j } = readWord(s, i);
    if (cmd && word.raw === "[[") {
      const start = i; const items = []; i = j;
      for (;;) {
        while (i < s.length && /\s/.test(s[i])) i++;
        if (i >= s.length) throw new Incomplete("[[");
        const o = ["&&", "||", "(", ")", "<", ">"].find(x => s.startsWith(x, i));
        if (o) { items.push({ op: o }); i += o.length; continue; }
        const w = readWord(s, i, items[items.length - 1]?.w?.raw === "=~"); i = w.i;
        if (w.word.raw === "]]") break;
        items.push({ w: w.word });
      }
      toks.push({ t: "cond", items, ln: line(start), at: start }); continue;
    }
    push({ t: "word", w: word }); i = j;
  }
  if (pend.length) throw new Incomplete("heredoc");
  ended(); toks.push({ t: "eof", ln: line(s.length) });
  return toks;
}

/** Where the heredoc bodies are in a source text: [[from, to], ...] */
export function heredocs(s) { const L = []; try { lex(s, L); } catch { /* whatever was read before the mistake */ } return L; }

class Parser {
  constructor(src) { this.src = src; this.k = lex(src); this.i = 0; }
  get cur() { return this.k[this.i]; }
  kw(t = this.cur) { if (t.t !== "word" || t.w.parts.length !== 1) return null; const p = t.w.parts[0]; return p.k === "s" && !p.q && KEYWORDS.has(p.v) ? p.v : null; }
  isOp(v) { return this.cur.t === "op" && this.cur.v === v; }
  text(t) { return t.t === "eof" ? "newline" : t.t === "nl" ? "newline" : t.t === "word" ? t.w.raw : t.v ?? t.t; }
  fail(t = this.cur) {
    if (t.t === "eof") throw new Incomplete("eof");
    throw new ShellSyntaxError(`syntax error near unexpected token \`${this.text(t)}'`, t.ln);
  }
  skipNl() { while (this.cur.t === "nl") this.i++; }
  expect(word) { this.skipNl(); if (this.kw() !== word) this.fail(); this.i++; }

  list(stop = []) {
    const items = [];
    for (;;) {
      while (this.cur.t === "nl") this.i++;
      if (this.cur.t === "eof" || stop.includes(this.kw()) || (this.cur.t === "op" && (this.cur.v === ")" || this.cur.v === ";;"))) break;
      const node = this.andor();
      let bg = false;
      if (this.isOp("&")) { bg = true; this.i++; } else if (this.isOp(";")) this.i++;
      else if (this.cur.t !== "nl" && this.cur.t !== "eof" && !this.isOp(")") && !this.isOp(";;") && !stop.includes(this.kw())) this.fail();
      items.push({ node, bg });
    }
    return { k: "list", items };
  }
  body(stop) { const l = this.list(stop); if (!l.items.length) this.fail(); return l; }
  /** Give a node its own text, without the rest of the line. That is what `jobs` calls it. */
  named(n, from) { n.job = this.src.slice(this.k[from].at, this.k[this.i - 1].end).replace(/\\\n\s*/g, ""); return n; }
  andor() {
    const from = this.i, first = this.pipeline(), rest = [];
    while (this.isOp("&&") || this.isOp("||")) { const op = this.cur.v; this.i++; this.skipNl(); rest.push({ op, node: this.pipeline() }); }
    return rest.length ? this.named({ k: "andor", first, rest }, from) : first;
  }
  pipeline() {
    const from = this.i; let neg = false, timed = false;
    for (;;) { const w = this.kw(); if (w === "!") { neg = !neg; this.i++; } else if (w === "time") { timed = true; this.i++; } else break; }
    const cmds = [this.command()];
    while (this.isOp("|") || this.isOp("|&")) { if (this.cur.v === "|&") cmds[cmds.length - 1].both = true; this.i++; this.skipNl(); cmds.push(this.command()); }
    return this.named(cmds.length > 1 || neg || timed ? { k: "pipe", cmds, neg, timed } : cmds[0], from);
  }
  redirs(into) {
    for (;;) {
      let fd = null;
      if (this.cur.t === "fd") { fd = this.cur.v; this.i++; }
      if (this.cur.t === "here") { into.push({ fd: fd ?? 0, op: "<<", body: this.cur.body, quoted: this.cur.quoted }); this.i++; continue; }
      if (this.cur.t === "op" && REDIR.has(this.cur.v)) {
        const op = this.cur.v; this.i++;
        if (this.cur.t === "fd") { into.push({ fd, op, word: { parts: [{ k: "s", v: String(this.cur.v), q: 0 }] } }); this.i++; continue; }
        if (this.cur.t !== "word") this.fail();
        into.push({ fd, op, word: this.cur.w }); this.i++; continue;
      }
      if (fd !== null) this.fail();
      return into;
    }
  }
  command() {
    const t = this.cur, w = this.kw();
    const wrap = n => { n.ln = t.ln; n.redirs = this.redirs([]); return n; };
    if (t.t === "arith") { this.i++; return wrap({ k: "arith", src: t.src }); }
    if (t.t === "cond") { this.i++; return wrap({ k: "cond", items: t.items }); }
    if (this.isOp("(")) { this.i++; const body = this.body(); if (!this.isOp(")")) this.fail(); this.i++; return wrap({ k: "sub", body }); }
    if (w === "{") { this.i++; const body = this.body(["}"]); this.expect("}"); return wrap({ k: "group", body }); }
    if (w === "if") return wrap(this.ifClause());
    if (w === "while" || w === "until") {
      this.i++; const cond = this.body(["do"]); this.expect("do"); const body = this.body(["done"]); this.expect("done");
      return wrap({ k: "while", until: w === "until", cond, body });
    }
    if (w === "for") return wrap(this.forClause());
    if (w === "case") return wrap(this.caseClause());
    if (w === "function") { this.i++; const name = this.cur.w?.raw; if (!name) this.fail(); this.i++; if (this.isOp("(")) { this.i++; if (!this.isOp(")")) this.fail(); this.i++; } this.skipNl(); return { k: "func", name, body: this.command(), ln: t.ln }; }
    if (w && w !== "in") this.fail();
    return this.simple();
  }
  ifClause() {
    const clauses = []; let other = null;
    do { this.i++; const cond = this.body(["then"]); this.expect("then"); clauses.push({ cond, body: this.body(["elif", "else", "fi"]) }); } while (this.kw() === "elif");
    if (this.kw() === "else") { this.i++; other = this.body(["fi"]); }
    this.expect("fi");
    return { k: "if", clauses, other };
  }
  forClause() {
    this.i++;
    if (this.cur.t === "arith") {
      const p = this.cur.src.split(";"); this.i++;
      if (this.isOp(";")) this.i++;
      this.expect("do"); const body = this.body(["done"]); this.expect("done");
      return { k: "cfor", init: p[0], cond: p[1], step: p[2], body };
    }
    const name = this.cur.w?.raw; if (!name || !/^[A-Za-z_]\w*$/.test(name)) this.fail(); this.i++;
    let words = null; this.skipNl();
    if (this.kw() === "in") { this.i++; words = []; while (this.cur.t === "word") { words.push(this.cur.w); this.i++; } }
    if (this.isOp(";")) this.i++;
    this.expect("do"); const body = this.body(["done"]); this.expect("done");
    return { k: "for", name, words, body };
  }
  caseClause() {
    this.i++; const word = this.cur.w; if (!word) this.fail(); this.i++; this.expect("in"); const items = [];
    for (;;) {
      this.skipNl();
      if (this.kw() === "esac") break;
      if (this.isOp("(")) this.i++;
      const pats = [];
      for (;;) { if (this.cur.t !== "word") this.fail(); pats.push(this.cur.w); this.i++; if (this.isOp("|")) { this.i++; continue; } break; }
      if (!this.isOp(")")) this.fail(); this.i++;
      const body = this.list(["esac"]); items.push({ pats, body });
      if (this.isOp(";;")) this.i++;
    }
    this.i++;
    return { k: "case", word, items };
  }
  simple() {
    const n = { k: "cmd", assigns: [], words: [], redirs: [], ln: this.cur.ln };
    for (;;) {
      this.redirs(n.redirs);
      if (this.cur.t !== "word") break;
      const w = this.cur.w, p = w.parts[0];
      const m = !n.words.length && p?.k === "s" && !p.q && /^([A-Za-z_]\w*)(?:\[([^\]]*)\])?(\+?)=/.exec(p.v);
      if (m) {
        const rest = p.v.slice(m[0].length);
        n.assigns.push({ name: m[1], idx: m[2], add: !!m[3], arr: w.parts[1]?.k === "arr" ? w.parts[1].words : null, value: { parts: [...(rest ? [{ k: "s", v: rest, q: 0 }] : []), ...w.parts.slice(1)] } });
        this.i++; continue;
      }
      n.words.push(w); this.i++;
      if (n.words.length === 1 && this.isOp("(") && this.k[this.i + 1]?.v === ")") {
        this.i += 2; this.skipNl(); return { k: "func", name: w.raw, body: this.command(), ln: n.ln };
      }
    }
    if (!n.words.length && !n.assigns.length && !n.redirs.length) this.fail();
    return n;
  }
}

export function parse(src) {
  const p = new Parser(src), l = p.list();
  if (p.cur.t !== "eof") p.fail();
  return l;
}
/** Parse one word the way the shell would, for alias bodies and `eval`-like helpers. */
export function wordsOf(src) { return lex(src).filter(t => t.t === "word").map(t => t.w); }
