/**
 * A small vim, as pure state: feed it keys with key(), draw what view() returns.
 * Covers what an admin uses every day: motions, operators, text objects, counts, undo,
 * repeat, visual mode, search, and the : commands for saving, quitting and substituting.
 *
 * Keys are single characters or names: Escape, Enter, Backspace, Tab, ArrowUp, Ctrl+r, ...
 */
import { reSrc } from "./util.js";

const kind = (ch, big) => ch === undefined || /\s/.test(ch) ? 0 : big || /\w/.test(ch) ? 1 : 2;
const ALIAS = { ArrowLeft: "h", ArrowRight: "l", ArrowUp: "k", ArrowDown: "j", Home: "0", End: "$", Delete: "x", " ": "l", Backspace: "h", "Ctrl+n": "j", "Ctrl+p": "k", PageDown: "Ctrl+f", PageUp: "Ctrl+b", "Ctrl+h": "h", "Ctrl+[": "Escape", "Ctrl+j": "j", "Ctrl+m": "Enter" };
const PAIR = { "(": "()", ")": "()", b: "()", "{": "{}", "}": "{}", B: "{}", "[": "[]", "]": "[]", "<": "<>", ">": "<>" };
const WAIT = Symbol("wait");

/** Expand tabs to eight columns. Returns the text and the screen column of every character. */
export function screenLine(s) {
  let out = ""; const at = [];
  for (const ch of s) { at.push(out.length); out += ch === "\t" ? " ".repeat(8 - (out.length % 8)) : ch; }
  at.push(out.length); return { out, at };
}

export class Vim {
  constructor({ path = "", text = "", isNew = false, ro = false, note = null, line = 1, find = null, save = () => null } = {}) {
    this.path = path; this.save = save; this.ro = ro; this.L = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
    this.r = 0; this.c = 0; this.want = 0; this.top = 0; this.mode = "n"; this.q = []; this.cmd = ""; this.msg = ""; this.err = false; this.exit = null;
    this.opt = { nu: false, rnu: false, ic: false, hls: true, list: false }; this.past = []; this.future = []; this.regs = { '"': { t: "", lw: false } };
    this.dirty = false; this.pat = null; this.dir = 1; this.rec = []; this.dot = null; this.saved = 0; this.ver = 0; this.hist = [];
    this.msg = note ?? (!path ? "" : isNew ? `"${path}" [New]` : `"${path}" ${ro ? "[readonly] " : ""}${this.count()}`);
    if (!path && !text) this.splash = true;
    if (find) this.search(find, 1) || (this.r = 0); else if (line !== 1) this.r = Math.min(Math.max(line, 1), this.L.length) - 1;
  }
  get text() { return this.L.length === 1 && !this.L[0] ? "" : this.L.join("\n") + "\n"; }
  get line() { return this.L[this.r] ?? ""; }
  count() { const n = this.text ? this.L.length : 0; return `${n}L, ${new TextEncoder().encode(this.text).length}B`; }
  say(m, err = false) { this.msg = m; this.err = err; }
  get modeName() { return { n: "NORMAL", i: "INSERT", R: "REPLACE", v: "VISUAL", V: "VISUAL LINE", ":": "COMMAND", "/": "SEARCH", "?": "SEARCH" }[this.mode]; }

  /* ---------- history ---------- */
  mark() { this.past.push({ L: this.L.slice(), r: this.r, c: this.c }); if (this.past.length > 200) this.past.shift(); this.future = []; }
  touch() { this.dirty = true; this.ver++; }
  swap(from, to, word) {
    const s = from.pop(); if (!s) { this.say(word === "undo" ? "Already at oldest change" : "Already at newest change"); return; }
    to.push({ L: this.L.slice(), r: this.r, c: this.c }); const d = s.L.length - this.L.length; this.L = s.L; this.r = Math.min(s.r, this.L.length - 1); this.c = s.c; this.clamp(); this.touch();
    this.say(d ? `${Math.abs(d)} ${d > 0 ? "more" : "fewer"} line${Math.abs(d) === 1 ? "" : "s"}` : "1 change");
  }
  clamp() { this.r = Math.max(0, Math.min(this.r, this.L.length - 1)); const max = this.line.length - (this.mode === "i" || this.mode === "R" || this.mode === "v" ? 0 : 1); this.c = Math.max(0, Math.min(this.c, max)); }

