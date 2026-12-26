/**
 * The terminal behind the glass. It keeps the text on screen, edits the command line,
 * and runs the full-screen programs (vim, nano, less, top). It knows nothing about React.
 *
 * The simulator calls it as `io`: write, readCommand, readLine, sleep, page, live, edit, clear, effect.
 * The page calls key(name) and paste(text), and redraws when `v` changes.
 */
import { complete } from "../sim/complete.js";
import { Nano } from "../sim/nano.js";
import { Vim } from "../sim/vim.js";
import { ansi, untab, width, wrap } from "./ansi.js";

const MAX = 2400, never = () => new Promise(() => {}), raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : null;
const wordLeft = (t, i) => { while (i > 0 && !/\w/.test(t[i - 1])) i--; while (i > 0 && /\w/.test(t[i - 1])) i--; return i; };
const wordRight = (t, i) => { while (i < t.length && !/\w/.test(t[i])) i++; while (i < t.length && /\w/.test(t[i])) i++; return i; };
let ids = 0;

export class Tty {
  /** hooks: effect(name, data) may return a promise; sound(name); typed() on every key at a prompt. */
  constructor({ cols = 100, rows = 30, pace = 1, hooks = {} } = {}) {
    Object.assign(this, { cols, rows, pace, hooks, lines: [], tail: [], style: {}, input: null, screen: null, busy: null, ahead: [], cut: "", intr: false, dead: false, v: 0 }); this.subs = new Set();
    this.subscribe = f => { this.subs.add(f); return () => this.subs.delete(f); };
  }
  /** Tell the page to redraw, once per frame at most. */
  touch() {
    if (this.due || this.dead) return; this.due = true; const go = () => { if (!this.due) return; this.due = false; this.v++; for (const f of this.subs) f(); };
    if (raf) { raf(go); setTimeout(go, 50); } else setTimeout(go, 0);
  }
  /** Close the terminal. Anything still waiting is simply dropped. */
  stop() { this.dead = true; this.busy?.clear?.(); this.screen?.clear?.(); this.input = this.busy = this.screen = null; this.subs.clear(); }

