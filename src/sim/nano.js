/** A small nano with the same interface as the small vim: key(), paste(), view(), exit. */
import { screenLine } from "./vim.js";

export class Nano {
  constructor({ path = "", text = "", isNew = false, note = null, line = 1, save = () => null } = {}) {
    this.path = path; this.save = save; this.L = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n"); this.r = Math.min(Math.max(line, 1), this.L.length) - 1; this.c = 0; this.top = 0;
    this.dirty = false; this.exit = null; this.ask = null; this.cutBuf = []; this.past = []; this.msg = note ?? (path && isNew ? "New File" : `Read ${this.text ? this.L.length : 0} line${this.L.length === 1 ? "" : "s"}`);
  }
  get text() { return this.L.length === 1 && !this.L[0] ? "" : this.L.join("\n") + "\n"; }
  get line() { return this.L[this.r]; }
  mark() { this.past.push({ L: this.L.slice(), r: this.r, c: this.c }); if (this.past.length > 300) this.past.shift(); this.dirty = true; }
  write(path, quit) { const e = this.save(this.text, { path: path || undefined }); if (e) { this.msg = e; return; } this.path = path || this.path; this.dirty = false; this.msg = `Wrote ${this.text ? this.L.length : 0} line${this.L.length === 1 ? "" : "s"}`; if (quit) this.exit = 0; }
  find(p) { if (p) this.pat = p; if (!this.pat) return; const n = this.L.length, low = this.pat.toLowerCase(); for (let i = 0; i <= n; i++) { const r = (this.r + i) % n, c = this.L[r].toLowerCase().indexOf(low, i === 0 ? this.c + 1 : 0); if (c >= 0) { this.r = r; this.c = c; this.msg = i && r <= this.r && i >= n - this.r ? "Search Wrapped" : ""; return; } } this.msg = `"${this.pat}" not found`; }
  key(k) {
    if (this.exit !== null) return; this.msg = "";
    if (this.ask) {
      const a = this.ask; if (k === "Ctrl+c" || k === "Escape") { this.ask = null; this.msg = "Cancelled"; return; }
      if (a.k === "quit") { if (/^[yY]$/.test(k)) this.ask = { k: "save", text: this.path, quit: true }; else if (/^[nN]$/.test(k)) this.exit = 0; return; }
      if (k === "Enter") { this.ask = null; if (a.k === "save") { if (!a.text) this.msg = "Cancelled"; else this.write(a.text, a.quit); } else if (a.k === "find") this.find(a.text); else if (a.k === "goto") { const n = parseInt(a.text, 10); if (n) { this.r = Math.min(this.L.length, Math.max(1, n)) - 1; this.c = 0; } } return; }
      if (k === "Backspace") a.text = a.text.slice(0, -1); else if (k === "Ctrl+u") a.text = ""; else if ([...k].length === 1) a.text += k; return;
    }
    const s = this.line, put = (t, c) => { this.L[this.r] = t; this.c = c; }, H = Math.max(1, (this.rows ?? 20) - 1);
    switch (k) {
      case "Ctrl+x": case "F2": if (this.dirty) this.ask = { k: "quit", text: "" }; else this.exit = 0; return;
      case "Ctrl+o": case "Ctrl+s": case "F3": if (k === "Ctrl+s" && this.path) this.write(this.path); else this.ask = { k: "save", text: this.path }; return;
      case "Ctrl+w": case "F6": this.ask = { k: "find", text: "" }; return; case "Alt+w": this.find(); return; case "Ctrl+_": case "Ctrl+/": case "Alt+g": this.ask = { k: "goto", text: "" }; return;
      case "Ctrl+k": case "F9": this.mark(); this.cutBuf = this.lastCut ? [...this.cutBuf, s] : [s]; this.L.splice(this.r, 1); if (!this.L.length) this.L = [""]; this.r = Math.min(this.r, this.L.length - 1); this.c = 0; this.lastCut = true; return;
      case "Ctrl+u": case "F10": if (this.cutBuf.length) { this.mark(); this.L.splice(this.r, 0, ...this.cutBuf); this.r += this.cutBuf.length; this.lastCut = false; this.c = 0; if (this.r >= this.L.length) this.L.push(""); } return;
      case "Alt+u": { const p = this.past.pop(); if (p) { this.L = p.L; this.r = p.r; this.c = p.c; this.msg = "Undid action"; } else this.msg = "Nothing to undo"; return; }
      case "Ctrl+c": this.msg = `line ${this.r + 1}/${this.L.length} (${Math.round((this.r + 1) / this.L.length * 100)}%), col ${this.c + 1}/${s.length + 1}`; return; case "Ctrl+g": case "F1": this.msg = "Type to edit. Ctrl+O saves, Ctrl+X exits, F6 searches, Ctrl+K cuts a line, Ctrl+U pastes it."; return;
      case "ArrowLeft": case "Ctrl+b": if (this.c) this.c--; else if (this.r) { this.r--; this.c = this.line.length; } break; case "ArrowRight": case "Ctrl+f": if (this.c < s.length) this.c++; else if (this.r + 1 < this.L.length) { this.r++; this.c = 0; } break;
      case "ArrowUp": case "Ctrl+p": if (this.r) this.r--; this.c = Math.min(this.c, this.line.length); break; case "ArrowDown": case "Ctrl+n": if (this.r + 1 < this.L.length) this.r++; this.c = Math.min(this.c, this.line.length); break;
      case "Home": case "Ctrl+a": this.c = 0; break; case "End": case "Ctrl+e": this.c = s.length; break; case "PageDown": case "Ctrl+v": this.r = Math.min(this.L.length - 1, this.r + H); this.c = 0; break; case "PageUp": case "Ctrl+y": this.r = Math.max(0, this.r - H); this.c = 0; break;
      case "Enter": this.mark(); this.L.splice(this.r, 1, s.slice(0, this.c), s.slice(this.c)); this.r++; this.c = 0; break;
      case "Backspace": case "Ctrl+h": if (this.c) { this.mark(); put(s.slice(0, this.c - 1) + s.slice(this.c), this.c - 1); } else if (this.r) { this.mark(); const p = this.L[this.r - 1]; this.L.splice(this.r - 1, 2, p + s); this.r--; this.c = p.length; } break;
      case "Delete": case "Ctrl+d": if (this.c < s.length) { this.mark(); put(s.slice(0, this.c) + s.slice(this.c + 1), this.c); } else if (this.r + 1 < this.L.length) { this.mark(); this.L.splice(this.r, 2, s + this.L[this.r + 1]); } break;
      case "Tab": this.mark(); put(s.slice(0, this.c) + "\t" + s.slice(this.c), this.c + 1); break; default: if ([...k].length === 1) { this.mark(); put(s.slice(0, this.c) + k + s.slice(this.c), this.c + k.length); }
    }
    this.lastCut = false;
  }
  paste(t) { t = t.replace(/\r/g, ""); if (this.ask) { this.ask.text += t.split("\n")[0]; return; } this.mark(); const P = t.split("\n"), s = this.line, h = s.slice(0, this.c), e = s.slice(this.c); this.L.splice(this.r, 1, ...P.map((x, i) => (i ? "" : h) + x + (i === P.length - 1 ? e : ""))); this.r += P.length - 1; this.c = (P.length === 1 ? h.length : 0) + P[P.length - 1].length; }
  view(rows, cols) {
    const H = rows - 4; this.rows = H; if (this.r < this.top) this.top = this.r; if (this.r >= this.top + H) this.top = this.r - H + 1; const out = []; let cur = { row: 1, col: 0 };
    for (let r = this.top; r < this.top + H; r++) { if (r >= this.L.length) { out.push({ no: "", text: "", hl: [] }); continue; } const { out: t, at } = screenLine(this.L[r]); let off = 0; if (r === this.r) { const x = at[Math.min(this.c, at.length - 1)]; off = x >= cols - 1 ? x - cols + 10 : 0; cur = { row: 1 + r - this.top, col: x - off }; } out.push({ no: "", text: t.slice(off, off + cols), hl: [] }); }
    const a = this.ask, status = a ? a.k === "quit" ? "Save modified buffer?   Y Yes   N No   Ctrl+C Cancel" : `${{ save: "File Name to Write", find: "Search", goto: "Enter line number" }[a.k]}: ${a.text}` : this.msg; if (a) cur = { row: H + 1, col: a.k === "quit" ? 22 : status.length };
    return { head: `  GNU nano 5.6.1`, title: this.path || "New Buffer", modified: this.dirty, rows: out, cursor: cur, status, keys: [["^O", "Write Out"], ["^X", "Exit"], ["F6", "Where Is"], ["^K", "Cut Line"], ["^U", "Paste"], ["M-U", "Undo"]], mode: "NANO" };
  }
}