  /* ---------- motions ---------- */
  nextWord(r, c, big) {
    let k = kind(this.L[r][c], big); while (c < this.L[r].length && k && kind(this.L[r][c], big) === k) c++;
    for (;;) { while (c < this.L[r].length && !kind(this.L[r][c], big)) c++; if (c < this.L[r].length) return { r, c }; if (r + 1 >= this.L.length) return { r, c: this.L[r].length }; r++; c = 0; if (!this.L[r].length) return { r, c: 0 }; }
  }
  endWord(r, c, big) {
    c++; for (;;) { while (c < this.L[r].length && !kind(this.L[r][c], big)) c++; if (c < this.L[r].length) break; if (r + 1 >= this.L.length) return { r, c: Math.max(0, this.L[r].length - 1) }; r++; c = 0; }
    const k = kind(this.L[r][c], big); while (kind(this.L[r][c + 1], big) === k) c++; return { r, c };
  }
  prevWord(r, c, big) {
    c--; for (;;) { while (c >= 0 && !kind(this.L[r][c], big)) c--; if (c >= 0) break; if (r === 0) return { r: 0, c: 0 }; r--; c = this.L[r].length - 1; if (!this.L[r].length) return { r, c: 0 }; }
    const k = kind(this.L[r][c], big); while (c > 0 && kind(this.L[r][c - 1], big) === k) c--; return { r, c };
  }
  /** Where a motion lands. lw: whole lines, inc: the target character is included. */
  motion(k, n, arg, op) {
    const N = n || 1, last = this.L.length - 1; let { r, c } = this, p;
    const many = fn => { p = { r, c }; for (let i = 0; i < N; i++) p = fn(p.r, p.c); return p; }, first = r => { const m = /\S/.exec(this.L[r]); return m ? m.index : 0; };
    switch (k) {
      case "h": return { r, c: Math.max(0, c - N) };
      case "l": return { r, c: Math.min(this.line.length - (op ? 0 : 1), c + N) };
      case "j": return r + N > last && op ? null : { r: Math.min(last, r + N), c: this.want, lw: true, keep: true };
      case "k": return r - N < 0 && op ? null : { r: Math.max(0, r - N), c: this.want, lw: true, keep: true };
      case "0": return { r, c: 0 };
      case "^": case "_": return { r, c: first(r) };
      case "$": { const R = Math.min(last, r + N - 1); return { r: R, c: Math.max(0, this.L[R].length - 1), inc: this.L[R].length > 0, eol: true }; }
      case "w": case "W": { p = many((a, b) => this.nextWord(a, b, k === "W")); if (op && p.r > r) { let R = p.r, C = p.c; while (R > r && !/\S/.test(this.L[R].slice(0, C))) { R--; C = this.L[R].length; } p = { r: R, c: C }; } return p; }
      case "e": case "E": return { ...many((a, b) => this.endWord(a, b, k === "E")), inc: true };
      case "b": case "B": return many((a, b) => this.prevWord(a, b, k === "B"));
      case "gg": { const R = Math.min(last, (n || 1) - 1); return { r: R, c: first(R), lw: true }; }
      case "G": { const R = n ? Math.min(last, n - 1) : last; return { r: R, c: first(R), lw: true }; }
      case "+": case "Enter": { const R = Math.min(last, r + N); return { r: R, c: first(R), lw: true }; }
      case "-": { const R = Math.max(0, r - N); return { r: R, c: first(R), lw: true }; }
      case "{": case "}": { const d = k === "}" ? 1 : -1; let R = r; for (let i = 0; i < N; i++) { R += d; while (R > 0 && R < last && this.L[R].trim()) R += d; } R = Math.max(0, Math.min(last, R)); return { r: R, c: R === last && this.L[R].trim() ? this.L[R].length : 0 }; }
      case "H": return { r: this.top, c: first(this.top), lw: true };
      case "L": { const R = Math.min(last, this.top + (this.rows ?? 20) - 1); return { r: R, c: first(R), lw: true }; }
      case "M": { const R = Math.min(last, this.top + Math.floor((this.rows ?? 20) / 2)); return { r: R, c: first(R), lw: true }; }
      case "f": case "t": case "F": case "T": {
        this.lastF = [k, arg]; let i = c; for (let j = 0; j < N; j++) { i = /[ft]/.test(k) ? this.line.indexOf(arg, i + 1 + (k === "t" && j === 0 && this.line[i + 1] === arg && this.again ? 1 : 0)) : i > 0 ? this.line.lastIndexOf(arg, i - 1) : -1; if (i < 0) return null; }
        return { r, c: k === "t" ? i - 1 : k === "T" ? i + 1 : i, inc: /[ft]/.test(k) };
      }
      case ";": case ",": { if (!this.lastF) return null; const [f, ch] = this.lastF, g = k === ";" ? f : f === f.toLowerCase() ? f.toUpperCase() : f.toLowerCase(); this.again = true; const m = this.motion(g, n, ch, op); this.again = false; this.lastF = [f, ch]; return m; }
      case "%": {
        const o = "([{", e = ")]}"; let i = c; while (i < this.line.length && !(o + e).includes(this.line[i])) i++; if (i >= this.line.length) return null; const ch = this.line[i], d = o.includes(ch) ? 1 : -1, mate = d > 0 ? e[o.indexOf(ch)] : o[e.indexOf(ch)]; let depth = 0, R = r, C = i;
        for (;;) { const x = this.L[R][C]; if (x === ch) depth++; else if (x === mate && --depth === 0) return { r: R, c: C, inc: true }; C += d; while (C < 0 || C >= this.L[R].length) { R += d; if (R < 0 || R > last) return null; C = d > 0 ? 0 : this.L[R].length - 1; if (this.L[R].length) break; } }
      }
      case "n": case "N": if (!this.pat) { this.say("E35: No previous regular expression", true); return null; } for (let i = 0; i < N; i++) if (!this.search(null, k === "n" ? this.dir : -this.dir)) return null; p = { r: this.r, c: this.c }; this.r = r; this.c = c; return p;
      case "*": { const m = [...this.line.matchAll(/\w+/g)].find(m => m.index + m[0].length > c); if (!m) return null; this.search(`\\<${m[0]}\\>`, 1); p = { r: this.r, c: this.c }; this.r = r; this.c = c; return p; }
      default: return undefined;
    }
  }
  /** Text objects: iw aw i" a( and friends. */
  object(how, ch) {
    const s = this.line, c = this.c, r = this.r;
    if (ch === "w" || ch === "W") { const big = ch === "W", k = kind(s[c], big); let a = c, b = c; while (a > 0 && kind(s[a - 1], big) === k) a--; while (b + 1 < s.length && kind(s[b + 1], big) === k) b++; if (how === "a") { if (/\s/.test(s[b + 1] ?? "")) while (/\s/.test(s[b + 1] ?? "")) b++; else while (a > 0 && /\s/.test(s[a - 1])) a--; } return { a: { r, c: a }, b: { r, c: b } }; }
    if (ch === "p") { let a = r, b = r; while (a > 0 && this.L[a - 1].trim()) a--; while (b + 1 < this.L.length && this.L[b + 1].trim()) b++; if (how === "a" && b + 1 < this.L.length) b++; return { a: { r: a, c: 0 }, b: { r: b, c: 0 }, lw: true }; }
    if (`"'\``.includes(ch)) { const at = [...s].flatMap((x, i) => x === ch && s[i - 1] !== "\\" ? [i] : []); for (let i = 0; i + 1 < at.length; i += 2) if (c <= at[i + 1]) return how === "i" ? { a: { r, c: at[i] + 1 }, b: { r, c: at[i + 1] - 1 } } : { a: { r, c: at[i] }, b: { r, c: at[i + 1] } }; return null; }
    const p = PAIR[ch]; if (!p) return null; const all = this.L.join("\n"), pos = this.L.slice(0, r).reduce((n, l) => n + l.length + 1, 0) + c, back = i => { let R = 0; while (i > this.L[R].length) { i -= this.L[R].length + 1; R++; } return { r: R, c: i }; };
    let a = pos, d = 0; for (;; a--) { if (a < 0) return null; if (all[a] === p[1] && a !== pos) d++; else if (all[a] === p[0] && d-- === 0) break; } let b = a, e = 0; for (;; b++) { if (b >= all.length) return null; if (all[b] === p[0]) e++; else if (all[b] === p[1] && --e === 0) break; }
    return how === "i" ? { a: back(a + 1), b: back(b - 1), empty: b === a + 1 } : { a: back(a), b: back(b) };
  }