  /* ---------- output ---------- */
  push(parts, kind = "") { this.lines.push({ id: ++ids, parts, kind }); if (this.lines.length > MAX) this.lines.splice(0, this.lines.length - MAX); }
  write(text) {
    if (this.dead || !text) return; let s = String(text).replace(/\r\n/g, "\n"); if (s.includes("\x07")) { this.hooks.sound?.("bell"); s = s.replace(/\x07/g, ""); }
    const wipe = s.lastIndexOf("\x1b[2J"); if (wipe >= 0) { this.clear(); s = s.slice(wipe + 4).replace(/^\x1b\[H/, ""); }
    s.split("\n").forEach((l, i) => { if (i) { this.push(this.tail, this.edge ? "cut" : ""); this.tail = []; this.edge = false; } if (l.includes("\x1b[?7l")) this.edge = true; const cr = l.lastIndexOf("\r"); if (cr >= 0 && cr < l.length - 1) { this.tail = []; l = l.slice(cr + 1); } l = l.replace(/\r/g, "").replace(/[^\n]\x08/g, ""); if (l) for (const p of ansi(l, this.style)) this.tail.push({ t: untab(p.t, width(this.tail)), c: p.c }); });
    this.touch(); return true;
  }
  /** A line that is not from the machine: Dash, or the game. */
  note(text, kind = "note") { if (this.dead) return; if (this.tail.length) { this.push(this.tail); this.tail = []; } this.push([{ t: text, c: "" }], kind); this.touch(); }
  clear() { this.lines = []; this.tail = []; this.style = {}; this.touch(); }
  async effect(name, data) { if (this.dead) return never(); return this.hooks.effect?.(name, data); }

  /* ---------- input ---------- */
  readCommand(prompt, sh, cont = false) { return this.open({ kind: "command", prompt, sh, cont, history: sh?.con?.history ?? [], before: cont ? this.block : "" }); }
  readLine(prompt = "", { hidden = false } = {}) { return this.open({ kind: "line", prompt, hidden }); }
  open(o) {
    if (this.dead) return never(); this.intr = false;
    return new Promise(resolve => {
      const cut = o.prompt.lastIndexOf("\n"); if (cut >= 0) this.write(o.prompt.slice(0, cut + 1)); const head = [...this.tail, ...ansi(o.prompt.slice(cut + 1)).map(p => ({ t: p.t, c: `${p.c} ${o.kind === "command" ? "ps" : ""}`.trim() }))]; this.tail = [];
      this.input = { ...o, head, text: "", pos: 0, at: null, stash: "", search: null, options: null, resolve }; this.touch(); for (const k of this.ahead.splice(0)) k.paste ? this.paste(k.paste) : this.key(k);
    });
  }
  /** Leave the prompt. The line stays on screen the way it was typed. */
  finish(value, { mark = "", hold = false } = {}) {
    const i = this.input, shown = i.hidden ? "" : i.text; this.input = null; if (i.kind === "command") this.block = typeof value === "string" ? `${i.before}${value}\n` : ""; /* the lines so far, for a command that takes more than one */ const line = [...i.head, { t: shown + mark, c: i.kind === "command" ? "cmd" : "" }]; if (hold) this.tail = line; else this.push(line, i.kind === "command" ? "cmd" : ""); this.touch(); i.resolve(value);
  }
  paste(t) {
    if (this.dead || !t) return; t = t.replace(/\r\n?/g, "\n"); const S = this.screen; if (S) { if (S.ed) { S.ed.paste(t); this.touch(); } else if (S.ask !== null && S.ask !== undefined) { S.ask += t.split("\n")[0]; this.touch(); } return; }
    if (!this.input) { this.ahead.push({ paste: t }); return; } const i = this.input; if (i.kind === "command") t = t.replace(/\n+$/, ""); else t = t.split("\n")[0]; this.put(t); this.touch();
  }
  put(t) { const i = this.input; if (i.search) this.endSearch(); i.text = i.text.slice(0, i.pos) + t + i.text.slice(i.pos); i.pos += t.length; i.options = null; }

  /** One key press, by name: "a", "Enter", "Ctrl+c", "Alt+b", "ArrowUp". Returns true when it was used. */
  key(k) {
    if (this.dead) return false; if (this.screen) { this.screen.key(k); this.touch(); return true; }
    if (!this.input) {
      if (k === "Ctrl+c" || k === "Ctrl+\\") { this.ahead = []; if (this.busy) this.busy.end("INT"); else this.intr = true; } else if (k === "Ctrl+z") this.busy?.end("TSTP"); else if (this.ahead.length < 400) this.ahead.push(k); return true;
    }
    const i = this.input, used = i.search ? this.searchKey(k) : this.edit1(k); this.touch(); return used;
  }
  edit1(k) {
    const i = this.input, t = i.text, set = (text, pos) => { i.text = text; i.pos = pos; }, was = i.options; i.options = null; if (k !== "Alt+.") i.dot = null;
    switch (k) {
      case "Enter": case "Ctrl+j": case "Ctrl+m": this.hooks.sound?.("enter"); this.finish(t); return true;
      case "Ctrl+c": if (i.kind === "command") { this.finish(false, { mark: "^C" }); } else this.finish(false, { hold: true }); return true;
      case "Ctrl+d": if (!t) { this.finish(null); return true; } set(t.slice(0, i.pos) + t.slice(i.pos + 1), i.pos); return true;
      case "Backspace": case "Ctrl+h": if (i.pos) { set(t.slice(0, i.pos - 1) + t.slice(i.pos), i.pos - 1); this.hooks.typed?.(); } return true;
      case "Delete": set(t.slice(0, i.pos) + t.slice(i.pos + 1), i.pos); return true;
      case "ArrowLeft": case "Ctrl+b": i.pos = Math.max(0, i.pos - 1); return true;
      case "ArrowRight": case "Ctrl+f": i.pos = Math.min(t.length, i.pos + 1); return true;
      case "Home": case "Ctrl+a": i.pos = 0; return true;
      case "End": case "Ctrl+e": i.pos = t.length; return true;
      case "Ctrl+ArrowLeft": case "Alt+ArrowLeft": case "Alt+b": i.pos = wordLeft(t, i.pos); return true;
      case "Ctrl+ArrowRight": case "Alt+ArrowRight": case "Alt+f": i.pos = wordRight(t, i.pos); return true;
      case "Ctrl+u": this.cut = t.slice(0, i.pos); set(t.slice(i.pos), 0); return true;
      case "Ctrl+k": this.cut = t.slice(i.pos); set(t.slice(0, i.pos), i.pos); return true;
      case "Ctrl+w": { const a = t.slice(0, i.pos).replace(/\S+\s*$/, ""); this.cut = t.slice(a.length, i.pos); set(a + t.slice(i.pos), a.length); return true; }
      case "Alt+Backspace": case "Ctrl+Backspace": { const p = wordLeft(t, i.pos); this.cut = t.slice(p, i.pos); set(t.slice(0, p) + t.slice(i.pos), p); return true; }
      case "Alt+d": case "Ctrl+Delete": { const p = wordRight(t, i.pos); this.cut = t.slice(i.pos, p); set(t.slice(0, i.pos) + t.slice(p), i.pos); return true; }
      case "Ctrl+y": this.put(this.cut); return true;
      case "Ctrl+t": if (i.pos > 0 && t.length > 1) { const p = Math.min(i.pos, t.length - 1); set(t.slice(0, p - 1) + t[p] + t[p - 1] + t.slice(p + 1), p + 1); } return true;
      case "Ctrl+l": this.lines = []; return true;
    }
    if (i.kind === "command") switch (k) {
      case "ArrowUp": case "Ctrl+p": this.recall(-1); return true;
      case "ArrowDown": case "Ctrl+n": this.recall(1); return true;
      case "Ctrl+r": i.search = { q: "", at: i.history.length, hit: null }; return true;
      case "Tab": this.tab(was); return true;
      case "Escape": return true;
      case "Alt+.": case "Alt+_": { const H = i.history, d = i.dot ?? { n: 0, len: 0 }, words = (H[H.length - 1 - d.n] ?? "").split(/\s+/), w = words[words.length - 1]; if (!w) return true; set(t.slice(0, i.pos - d.len) + w + t.slice(i.pos), i.pos - d.len + w.length); i.dot = { n: d.n + 1, len: w.length }; return true; }
    }
    if ([...k].length === 1) { this.put(k); this.hooks.typed?.(); return true; } return false;
  }
  /** Older and newer commands. What you were typing is kept at the bottom. */
  recall(step) { const i = this.input, H = i.history, at = (i.at ?? H.length) + step; if (at < 0 || at > H.length) return; if (i.at === null || i.at === H.length) i.stash = i.text; i.at = at; i.text = at === H.length ? i.stash : H[at]; i.pos = i.text.length; }
  tab() {
    const i = this.input; let r; try { r = complete(i.sh, i.text, i.pos); } catch { return; } const same = r.line === i.text; i.text = r.line; i.pos = r.pos;
    if (r.options.length) { if (same || !r.partial) this.hooks.sound?.("tab"); i.options = r.options; } else if (same) this.hooks.sound?.("bell");
  }
  /** Ctrl+R */
  searchKey(k) {
    const i = this.input, s = i.search, look = (from, q) => { if (!q) return -1; for (let n = Math.min(from, i.history.length - 1); n >= 0; n--) if (i.history[n].includes(q)) return n; return -1; };
    const go = (from, q) => { const n = look(from, q); s.q = q; s.bad = q !== "" && n < 0; if (n >= 0) { s.at = n; s.hit = i.history[n]; } };
    if (k === "Ctrl+r") { go(s.at - 1, s.q); return true; } if (k === "Ctrl+g" || k === "Ctrl+c") { i.search = null; return true; } if (k === "Backspace" || k === "Ctrl+h") { s.hit = null; s.at = i.history.length; go(s.at, s.q.slice(0, -1)); return true; }
    if ([...k].length === 1) { go(s.hit === null ? i.history.length : s.at, s.q + k); return true; } this.endSearch(); if (k === "Escape") return true; return this.edit1(k);
  }
  endSearch() { const i = this.input, s = i.search; i.search = null; if (s?.hit != null) { i.text = s.hit; i.pos = Math.max(0, s.hit.indexOf(s.q)) + s.q.length; } }

  /* ---------- waiting ---------- */
  /** Wait, unless Ctrl+C ("INT") or Ctrl+Z ("TSTP") comes first. poll runs once a second meanwhile. */
  sleep(ms, { poll } = {}) {
    if (this.dead) return never(); if (this.intr) { this.intr = false; return Promise.resolve("INT"); } if (ms <= 0) return new Promise(r => setTimeout(() => { if (this.dead) return; const x = this.intr; this.intr = false; r(x ? "INT" : undefined); }, 0));
    return new Promise((res, rej) => {
      let t, p, over = false; const job = { ms: ms * this.pace, clear: () => { over = true; clearTimeout(t); clearTimeout(p); }, end: v => { if (over) return; job.clear(); if (this.busy === job) this.busy = null; this.touch(); res(v); } }; this.busy = job; this.touch();
      if (Number.isFinite(ms)) t = setTimeout(() => job.end(undefined), ms * this.pace); const tick = async () => { try { await poll(); } catch (e) { if (!over) { job.clear(); this.busy = null; rej(e); } return; } if (!over) p = setTimeout(tick, 1000); }; if (poll) p = setTimeout(tick, 1000);
    });
  }

  /* ---------- full screen ---------- */
  show(S) { if (this.dead) return never(); return new Promise(res => { S.close = v => { S.clear?.(); if (this.screen === S) this.screen = null; this.touch(); res(v); }; this.screen = S; this.touch(); for (const k of this.ahead.splice(0)) if (!k.paste && this.screen === S) this.key(k); }); }
  edit(o) { const ed = new (o.mode === "nano" ? Nano : Vim)(o); return this.show({ kind: o.mode, ed, title: o.title ?? o.path, key(k) { ed.key(k); if (ed.exit !== null) this.close(ed.exit); } }); }
  /** less */
  page(text, title = "", { end = false } = {}) {
    const st = {}, src = String(text).replace(/\n$/, "").split("\n").map(l => ansi(untab(l), st)), T = this; let rows = null, at = 0;
    const S = {
      kind: "page", title, top: end ? Infinity : 0, ask: null, dir: 1, q: "", msg: "",
      rows() { if (!rows || at !== T.cols) { at = T.cols; rows = src.flatMap(p => wrap(p, at)); } return rows; }, get high() { return Math.max(1, T.rows - 1); }, get last() { return Math.max(0, this.rows().length - this.high); },
      view() { this.top = Math.max(0, Math.min(this.top, this.last)); const R = this.rows(), done = this.top >= this.last; return { rows: R.slice(this.top, this.top + this.high), high: this.high, q: this.q, status: this.ask !== null ? (this.dir > 0 ? "/" : "?") + this.ask : this.msg || (done ? "(END)" : this.title ? `${this.title} line ${this.top + 1}` : ":"), pct: Math.round(Math.min(1, (this.top + this.high) / R.length) * 100), done }; },
      find(d) { const R = this.rows(); if (!this.q) { this.msg = "No previous search"; return; } let re; try { re = new RegExp(this.q, /[A-Z]/.test(this.q) ? "" : "i"); } catch { this.msg = "Invalid pattern"; return; } for (let i = this.top + (this.fresh ? 0 : d); i >= 0 && i < R.length; i += d) if (re.test(R[i].map(p => p.t).join(""))) { this.top = i; this.fresh = false; return; } this.msg = "Pattern not found"; },
      key(k) {
        this.msg = ""; if (this.ask !== null) { if (k === "Enter") { if (this.ask) this.q = this.ask; this.ask = null; this.fresh = true; this.find(this.dir); this.fresh = false; } else if (k === "Escape" || k === "Ctrl+c") this.ask = null; else if (k === "Backspace") this.ask = this.ask ? this.ask.slice(0, -1) : null; else if ([...k].length === 1) this.ask += k; return; }
        const H = this.high; this.top = Math.max(0, Math.min(this.top, this.last));
        switch (k) {
          case "q": case "Q": case "Ctrl+c": case "Escape": case "Z": this.close(0); return;
          case "j": case "e": case "ArrowDown": case "Enter": case "Ctrl+n": this.top++; break; case "k": case "y": case "ArrowUp": case "Ctrl+p": this.top--; break;
          case " ": case "f": case "PageDown": case "Ctrl+f": case "Ctrl+v": this.top += H; break; case "b": case "PageUp": case "Ctrl+b": this.top -= H; break; case "d": case "Ctrl+d": this.top += H >> 1; break; case "u": case "Ctrl+u": this.top -= H >> 1; break;
          case "g": case "Home": case "<": this.top = 0; break; case "G": case "End": case ">": this.top = Infinity; break; case "/": this.ask = ""; this.dir = 1; break; case "?": this.ask = ""; this.dir = -1; break; case "n": this.find(this.dir); break; case "N": this.find(-this.dir); break;
          case "h": this.msg = "space next page   b back   / search   n next hit   g top   G end   q quit"; break;
        }
        this.top = Math.max(0, Math.min(this.top, this.last));
      }
    }; return this.show(S);
  }
  /** top, watch. render(key) gives the next picture, or null to end. */
  async live(render, { title = "", hint = "q quit" } = {}) {
    const first = await render(); if (first === null || this.dead) return; let t, queue = Promise.resolve(), over = false; const T = this;
    const S = { kind: "live", title, hint, text: first, clear() { over = true; clearTimeout(t); }, key(k) { if (/^(q|Q|Ctrl\+c|Ctrl\+d|Escape)$/.test(k)) { this.close(0); return; } draw(k); } };
    const draw = k => { queue = queue.then(async () => { if (over) return; const x = await render(k); if (over) return; if (x === null) S.close(0); else { S.text = x; T.touch(); } }).catch(e => { S.close(0); T.hooks.bug?.(e); }); return queue; };
    const loop = () => { t = setTimeout(async () => { await draw(); if (!over) loop(); }, 1000); }; loop(); return this.show(S);
  }
}

/** The name of a key press, or null when the browser should have it. */
export function keyName(e) {
  const k = e.key; if (!k || k === "Dead" || k === "Process" || k === "Unidentified" || e.isComposing || e.metaKey) return null; if (/^(Shift|Control|Alt|Meta|AltGraph|CapsLock|NumLock|ScrollLock|ContextMenu|OS)$/.test(k)) return null;
  const gr = e.getModifierState?.("AltGraph"), ctrl = e.ctrlKey && !gr, alt = e.altKey && !gr; if (k.length > 1 && /^F\d+$/.test(k)) return k;
  if (ctrl) { if (e.shiftKey && !/^[_^@]$/.test(k)) return null; if (/^[=+\-0-9]$/.test(k)) return null; return `Ctrl+${k.length === 1 ? k.toLowerCase() : k}`; } if (alt) return `Alt+${k.length === 1 ? k.toLowerCase() : k}`; return k === "Tab" && e.shiftKey ? "Shift+Tab" : k;
}
