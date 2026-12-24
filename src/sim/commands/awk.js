/** A working awk: patterns, actions, fields, arrays, control flow, user functions, printf and the usual built-ins. */
import { FsError } from "../vfs.js";
import { lines, reSrc } from "../util.js";
import { conv, format, unescape } from "../fmt.js";
import { Input } from "../shell/shell.js";

const KW = new Set(["BEGIN", "END", "function", "if", "else", "while", "for", "do", "in", "print", "printf", "next", "exit", "break", "continue", "delete", "getline", "return", "nextfile"]);
class Next extends Error {} class Quit extends Error { constructor(c) { super("exit"); this.code = c; } } class Brk extends Error {} class Cont extends Error {} class Ret extends Error { constructor(v) { super("ret"); this.v = v; } }

function lex(src, die) {
  const T = []; let i = 0; const prev = () => T[T.length - 1];
  while (i < src.length) {
    const ch = src[i]; if (ch === "\\" && src[i + 1] === "\n") { i += 2; continue; } if (/[ \t\r]/.test(ch)) { i++; continue; } if (ch === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (ch === "\n") { T.push({ k: "nl", at: i }); i++; continue; }
    if (ch === '"') { let s = "", j = i + 1; while (j < src.length && src[j] !== '"') { if (src[j] === "\\") s += src[j++]; s += src[j++]; } if (j >= src.length) die("unterminated string", src.slice(i)); T.push({ k: "str", v: unescape(s, true), at: i }); i = j + 1; continue; }
    if (ch === "/") { const p = prev(); if (!p || !(["num", "str", "name", "re"].includes(p.k) || [")", "]", "$", "++", "--"].includes(p.k))) { let s = "", j = i + 1, cls = false; while (j < src.length && (src[j] !== "/" || cls) && src[j] !== "\n") { if (src[j] === "\\") { if (src[j + 1] === "/") { s += "/"; j += 2; continue; } s += src[j++]; } else if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false; s += src[j++]; } if (src[j] !== "/") die("unterminated regexp", src.slice(i)); T.push({ k: "re", v: s, at: i }); i = j + 1; continue; } }
    let m; const rest = src.slice(i);
    if ((m = /^(0x[\da-fA-F]+|\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)/.exec(rest))) { T.push({ k: "num", v: +m[1], at: i }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_]\w*/.exec(rest))) { T.push({ k: KW.has(m[0]) ? m[0] : m[0] === "func" ? "function" : "name", v: m[0], call: src[i + m[0].length] === "(", at: i }); i += m[0].length; continue; }
    if ((m = /^(\*\*=|\+\+|--|\+=|-=|\*=|\/=|%=|\^=|==|<=|>=|!=|!~|&&|\|\||>>|\*\*|[-{}()[\];,+*\/%^!<>|?:~$=&])/.exec(rest))) { T.push({ k: m[1] === "**" ? "^" : m[1] === "**=" ? "^=" : m[1], at: i }); i += m[0].length; continue; }
    die("syntax error", rest);
  }
  T.push({ k: "eof", at: src.length }); return T;
}
function parse(src, die) {
  const T = lex(src, die); let p = 0, noIn = false, noGt = false; const pk = () => T[p].k, at = k => pk() === k, bad = () => die("syntax error", src.slice(T[p].at));
  const eat = k => { if (pk() !== k) bad(); return T[p++]; }, opt = k => at(k) && !!++p, nls = () => { while (at("nl")) p++; }, ends = () => { while (at("nl") || at(";")) p++; };
  const prog = { begin: [], end: [], rules: [], funcs: {} };
  for (ends(); !at("eof"); ends()) {
    if (opt("function")) { const n = eat("name").v, a = []; eat("("); while (!at(")")) { a.push(eat("name").v); if (!opt(",")) break; nls(); } eat(")"); nls(); prog.funcs[n] = { a, body: block() }; continue; }
    if (opt("BEGIN")) { nls(); prog.begin.push(block()); continue; } if (opt("END")) { nls(); prog.end.push(block()); continue; }
    const r = {}; if (!at("{")) { r.pat = expr(); if (opt(",")) { nls(); r.to = expr(); } } if (at("{")) r.body = block(); prog.rules.push(r);
  }
  return prog;
  function block() { eat("{"); const b = []; for (ends(); !at("}"); ends()) { if (at("eof")) bad(); b.push(stmt()); } eat("}"); return { k: "block", b }; }
  function term() { if (at(";") || at("nl")) { p++; return; } if (at("}") || at("eof") || at("else")) return; bad(); }
  function simple() {
    if (at("print") || at("printf")) {
      const k = T[p++].k; let a = []; const was = noGt; noGt = true;
      if (!(at(";") || at("nl") || at("}") || at("eof") || at(">") || at(">>") || at("|"))) {
        if (at("(")) { let d = 0, j = p; do { if (T[j].k === "(") d++; if (T[j].k === ")") d--; j++; } while (d && j < T.length); if ([";", "nl", "}", "eof", ">", ">>", "|"].includes(T[j]?.k)) { p++; noGt = false; if (!at(")")) a = list(")"); eat(")"); } else a = list(); } else a = list();
      }
      const s = { k, a }; if (at(">") || at(">>") || at("|")) { s.op = T[p++].k; s.to = concat(); } noGt = was; return s;
    }
    if (opt("delete")) { const n = eat("name").v; if (opt("[")) { const i = list("]"); eat("]"); return { k: "delete", n, i }; } return { k: "delete", n }; }
    return { k: "expr", e: expr() };
  }
  function body() { nls(); if (opt(";")) return { k: "block", b: [] }; return stmt(); }
  function stmt() {
    if (at("{")) return block();
    if (opt("if")) { eat("("); const c = expr(); eat(")"); const a = body(), save = p; ends(); let b = null; if (opt("else")) b = body(); else p = save; return { k: "if", c, a, b }; }
    if (opt("while")) { eat("("); const c = expr(); eat(")"); return { k: "while", c, a: body() }; }
    if (opt("do")) { const a = body(); ends(); eat("while"); eat("("); const c = expr(); eat(")"); term(); return { k: "do", c, a }; }
    if (opt("for")) { eat("("); if (at("name") && T[p + 1].k === "in") { const v = T[p].v; p += 2; const n = eat("name").v; eat(")"); return { k: "forin", v, n, a: body() }; } const i = at(";") ? null : simple(); eat(";"); const c = at(";") ? null : expr(); eat(";"); const s = at(")") ? null : simple(); eat(")"); return { k: "for", i, c, s, a: body() }; }
    for (const k of ["next", "break", "continue", "nextfile"]) if (opt(k)) { term(); return { k }; }
    if (at("exit") || at("return")) { const k = T[p++].k, e = at(";") || at("nl") || at("}") || at("eof") ? null : expr(); term(); return { k, e }; }
    const s = simple(); term(); return s;
  }
  function list() { const a = [expr()]; while (opt(",")) { nls(); a.push(expr()); } return a; }
  function expr() { return assign(); }
  function assign() { const l = tern(); if (["=", "+=", "-=", "*=", "/=", "%=", "^="].includes(pk())) { if (!["var", "idx", "$"].includes(l.k)) bad(); const o = T[p++].k; nls(); return { k: "=", o: o[0] === "=" ? null : o[0], l, r: assign() }; } return l; }
  function tern() { const c = or(); if (opt("?")) { nls(); const a = tern(); nls(); eat(":"); nls(); return { k: "?", c, a, b: tern() }; } return c; }
  function or() { let l = and(); while (opt("||")) { nls(); l = { k: "||", l, r: and() }; } return l; }
  function and() { let l = member(); while (opt("&&")) { nls(); l = { k: "&&", l, r: member() }; } return l; }
  function member() { let l = match(); while (!noIn && at("in")) { p++; l = { k: "in", i: [l], n: eat("name").v }; } return l; }
  function match() { let l = rel(); while (at("~") || at("!~")) { const o = T[p++].k; l = { k: "~", neg: o === "!~", l, r: rel() }; } return l; }
  function rel() { const l = concat(); if (["<", "<=", "==", "!=", ">="].includes(pk()) || (at(">") && !noGt)) { const o = T[p++].k; return { k: "cmp", o, l, r: concat() }; } if (at("|") && T[p + 1].k === "getline") { p += 2; return { k: "getline", cmd: l, v: at("name") || at("$") ? prim() : null }; } return l; }
  function concat() { let l = add(); while (["num", "str", "name", "$", "!", "(", "-", "+", "++", "--", "re"].includes(pk()) && !(at("in")) && !(["+", "-"].includes(pk()))) l = { k: "cat", l, r: add() }; return l; }
  function add() { let l = mul(); while (at("+") || at("-")) { const o = T[p++].k; l = { k: "op", o, l, r: mul() }; } return l; }
  function mul() { let l = unary(); while (at("*") || at("/") || at("%")) { const o = T[p++].k; l = { k: "op", o, l, r: unary() }; } return l; }
  function unary() { if (opt("!")) return { k: "!", e: unary() }; if (opt("-")) return { k: "neg", e: unary() }; if (opt("+")) return { k: "pos", e: unary() }; return pow(); }
  function pow() { const l = post(); if (opt("^")) return { k: "op", o: "^", l, r: unary() }; return l; }
  function post() { const l = prim(); if (["var", "idx", "$"].includes(l.k) && (at("++") || at("--"))) return { k: "post", o: T[p++].k[0], l }; return l; }
  function prim() {
    const t = T[p++];
    switch (t.k) {
      case "num": return { k: "num", v: t.v }; case "str": return { k: "str", v: t.v }; case "re": return { k: "re", v: t.v };
      case "$": return { k: "$", e: at("++") || at("--") ? (() => { const o = T[p++].k[0]; return { k: "pre", o, l: prim() }; })() : at("-") ? unary() : prim() }; case "++": case "--": return { k: "pre", o: t.k[0], l: prim() };
      case "(": { const w = noGt; noGt = false; const a = list(); eat(")"); noGt = w; if (a.length > 1) { eat("in"); return { k: "in", i: a, n: eat("name").v }; } return { k: "grp", e: a[0] }; }
      case "getline": { const v = at("name") || at("$") ? prim() : null; return { k: "getline", v, f: opt("<") ? concat() : null }; }
      case "name":
        if (at("(") && (t.call || FN[t.v])) { p++; const w = noGt; noGt = false; nls(); const a = at(")") ? [] : list(); nls(); eat(")"); noGt = w; return { k: "call", n: t.v, a }; }
        if (FN[t.v] && t.v === "length") return { k: "call", n: "length", a: [] };
        if (opt("[")) { const w = noGt; noGt = false; const i = list(); eat("]"); noGt = w; return { k: "idx", n: t.v, i }; } return { k: "var", n: t.v };
    }
    p--; return bad();
  }
}
/* ---------- values ---------- */
class Sn { constructor(s) { this.s = s; } } // text that came from input: compares as a number when it looks like one
const isNum = s => /^\s*[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)\s*$/.test(s);
const raw = v => v instanceof Sn ? v.s : v, nm = v => { v = raw(v); if (typeof v === "number") return v; const m = /^\s*[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)/.exec(v ?? ""); return m ? +m[0] : 0; };
const FN = { length: 1, substr: 1, index: 1, split: 1, sub: 1, gsub: 1, match: 1, sprintf: 1, tolower: 1, toupper: 1, int: 1, sqrt: 1, exp: 1, log: 1, sin: 1, cos: 1, atan2: 1, rand: 1, srand: 1, system: 1, close: 1, fflush: 1, strftime: 1, systime: 1, gensub: 1, asort: 1, asorti: 1 };