  /* ---------- search ---------- */
  regex(p, flags = "") {
    let ere = false, ic = this.opt.ic; p = p.replace(/\\v/, () => { ere = true; return ""; }).replace(/\\c/, () => { ic = true; return ""; });
    try { return new RegExp(reSrc(p, ere), flags + (ic ? "i" : "")); } catch { return null; }
  }
  search(p, dir) {
    if (p !== null && p !== "") { this.pat = p; this.dir = dir; } if (!this.pat) return false; const re = this.regex(this.pat, "g"); if (!re) { this.say(`E486: Pattern not found: ${this.pat}`, true); return false; }
    const hits = this.L.flatMap((l, r) => [...l.matchAll(re)].filter(m => m[0] || !l).map(m => ({ r, c: m.index }))); if (!hits.length) { this.say(`E486: Pattern not found: ${this.pat}`, true); return false; }
    this.lit = true; const after = h => h.r > this.r || (h.r === this.r && h.c > this.c), before = h => h.r < this.r || (h.r === this.r && h.c < this.c);
    const h = dir > 0 ? hits.find(after) : [...hits].reverse().find(before); if (!h) this.say(dir > 0 ? "search hit BOTTOM, continuing at TOP" : "search hit TOP, continuing at BOTTOM", true); else this.say(`${dir > 0 ? "/" : "?"}${this.pat}`);
    const t = h ?? (dir > 0 ? hits[0] : hits[hits.length - 1]); this.r = t.r; this.c = t.c; this.want = t.c; return true;
  }

  /* ---------- operators ---------- */
  span(a, b, lw, inc) {
    if (a.r > b.r || (a.r === b.r && a.c > b.c)) [a, b] = [b, a]; if (lw) return { a: { r: a.r, c: 0 }, b: { r: b.r, c: this.L[b.r].length }, lw };
    return { a, b: { r: b.r, c: Math.min(this.L[b.r].length, b.c + (inc ? 1 : 0)) }, lw: false };
  }
  grab({ a, b, lw }) { if (lw) return this.L.slice(a.r, b.r + 1).join("\n") + "\n"; if (a.r === b.r) return this.L[a.r].slice(a.c, b.c); return [this.L[a.r].slice(a.c), ...this.L.slice(a.r + 1, b.r), this.L[b.r].slice(0, b.c)].join("\n"); }
  cut({ a, b, lw }) {
    if (lw) { this.L.splice(a.r, b.r - a.r + 1); if (!this.L.length) this.L = [""]; this.r = Math.min(a.r, this.L.length - 1); this.c = Math.max(0, this.line.search(/\S/)); }
    else { this.L.splice(a.r, b.r - a.r + 1, this.L[a.r].slice(0, a.c) + this.L[b.r].slice(b.c)); this.r = a.r; this.c = a.c; }
  }
  operate(op, s, reg = '"') {
    const n = s.b.r - s.a.r + 1, put = () => { this.regs['"'] = this.regs[reg] = { t: this.grab(s), lw: s.lw }; };
    if (op === "y") { put(); this.r = s.a.r; if (!s.lw) this.c = s.a.c; if (n > 2) this.say(`${n} lines yanked`); return; }
    if (op === ">" || op === "<") { this.mark(); for (let i = s.a.r; i <= s.b.r; i++) this.L[i] = op === ">" ? (this.L[i] ? "\t" + this.L[i] : "") : this.L[i].replace(/^(\t| {1,8})/, ""); this.r = s.a.r; this.c = Math.max(0, this.line.search(/\S/)); this.touch(); return; }
    if (op === "~" || op === "gu" || op === "gU") { this.mark(); const f = x => op === "gu" ? x.toLowerCase() : op === "gU" ? x.toUpperCase() : [...x].map(ch => ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()).join(""); const t = f(this.grab(s)), at = { ...s.a }; this.cut({ ...s, lw: false }); this.insertText(s.lw ? t.replace(/\n$/, "") : t); this.r = at.r; this.c = at.c; this.touch(); return; }
    this.mark(); put();
    if (op === "c") { if (s.lw) { this.L.splice(s.a.r, n, ""); this.r = s.a.r; this.c = 0; } else this.cut(s); this.touch(); this.mode = "i"; return; }
    this.cut(s); this.touch(); if (s.lw && n > 2) this.say(`${n} fewer lines`); this.clamp();
  }
  insertText(t) { const P = t.split("\n"), s = this.line, head = s.slice(0, this.c), tail = s.slice(this.c); this.L.splice(this.r, 1, ...P.map((x, i) => (i === 0 ? head : "") + x + (i === P.length - 1 ? tail : ""))); this.r += P.length - 1; this.c = (P.length === 1 ? head.length : 0) + P[P.length - 1].length; }
  put(after, n, reg = '"') {
    const x = this.regs[reg]; if (!x?.t) { this.say(`E353: Nothing in register ${reg}`, true); return; } this.mark();
    if (x.lw) { const rows = Array(n).fill(x.t.replace(/\n$/, "").split("\n")).flat(), at = this.r + (after ? 1 : 0); this.L.splice(at, 0, ...rows); this.r = at; this.c = Math.max(0, this.line.search(/\S/)); if (rows.length > 2) this.say(`${rows.length} more lines`); }
    else { if (after && this.line.length) this.c++; const at = { r: this.r, c: this.c }; this.insertText(x.t.repeat(n)); if (x.t.includes("\n")) { this.r = at.r; this.c = at.c; } else this.c--; } this.touch(); this.clamp();
  }

  /* ---------- normal mode ---------- */
  /** Read the pending keys as one command. Returns WAIT while it is incomplete. */
  normal() {
    const q = this.q; let i = 0, reg = '"'; const vis = this.mode === "v" || this.mode === "V";
    const num = () => { let s = ""; while (i < q.length && (/^[1-9]$/.test(q[i]) || (s && q[i] === "0"))) s += q[i++]; return +s; };
    if (q[i] === '"') { if (q.length < 3) return WAIT; reg = q[i + 1]; i += 2; } let n = num(); if (i >= q.length) return WAIT; let k = q[i++];
    if (k === "g") { if (i >= q.length) return WAIT; k += q[i++]; } if (k === "Z") { if (i >= q.length) return WAIT; k += q[i++]; }
    const go = m => { this.r = m.r; this.c = m.c; if (!m.keep) this.want = m.eol ? Infinity : m.c; this.clamp(); if (m.keep) this.c = Math.max(0, Math.min(this.want, this.line.length - 1)); };
    const N = n || 1, ins = (fn, mode = "i") => { this.mark(); fn?.(); this.mode = mode; };

    if (vis) {
      const s = this.span(this.anchor, { r: this.r, c: this.c }, this.mode === "V", true), end = () => { this.mode = "n"; };
      if (k === "Escape" || k === "Ctrl+c") { end(); this.clamp(); return; } if (k === "v" || k === "V") { if (this.mode === k) { end(); this.clamp(); } else this.mode = k; return; } if (k === "o") { [this.anchor, this.r, this.c] = [{ r: this.r, c: this.c }, this.anchor.r, this.anchor.c]; return; }
      if (k === "i" || k === "a") { if (i >= q.length) return WAIT; const o = this.object(k, q[i]); if (o) { this.anchor = o.a; this.r = o.b.r; this.c = o.b.c; if (o.lw) this.mode = "V"; } return; }
      if (k === ":") { this.mode = ":"; this.cmd = "'<,'>"; this.vis = s; return; } if (k === "p") { end(); const x = this.regs[reg]; this.regs.keep = x; this.operate("d", s, "_"); this.regs[reg] = x; this.put(false, 1, reg); return; } if (k === "J") { end(); this.r = s.a.r; this.join(Math.max(2, s.b.r - s.a.r + 1)); return; } if (k === "r") { if (i >= q.length) return WAIT; end(); this.mark(); for (let R = s.a.r; R <= s.b.r; R++) { const a = R === s.a.r ? s.a.c : 0, b = R === s.b.r ? s.b.c : this.L[R].length; this.L[R] = this.L[R].slice(0, a) + q[i].repeat(b - a) + this.L[R].slice(b); } this.touch(); return; }
      const op = { d: "d", x: "d", X: "d", D: "d", y: "y", Y: "y", c: "c", s: "c", ">": ">", "<": "<", "~": "~", u: "gu", U: "gU" }[k]; if (op) { end(); this.operate(op, "DYX".includes(k) ? { ...s, a: { r: s.a.r, c: 0 }, b: { r: s.b.r, c: this.L[s.b.r].length }, lw: true } : s, reg); return; }
    }
    if ("dcy<>".includes(k) || k === "gu" || k === "gU" || k === "g~") {
      const op = k === "g~" ? "~" : k; const n2 = num(); if (i >= q.length) return WAIT; n = (n || 1) * (n2 || 1) * (n || n2 ? 1 : 0); let m = q[i++]; if (m === "Escape") return;
      if (m === k || (k.length === 2 && m === k[1])) { const e = Math.min(this.L.length - 1, this.r + (n || 1) - 1); this.operate(op, this.span({ r: this.r, c: 0 }, { r: e, c: 0 }, true), reg); return; }
      if (m === "i" || m === "a") { if (i >= q.length) return WAIT; const o = this.object(m, q[i]); if (!o) return; if (o.empty) { if (op === "c") { this.mark(); this.r = o.a.r; this.c = o.a.c; this.mode = "i"; } return; } this.operate(op, this.span(o.a, o.b, o.lw, true), reg); return; }
      if (m === "g") { if (i >= q.length) return WAIT; m += q[i++]; } let arg; if ("fFtT".includes(m)) { if (i >= q.length) return WAIT; arg = q[i++]; } if (op === "c" && /^w$/i.test(m) && kind(this.line[this.c])) m = m === "w" ? "e" : "E", this.c--, this.back = true;
      m = ALIAS[m] ?? m; const at = { r: this.r, c: this.c }, t = this.motion(m, n, arg, true); if (this.back) { this.c++; at.c++; this.back = false; } if (!t) return; this.operate(op, this.span(at, t, t.lw, t.inc), reg); if (op === "y") this.want = this.c; return;
    }
    let arg; if ("fFtT".includes(k)) { if (i >= q.length) return WAIT; arg = q[i++]; }
    const m = this.motion(k, n, arg, false); if (m) { go(m); return; } if (m === null) return;
    switch (k) {
      case "i": ins(); return; case "a": ins(() => { if (this.line.length) this.c++; }); return; case "I": ins(() => { this.c = Math.max(0, this.line.search(/\S/)); }); return; case "A": ins(() => { this.c = this.line.length; }); return; case "R": ins(null, "R"); return;
      case "o": ins(() => { this.L.splice(this.r + 1, 0, ""); this.r++; this.c = 0; this.touch(); }); return; case "O": ins(() => { this.L.splice(this.r, 0, ""); this.c = 0; this.touch(); }); return;
      case "x": if (this.line.length) this.operate("d", this.span({ r: this.r, c: this.c }, { r: this.r, c: Math.min(this.line.length, this.c + N) }, false, false), reg); return;
      case "X": if (this.c > 0) this.operate("d", this.span({ r: this.r, c: Math.max(0, this.c - N) }, { r: this.r, c: this.c }, false, false), reg); return;
      case "s": this.operate("c", this.span({ r: this.r, c: this.c }, { r: this.r, c: Math.min(this.line.length, this.c + N) }, false, false), reg); return; case "S": this.operate("c", this.span({ r: this.r, c: 0 }, { r: Math.min(this.L.length - 1, this.r + N - 1), c: 0 }, true), reg); return;
      case "D": this.operate("d", this.span({ r: this.r, c: this.c }, { r: this.r, c: this.line.length }, false, false), reg); return; case "C": this.operate("c", this.span({ r: this.r, c: this.c }, { r: this.r, c: this.line.length }, false, false), reg); return; case "Y": this.operate("y", this.span({ r: this.r, c: 0 }, { r: Math.min(this.L.length - 1, this.r + N - 1), c: 0 }, true), reg); return;
      case "p": this.put(true, N, reg); return; case "P": this.put(false, N, reg); return; case "J": this.join(Math.max(2, n)); return;
      case "r": { if (i >= q.length) return WAIT; const ch = q[i]; if (ch === "Escape" || this.c + N > this.line.length) return; this.mark(); if (ch === "Enter") { const s = this.line; this.L.splice(this.r, 1, s.slice(0, this.c), s.slice(this.c + 1)); this.r++; this.c = 0; } else { this.L[this.r] = this.line.slice(0, this.c) + ch.repeat(N) + this.line.slice(this.c + N); this.c += N - 1; } this.touch(); return; }
      case "~": if (this.line.length) { const c = this.c; this.operate("~", this.span({ r: this.r, c }, { r: this.r, c: Math.min(this.line.length, c + N) }, false, false)); this.c = c + N; this.clamp(); } return;
      case "u": for (let j = 0; j < N; j++) this.swap(this.past, this.future, "undo"); return; case "Ctrl+r": for (let j = 0; j < N; j++) this.swap(this.future, this.past, "redo"); return;
      case ".": { const d = this.dot; if (!d) return; this.replaying = true; this.q = []; for (const x of d) this.key(x); this.replaying = false; return; }
      case "v": case "V": this.anchor = { r: this.r, c: this.c }; this.mode = k; return;
      case ":": this.mode = ":"; this.cmd = n ? `.,.+${n - 1}` : ""; return; case "/": case "?": this.mode = k; this.cmd = ""; return;
      case "Ctrl+f": case "Ctrl+d": case "Ctrl+b": case "Ctrl+u": { const h = (this.rows ?? 20) / (/[du]$/.test(k) ? 2 : 1), d = /[fd]$/.test(k) ? 1 : -1; this.r += Math.floor(h) * d * N; this.top = Math.max(0, Math.min(this.L.length - 1, this.top + Math.floor(h) * d * N)); this.clamp(); return; }
      case "Ctrl+e": this.top = Math.min(this.L.length - 1, this.top + 1); this.r = Math.max(this.r, this.top); this.clamp(); return; case "Ctrl+y": this.top = Math.max(0, this.top - 1); return;
      case "Ctrl+g": this.say(`"${this.path || "[No Name]"}" ${this.dirty ? "[Modified] " : ""}line ${this.r + 1} of ${this.L.length} --${Math.round((this.r + 1) / this.L.length * 100)}%-- col ${this.c + 1}`); return; case "Ctrl+c": this.say("Type  :qa  and press <Enter> to exit Vim"); return;
      case "ZZ": this.ex("x"); return; case "ZQ": this.ex("q!"); return; case "Ctrl+z": this.say("Suspending is not simulated here. :wq to save and quit, :q! to throw changes away."); return;
      case "Escape": case "ge": case "gv": return; case "K": this.say("Look it up in the shell instead: man <command>"); return; case "q": case "@": case "m": case "'": case "`": if (i >= q.length && k !== "q") return WAIT; this.say(k === "q" ? "Macros are not simulated here. Did you mean :q ?" : "Marks and macros are not simulated here."); return;
      default: return;
    }
  }
  join(n) { this.mark(); for (let i = 1; i < n && this.r + 1 < this.L.length; i++) { const a = this.line.replace(/\s+$/, ""), b = this.L[this.r + 1].trimStart(); this.L.splice(this.r, 2, a && b && b[0] !== ")" ? `${a} ${b}` : a + b); this.c = a.length; } this.touch(); this.clamp(); }