export async function awk(c) {
  const a = c.args.slice(); let fs = " ", prog = null; const vars = {};
  while (a.length && /^-./.test(a[0])) { let x = a.shift(); if (x === "--") break; if (x === "--version" || x === "-V") { c.line("GNU Awk 5.1.0, API: 3.0 (GNU MPFR 4.2.0, GNU MP 6.2.0)"); return 0; } { const m = /^--(field-separator|assign|file)(?:=(.*))?$/s.exec(x); if (m) x = { f: "-F", a: "-v" }[m[1] === "file" ? "" : m[1][0]] ?? "-f", m[2] !== undefined && a.unshift(m[2]); } if (x[1] === "F") fs = x.slice(2) || a.shift(); else if (x[1] === "v") { const s = x.slice(2) || a.shift() || "", i = s.indexOf("="); if (i < 1) c.die(`awk: fatal: \`${s}' argument to \`-v' not in \`var=value' form`, 2); vars[s.slice(0, i)] = new Sn(unescape(s.slice(i + 1), true)); } else if (x[1] === "f") prog = (prog ? prog + "\n" : "") + c.vfs.read(x.slice(2) || a.shift(), c.fo); else c.die(`awk: unknown option ${x}`, 2); }
  if (prog === null) { if (!a.length) c.die("Usage: awk [POSIX or GNU style options] -f progfile [--] file ...\nUsage: awk [POSIX or GNU style options] [--] 'program' file ...", 1); prog = a.shift(); }
  const die = (m, near) => c.die(`awk: cmd. line:1: ${prog.split("\n")[0]}\nawk: cmd. line:1: ${" ".repeat(Math.max(0, prog.indexOf(near ?? "")))}^ ${m}`, 1), P = parse(prog, die);
  const G = { FS: unescape(fs, true), OFS: " ", ORS: "\n", RS: "\n", NR: 0, NF: 0, FNR: 0, FILENAME: "", SUBSEP: "\x1c", RSTART: 0, RLENGTH: -1, CONVFMT: "%.6g", OFMT: "%.6g", ENVIRON: new Map(Object.entries(c.sh.env()).map(([k, v]) => [k, new Sn(v)])), ...vars };
  let F = [""], locals = null, code = 0, steps = 0; const outs = new Map(), pipes = new Map(), live = P.rules.map(() => false), reads = new Map();
  const str = v => { v = raw(v); return typeof v === "number" ? Number.isInteger(v) ? String(v) : conv(G.CONVFMT, v) : v ?? ""; }, outStr = v => { v = raw(v); return typeof v === "number" && !Number.isInteger(v) ? conv(str(G.OFMT), v) : str(v); }, truth = v => v instanceof Sn ? isNum(v.s) ? +v.s !== 0 : v.s !== "" : typeof v === "number" ? v !== 0 : !!v;
  const REs = new Map(), rx = (s, f = "") => { const k = f + s; if (!REs.has(k)) { try { REs.set(k, new RegExp(reSrc(s, true), f)); } catch { c.die(`awk: cmd. line:1: fatal: invalid regexp: Unmatched ( or \\(: /${s}/`, 2); } } const r = REs.get(k); r.lastIndex = 0; return r; };
  const splitBy = (s, sep) => s === "" ? [] : sep === " " ? s.trim().split(/\s+/).filter(Boolean) : sep.length === 1 && sep !== "\\" ? s.split(sep === "\t" ? "\t" : sep) : s.split(rx(sep));
  const setRec = s => { const f = splitBy(s, str(G.FS)); F = [s, ...f]; G.NF = f.length; }, rebuild = () => { F[0] = F.slice(1, G.NF + 1).map(x => x ?? "").join(str(G.OFS)); };
  const where = n => locals && n in locals ? locals : G, arr = n => { const w = where(n); if (!(w[n] instanceof Map)) w[n] = new Map(); return w[n]; };
  const key = async i => { const o = []; for (const x of i) o.push(str(await ev(x))); return o.join(str(G.SUBSEP)); };
  const cmp = (l, r) => { const n = v => typeof v === "number" || v === undefined || (v instanceof Sn && isNum(v.s)); if (n(l) && n(r)) { const x = nm(l), y = nm(r); return x < y ? -1 : x > y ? 1 : 0; } const x = str(l), y = str(r); return x < y ? -1 : x > y ? 1 : 0; };
  const put = async (l, v) => { if (l.k === "grp") return put(l.e, v); if (l.k === "var") { const w = where(l.n); w[l.n] = v; if (l.n === "NF" && w === G) { G.NF = nm(v); F.length = Math.max(1, Math.min(F.length, G.NF + 1)); rebuild(); } } else if (l.k === "idx") arr(l.n).set(await key(l.i), v); else { const i = Math.trunc(nm(await ev(l.e))); if (i === 0) setRec(str(v)); else { while (F.length <= i) F.push(""); F[i] = str(v); if (i > G.NF) G.NF = i; rebuild(); } } return v; };
  const arith = (o, x, y) => { switch (o) { case "+": return x + y; case "-": return x - y; case "*": return x * y; case "/": if (!y) c.die("awk: cmd. line:1: fatal: division by zero attempted", 2); return x / y; case "%": if (!y) c.die("awk: cmd. line:1: fatal: division by zero attempted in `%'", 2); return x % y; default: return x ** y; } };
  const reOf = async e => e.k === "re" ? e.v : str(await ev(e));
  const swap = async (e, g) => { const pat = rx(await reOf(e.a[0]), "g"), rep = str(await ev(e.a[1])), tgt = e.a[2] ?? { k: "$", e: { k: "num", v: 0 } }, s = str(await ev(tgt)); let n = 0; const r = s.replace(pat, m => { if (!g && n) return m; n++; return rep.replace(/\\\\|\\&|&/g, x => x === "&" ? m : x[1]); }); if (n) await put(tgt, r); return n; };
  async function call(e) {
    const A = e.a, v = async i => ev(A[i]), s = async i => str(await v(i)), n = async i => nm(await v(i)), u = P.funcs[e.n];
    if (u) { const L = {}; for (const [i, nme] of u.a.entries()) L[nme] = A[i] ? A[i].k === "var" && where(A[i].n)[A[i].n] instanceof Map ? arr(A[i].n) : await ev(A[i]) : undefined; const was = locals; locals = L; try { await run(u.body); return ""; } catch (x) { if (x instanceof Ret) return x.v; throw x; } finally { locals = was; } }
    switch (e.n) {
      case "length": { if (!A.length) return F[0].length; if (A[0].k === "var" && where(A[0].n)[A[0].n] instanceof Map) return arr(A[0].n).size; return (await s(0)).length; }
      case "substr": { const t = await s(0), b = Math.round(await n(1)), l = A[2] ? Math.round(await n(2)) : Infinity; return t.slice(Math.max(0, b - 1), Math.max(0, b - 1 + l)); }
      case "index": return (await s(0)).indexOf(await s(1)) + 1; case "tolower": return (await s(0)).toLowerCase(); case "toupper": return (await s(0)).toUpperCase();
      case "split": { const t = await s(0), sep = A[2] ? A[2].k === "re" ? A[2].v : await s(2) : str(G.FS), r = A[2]?.k === "re" ? (t === "" ? [] : t.split(rx(sep))) : splitBy(t, sep), m = arr(A[1].n); m.clear(); r.forEach((x, i) => m.set(String(i + 1), new Sn(x))); return r.length; }
      case "sub": return swap(e, false); case "gsub": return swap(e, true);
      case "gensub": { const pat = rx(await reOf(A[0]), "g"), rep = await s(1), h = await s(2), t = A[3] ? await s(3) : F[0]; let k = 0; return t.replace(pat, (...m) => { k++; return /^g/i.test(h) || k === +h ? rep.replace(/\\(\d|&)|&/g, (x, d) => d === undefined || d === "0" ? m[0] : d === "&" ? "&" : m[+d] ?? "") : m[0]; }); }
      case "match": { const m = rx(await reOf(A[1])).exec(await s(0)); G.RSTART = m ? m.index + 1 : 0; G.RLENGTH = m ? m[0].length : -1; if (m && A[2]) { const o = arr(A[2].n); o.clear(); m.forEach((x, i) => o.set(String(i), new Sn(x ?? ""))); } return G.RSTART; }
      case "sprintf": { const o = []; for (let i = 1; i < A.length; i++) o.push(raw(await v(i))); return format(await s(0), o); }
      case "int": return Math.trunc(await n(0)); case "sqrt": return Math.sqrt(await n(0)); case "exp": return Math.exp(await n(0)); case "log": return Math.log(await n(0)); case "sin": return Math.sin(await n(0)); case "cos": return Math.cos(await n(0)); case "atan2": return Math.atan2(await n(0), await n(1));
      case "rand": return c.sys.rand(1e6) / 1e6; case "srand": return 0; case "systime": return Math.floor(c.sys.now / 1000); case "strftime": return new Date(c.sys.now).toISOString().slice(0, 19).replace("T", " "); case "fflush": return 0; case "close": { const k = await s(0); reads.delete(k); await flush(k); return 0; }
      case "system": { const sub = c.sh.fork(); return sub.runScript(await s(0), { name: "sh", fds: c.fds }); }
      case "asort": case "asorti": { const m = arr(A[0].n), o = A[1] ? arr(A[1].n) : m, L = e.n === "asort" ? [...m.values()] : [...m.keys()].map(x => new Sn(x)); L.sort(cmp); o.clear(); L.forEach((x, i) => o.set(String(i + 1), x)); return L.length; }
    }
    return c.die(`awk: cmd. line:1: fatal: function \`${e.n}' not defined`, 2);
  }
  async function ev(e) {
    switch (e.k) {
      case "num": case "str": return e.v; case "grp": return ev(e.e); case "re": return +rx(e.v).test(F[0]);
      case "$": { const i = Math.trunc(nm(await ev(e.e))); if (i < 0) c.die(`awk: cmd. line:1: (FILENAME=${str(G.FILENAME)} FNR=${G.FNR}) fatal: attempt to access field ${i}`, 2); return new Sn(F[i] ?? ""); }
      case "var": return where(e.n)[e.n]; case "idx": { const m = arr(e.n), k = await key(e.i); if (!m.has(k)) m.set(k, undefined); return m.get(k); }
      case "=": { let v = await ev(e.r); if (e.o) v = arith(e.o, nm(await ev(e.l)), nm(v)); return put(e.l, v); }
      case "?": return truth(await ev(e.c)) ? ev(e.a) : ev(e.b); case "||": return +(truth(await ev(e.l)) || truth(await ev(e.r))); case "&&": return +(truth(await ev(e.l)) && truth(await ev(e.r)));
      case "in": return +arr(e.n).has(await key(e.i)); case "~": return +(rx(await reOf(e.r)).test(str(await ev(e.l))) !== e.neg);
      case "cmp": { const d = cmp(await ev(e.l), await ev(e.r)); return +{ "<": d < 0, "<=": d <= 0, "==": d === 0, "!=": d !== 0, ">": d > 0, ">=": d >= 0 }[e.o]; }
      case "cat": { const l = str(await ev(e.l)); return l + str(await ev(e.r)); } case "op": { const x = nm(await ev(e.l)); return arith(e.o, x, nm(await ev(e.r))); }
      case "!": return +!truth(await ev(e.e)); case "neg": return -nm(await ev(e.e)); case "pos": return nm(await ev(e.e));
      case "pre": { const v = nm(await ev(e.l)) + (e.o === "+" ? 1 : -1); await put(e.l, v); return v; } case "post": { const v = nm(await ev(e.l)); await put(e.l, v + (e.o === "+" ? 1 : -1)); return v; }
      case "call": return call(e);
      case "getline": { let L; if (e.cmd || e.f) { const k = str(await ev(e.cmd ?? e.f)); if (!reads.has(k)) { if (e.cmd) { let o = ""; const sub = c.sh.fork(); await sub.runScript(k, { name: "sh", fds: { ...c.fds, out: { write: s => { o += s; } } } }); reads.set(k, lines(o)); } else { const w = c.vfs.find(k, c.fo); if (!w) return -1; reads.set(k, lines(c.vfs.text(w.node))); } } L = reads.get(k); } else L = queue; const x = L.shift(); if (x === undefined) return 0; if (!e.cmd && !e.f) { G.NR++; G.FNR++; } if (e.v) await put(e.v, new Sn(x)); else setRec(x); return 1; }
    }
    throw new Error("awk: " + e.k);
  }
  async function write(s, st) { if (!st.op) return c.out(s); const t = str(await ev(st.to)); if (st.op === "|") { pipes.set(t, (pipes.get(t) ?? "") + s); return; } if (t === "/dev/stderr") return c.raw(s); if (t === "/dev/stdout") return c.out(s); c.vfs.write(t, s, { ...c.fo, append: st.op === ">>" || outs.has(t) }); outs.set(t, 1); }
  async function flush(only) { for (const [cmd, text] of [...pipes]) if (only === undefined || only === cmd) { pipes.delete(cmd); await c.sh.fork().runScript(cmd, { name: "sh", fds: { ...c.fds, in: new Input(text) } }); } }
  const loop = async b => { try { await run(b); } catch (x) { if (x instanceof Brk) return true; if (!(x instanceof Cont)) throw x; } return false; };
  async function run(s) {
    if (++steps % 3000 === 0) await c.sh.breathe(); if (steps > 3e6) c.die("awk: stopped: too many steps", 2);
    switch (s.k) {
      case "block": for (const x of s.b) await run(x); return; case "expr": await ev(s.e); return;
      case "print": { const o = []; for (const x of s.a) o.push(outStr(await ev(x))); return write((s.a.length ? o.join(str(G.OFS)) : F[0]) + str(G.ORS), s); }
      case "printf": { const o = []; for (const x of s.a.slice(1)) o.push(raw(await ev(x)) ?? ""); return write(format(str(await ev(s.a[0])), o), s); }
      case "if": if (truth(await ev(s.c))) await run(s.a); else if (s.b) await run(s.b); return;
      case "while": while (truth(await ev(s.c))) if (await loop(s.a)) break; return; case "do": do { if (await loop(s.a)) break; } while (truth(await ev(s.c))); return;
      case "for": if (s.i) await run(s.i); while (!s.c || truth(await ev(s.c))) { if (await loop(s.a)) break; if (s.s) await run(s.s); } return;
      case "forin": for (const k of [...arr(s.n).keys()]) { where(s.v)[s.v] = new Sn(k); if (await loop(s.a)) break; } return;
      case "next": case "nextfile": throw new Next(); case "break": throw new Brk(); case "continue": throw new Cont(); case "exit": throw new Quit(s.e ? nm(await ev(s.e)) : code); case "return": throw new Ret(s.e ? await ev(s.e) : "");
      case "delete": if (s.i) arr(s.n).delete(await key(s.i)); else arr(s.n).clear(); return;
    }
  }
  let queue = [];
  try {
    for (const b of P.begin) await run(b);
    if (P.rules.length || P.end.length) {
      const files = a.filter(x => { const m = /^([A-Za-z_]\w*)=(.*)$/s.exec(x); if (m) G[m[1]] = new Sn(m[2]); return !m; });
      for (const f of files.length ? files : ["-"]) {
        let t; try { t = f === "-" ? await c.stdin.readAll() : c.vfs.read(f, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.raw(e.code === "EISDIR" ? `awk: warning: command line argument \`${f}' is a directory: skipped\n` : `awk: fatal: cannot open file \`${f}' for reading: ${e.message}\n`); code = 2; if (e.code !== "EISDIR") return 2; continue; }
        const rs = str(G.RS); queue = rs === "\n" ? lines(t) : rs === "" ? t.trim().split(/\n\s*\n/) : t.replace(/\n$/, "").split(rs.length > 1 ? rx(rs) : rs); G.FILENAME = f === "-" ? "" : f; G.FNR = 0;
        while (queue.length) {
          const l = queue.shift(); G.NR++; G.FNR++; setRec(l);
          try { for (const [i, r] of P.rules.entries()) { let ok; if (!r.pat) ok = true; else if (!r.to) ok = truth(await ev(r.pat)); else { ok = live[i] || truth(await ev(r.pat)); if (ok) live[i] = !truth(await ev(r.to)); } if (ok) await run(r.body ?? { k: "print", a: [] }); } } catch (x) { if (!(x instanceof Next)) throw x; }
        }
      }
    }
  } catch (x) { if (!(x instanceof Quit)) throw x; code = x.code; if (!P.end.length) { await flush(); return code; } }
  try { for (const b of P.end) await run(b); } catch (x) { if (!(x instanceof Quit)) throw x; code = x.code; }
  await flush(); return code;
}