  /* ---------- the : line ---------- */
  range(s) {
    if (s[0] === "%") return { a: 0, b: this.L.length - 1, rest: s.slice(1), given: true }; const addr = () => {
      let r = null, m; if ((m = /^\d+/.exec(s))) r = +m[0] - 1; else if ((m = /^\$/.exec(s))) r = this.L.length - 1; else if ((m = /^\./.exec(s))) r = this.r; else if ((m = /^'<|^'>/.exec(s))) r = (m[0] === "'<" ? this.vis?.a.r : this.vis?.b.r) ?? this.r; else if ((m = /^\/((?:[^\/\\]|\\.)*)\//.exec(s))) { const re = this.regex(m[1]); r = this.L.findIndex((l, i) => i > this.r && re?.test(l)); if (r < 0) r = this.L.findIndex(l => re?.test(l)); if (r < 0) r = null; }
      if (m) s = s.slice(m[0].length); let o; while ((o = /^([+-])(\d*)/.exec(s))) { r = (r ?? this.r) + (o[1] === "+" ? 1 : -1) * (o[2] ? +o[2] : 1); s = s.slice(o[0].length); } return r;
    };
    let a = addr(), b = a; if (s[0] === "," || s[0] === ";") { s = s.slice(1); a ??= this.r; b = addr() ?? this.r; } return { a: a ?? this.r, b: b ?? this.r, rest: s, given: a !== null };
  }
  ex(src) {
    const x = this.range(src.trim()), s = x.rest.trim(), lo = Math.min(x.a, x.b), hi = Math.min(this.L.length - 1, Math.max(x.a, x.b)); if (lo < 0 || Math.max(x.a, x.b) > this.L.length) { this.say("E16: Invalid range", true); return; }
    if (!s) { if (x.given) { this.r = Math.min(this.L.length - 1, x.b); this.c = Math.max(0, this.line.search(/\S/)); this.want = this.c; } return; } let m;
    if ((m = /^s(?:ubstitute)?([^\w\s"|\\])((?:\\.|(?!\1).)*)(?:\1((?:\\.|(?!\1).)*)(?:\1([gicIne]*))?)?$/.exec(s))) {
      const [, , p, to = "", fl = ""] = m; if (p) this.pat = p; const re = this.regex(this.pat ?? "", (fl.includes("g") ? "g" : "") + (/[i]/.test(fl) ? "i" : "")); if (!re || !this.pat) { this.say(`E486: Pattern not found: ${p}`, true); return; }
      let hits = 0, rows = 0, at = null; const next = this.L.slice(); for (let r = lo; r <= hi; r++) { let n = 0; const t = this.L[r].replace(re, (...a) => { n++; const g = a.slice(0, a.findIndex((v, i) => i > 0 && typeof v === "number")); return to.replace(/\\(.)|&/g, (q, ch) => q === "&" ? g[0] : ch === "r" || ch === "n" ? "\n" : ch === "t" ? "\t" : /\d/.test(ch) ? g[+ch] ?? "" : ch); }); if (n) { hits += n; rows++; at = r; next[r] = t; } }
      if (!hits) { if (!fl.includes("e")) this.say(`E486: Pattern not found: ${this.pat}`, true); return; } if (fl.includes("n")) { this.say(`${hits} match${hits === 1 ? "" : "es"} on ${rows} line${rows === 1 ? "" : "s"}`); return; }
      this.mark(); this.L = next.flatMap(l => l.split("\n")); this.r = Math.min(at, this.L.length - 1); this.c = 0; this.lit = true; this.touch(); if (hits > 2) this.say(`${hits} substitutions on ${rows} line${rows === 1 ? "" : "s"}`); return;
    }
    if ((m = /^(d|delete|y|yank)$/.exec(s))) { this.operate(m[1][0], this.span({ r: lo, c: 0 }, { r: hi, c: 0 }, true)); return; } if ((m = /^(>|<)$/.exec(s))) { this.operate(m[1], this.span({ r: lo, c: 0 }, { r: hi, c: 0 }, true)); return; }
    if ((m = /^(g|v|global|vglobal)([^\w\s])((?:\\.|(?!\2).)*)\2\s*(?:d|delete)$/.exec(s))) { const re = this.regex(m[3]); if (!re) return; this.mark(); const keep = this.L.filter((l, i) => (x.given && (i < lo || i > hi)) || re.test(l) === (m[1][0] === "v")), n = this.L.length - keep.length; if (!n) { this.past.pop(); this.say(`E486: Pattern not found: ${m[3]}`, true); return; } this.L = keep.length ? keep : [""]; this.clamp(); this.touch(); if (n > 2) this.say(`${n} fewer lines`); return; }
    if ((m = /^(w|wr|write|wq|x|xit|exit|wa|wqa|xa)(!)?(?:\s+(.+))?$/.exec(s))) {
      const quit = /^(wq|x|xit|exit|wqa|xa)$/.test(m[1]), to = m[3]; if (to?.startsWith("!")) { this.say("Piping to a shell command is not simulated. Save with :w, or quit with :q! and use sudo.", true); return; } if (m[1][0] === "x" && !this.dirty && !to) { this.exit = 0; return; } const e = this.save(this.text, { force: !!m[2], path: to }); if (e) { this.say(e, true); return; }
      if (!to || to === this.path) this.dirty = false; if (!this.path && to) { this.path = to; this.dirty = false; } this.say(`"${to ?? this.path}" ${this.count()} written`); if (quit) this.exit = 0; return;
    }
    if ((m = /^(q|quit|qa|qall|quita|quitall)(!)?$/.exec(s))) { if (this.dirty && !m[2]) { this.say(`E37: No write since last change (add ! to override)`, true); return; } this.exit = 0; return; } if (/^cq/.test(s)) { this.exit = 1; return; }
    if ((m = /^(?:se|set)(?:\s+(.*))?$/.exec(s))) { for (const o of (m[1] ?? "").split(/\s+/).filter(Boolean)) { const no = o.startsWith("no") && o !== "number", k = { nu: "nu", number: "nu", rnu: "rnu", relativenumber: "rnu", ic: "ic", ignorecase: "ic", hls: "hls", hlsearch: "hls", list: "list", ro: "ro", readonly: "ro" }[no ? o.slice(2) : o.replace(/!$/, "")]; if (k === "ro") this.ro = !no; else if (k) this.opt[k] = o.endsWith("!") ? !this.opt[k] : !no; else if (!/^(no)?(paste|ai|autoindent|et|expandtab|si|wrap|syntax|mouse|incsearch|is|ruler|cursorline|cul|scs|smartcase)|=/.test(o)) { this.say(`E518: Unknown option: ${o}`, true); return; } } return; }
    if (/^(noh|nohl|nohlsearch)$/.test(s)) { this.lit = false; return; } if (/^(sy|syntax|colo|filetype|let|map|imap|nmap|inoremap|nnoremap)\b/.test(s)) return; if (/^e(dit)?!$/.test(s)) { while (this.past.length) { const p = this.past.pop(); this.L = p.L; } this.dirty = false; this.future = []; this.clamp(); this.say(`"${this.path}" ${this.count()}`); return; } if (/^(u|undo)$/.test(s)) { this.swap(this.past, this.future, "undo"); return; } if (/^(red|redo)$/.test(s)) { this.swap(this.future, this.past, "redo"); return; } if (/^(f|file)$/.test(s)) { this.say(`"${this.path}" ${this.L.length} lines`); return; }
    if (/^h(elp)?\b/.test(s)) { this.say("i types, Escape stops, :w saves, :q quits, :q! throws changes away. In the shell: man vim"); return; } if (s[0] === "!") { this.say("Shell escapes are not simulated. Save and quit first, then run it in the shell.", true); return; } if (/^(r|read|sp|vs|split|vsplit|tabe|e|edit|bn|bp|ls)\b/.test(s)) { this.say("This training vim opens one file at a time.", true); return; }
    this.say(`E492: Not an editor command: ${src}`, true);
  }

  /* ---------- keys ---------- */
  key(k) {
    if (this.exit !== null) return; this.splash = false;
    if (this.mode === "i" || this.mode === "R") { this.rec.push(k); this.insert(k); if (this.mode === "n") this.finish(); return; }
    if (this.mode === ":" || this.mode === "/" || this.mode === "?") { this.prompt(k); return; }
    if (!this.replaying) this.say(""); k = !this.q.length || !/^[rfFtT]$/.test(this.q[this.q.length - 1]) ? ALIAS[k] ?? k : k; if (/^(Shift|Control|Alt|Meta|CapsLock|F\d+|Tab|Insert|Unidentified|Dead)$/.test(k)) return;
    if (k === "Escape" && this.q.length) { this.q = []; this.rec = []; return; } if (!this.q.length) { this.rec = []; this.v0 = this.ver; this.n0 = this.past.length; } this.q.push(k); this.rec.push(k);
    const vis = this.mode === "v" || this.mode === "V", out = this.normal(); if (out === WAIT) return; const q = this.q; this.q = []; if (this.mode === "n") { if (!vis && !"u.".includes(q[q.length - 1]) && q[q.length - 1] !== "Ctrl+r") this.finish(); this.clamp(); if (this.want !== Infinity && !/^[jk]$/.test(q[q.length - 1])) this.want = this.c; }
  }
  finish() { if (!this.replaying && this.ver !== this.v0) this.dot = this.rec; this.rec = []; }
  insert(k) {
    const s = this.line, set = (t, c) => { this.L[this.r] = t; this.c = c; this.touch(); };
    switch (k) {
      case "Escape": case "Ctrl+c": case "Ctrl+[": this.mode = "n"; this.c = Math.max(0, this.c - 1); this.clamp(); this.want = this.c; this.say(""); return;
      case "Enter": this.L.splice(this.r, 1, s.slice(0, this.c), s.slice(this.c)); this.r++; this.c = 0; this.touch(); return;
      case "Backspace": if (this.c > 0) set(s.slice(0, this.c - 1) + s.slice(this.c), this.c - 1); else if (this.r > 0) { const p = this.L[this.r - 1]; this.L.splice(this.r - 1, 2, p + s); this.r--; this.c = p.length; this.touch(); } return;
      case "Delete": if (this.c < s.length) set(s.slice(0, this.c) + s.slice(this.c + 1), this.c); else if (this.r + 1 < this.L.length) { this.L.splice(this.r, 2, s + this.L[this.r + 1]); this.touch(); } return;
      case "ArrowLeft": this.c = Math.max(0, this.c - 1); return; case "ArrowRight": this.c = Math.min(s.length, this.c + 1); return; case "ArrowUp": this.r = Math.max(0, this.r - 1); this.clamp(); return; case "ArrowDown": this.r = Math.min(this.L.length - 1, this.r + 1); this.clamp(); return; case "Home": this.c = 0; return; case "End": this.c = s.length; return;
      case "Ctrl+w": { const h = s.slice(0, this.c).replace(/\S+\s*$|\s+$/, ""); set(h + s.slice(this.c), h.length); return; } case "Ctrl+u": set(s.slice(this.c), 0); return; case "Tab": k = "\t"; break; default: if ([...k].length !== 1) return;
    }
    if (this.mode === "R" && this.c < s.length) set(s.slice(0, this.c) + k + s.slice(this.c + 1), this.c + 1); else set(s.slice(0, this.c) + k + s.slice(this.c), this.c + k.length);
  }
  /** Paste from the clipboard: typed text in insert mode, ignored elsewhere. */
  paste(t) { if (this.mode === "i") { this.insertText(t.replace(/\r/g, "")); this.touch(); for (const ch of t) this.rec.push(ch === "\n" ? "Enter" : ch); } else if (":/?".includes(this.mode)) this.cmd += t.split("\n")[0]; }
  prompt(k) {
    const m = this.mode, end = () => { this.mode = "n"; this.vis &&= m === ":" ? this.vis : null; };
    if (k === "Escape" || k === "Ctrl+c" || k === "Ctrl+[") { end(); this.cmd = ""; this.say(""); return; } if (k === "Backspace") { if (!this.cmd) end(); else this.cmd = this.cmd.slice(0, -1); return; } if (k === "Ctrl+u") { this.cmd = ""; return; } if (k === "Ctrl+w") { this.cmd = this.cmd.replace(/\S+\s*$/, ""); return; }
    if (k === "ArrowUp") { this.cmd = this.hist[this.hist.length - 1] ?? this.cmd; return; }
    if (k === "Enter") { const s = this.cmd; end(); this.cmd = ""; this.say(""); if (m === ":") { this.hist.push(s); this.ex(s); } else this.search(s.replace(new RegExp(`(?<!\\\\)\\${m}$`), ""), m === "/" ? 1 : -1); this.clamp(); this.want = this.c; return; } if ([...k].length === 1) this.cmd += k;
  }

  /* ---------- drawing ---------- */
  /** What the screen shows: rows of text with highlights, the cursor, and the bottom line. */
  view(rows, cols) {
    this.rows = rows - 1; const g = this.opt.nu || this.opt.rnu ? Math.max(3, String(this.L.length).length) + 1 : 0, W = Math.max(10, cols - g), H = rows - 1;
    const height = r => Math.max(1, Math.ceil((screenLine(this.L[r]).out.length + (r === this.r && this.mode === "i" ? 1 : 0)) / W)); if (this.r < this.top) this.top = this.r; for (;;) { let h = 0; for (let r = this.top; r <= this.r; r++) h += height(r); if (h <= H || this.top >= this.r) break; this.top++; }
    const re = this.pat && this.lit && this.opt.hls ? this.regex(this.pat, "g") : null, sel = this.mode === "v" || this.mode === "V" ? this.span(this.anchor, { r: this.r, c: this.c }, this.mode === "V", true) : null, out = []; let cur = { row: 0, col: 0 };
    for (let r = this.top; r < this.L.length && out.length < H; r++) {
      const { out: t, at } = screenLine(this.L[r]), hl = []; if (re) for (const m of this.L[r].matchAll(re)) if (m[0]) hl.push([at[m.index], at[m.index + m[0].length], "find"]); if (sel && r >= sel.a.r && r <= sel.b.r) hl.push([r === sel.a.r ? at[sel.a.c] : 0, r === sel.b.r ? Math.max(at[Math.min(sel.b.c, at.length - 1)], 1) : t.length + 1, "sel"]);
      const n = height(r); if (r === this.r) { const x = at[Math.min(this.c, at.length - 1)]; cur = { row: out.length + Math.floor(x / W), col: g + (x % W) }; }
      for (let i = 0; i < n && out.length < H; i++) out.push({ no: g ? (i ? "" : String(this.opt.rnu && r !== this.r ? Math.abs(r - this.r) : r + 1)).padStart(g - 1) + " " : "", text: t.slice(i * W, (i + 1) * W), hl: hl.map(([a, b, k]) => [a - i * W, b - i * W, k]).filter(([a, b]) => b > 0 && a < W).map(([a, b, k]) => [Math.max(0, a), Math.min(W, b), k]) });
    }
    while (out.length < H) out.push({ tilde: true, no: "", text: "~", hl: [] });
    const cmd = ":/?".includes(this.mode), pct = this.L.length <= H ? "All" : this.top === 0 ? "Top" : this.top + H >= this.L.length ? "Bot" : `${Math.round(this.top / (this.L.length - H) * 100)}%`;
    if (cmd) cur = { row: H, col: this.cmd.length + 1 };
    return { rows: out, cursor: cur, status: cmd ? this.mode + this.cmd : this.mode !== "n" ? `-- ${this.modeName} --` : this.msg, error: !cmd && this.mode === "n" && this.err, ruler: `${this.r + 1},${this.line.length ? this.c + 1 : "0-1"}`.padEnd(14) + pct, pending: this.q.join(""), mode: this.modeName, splash: this.splash };
  }
}
