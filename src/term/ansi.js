/** Colour codes to styled pieces of text: [{ t: "text", c: "class names" }]. */
const RE = /\x1b\[([\d;?]*)([A-Za-z])/g;

function paint(st, codes) {
  const n = codes === "" ? [0] : codes.split(";").map(Number);
  for (let i = 0; i < n.length; i++) {
    const k = n[i];
    if (k === 0) { for (const x of Object.keys(st)) delete st[x]; } else if (k === 1) st.b = 1; else if (k === 2) st.d = 1; else if (k === 4) st.u = 1; else if (k === 7) st.r = 1; else if (k === 22) { delete st.b; delete st.d; } else if (k === 27) delete st.r;
    else if (k >= 30 && k <= 37) st.f = k - 30; else if (k >= 90 && k <= 97) st.f = k - 82; else if (k === 39) delete st.f; else if (k >= 40 && k <= 47) st.g = k - 40; else if (k === 49) delete st.g;
    else if (k === 38 && n[i + 1] === 5) { st.f = n[i + 2] < 16 ? n[i + 2] : 3; i += 2; }
  }
}
const cls = st => [st.f !== undefined && `f${st.f}`, st.g !== undefined && `g${st.g}`, st.b && "bold", st.d && "dim", st.u && "ul", st.r && "rev"].filter(Boolean).join(" ");

/** Split a string into styled parts. `st` carries the style from one write to the next. */
export function ansi(s, st = {}) {
  const out = []; let last = 0; RE.lastIndex = 0;
  for (let m; (m = RE.exec(s));) { if (m.index > last) out.push({ t: s.slice(last, m.index), c: cls(st) }); if (m[2] === "m") paint(st, m[1]); last = RE.lastIndex; }
  if (last < s.length) out.push({ t: s.slice(last), c: cls(st) }); return out;
}
export const width = parts => parts.reduce((n, p) => n + p.t.length, 0);
export const plain = parts => parts.map(p => p.t).join("");
/** Cut one line into rows of at most `cols` characters. */
export function wrap(parts, cols) {
  const rows = [[]]; let n = 0;
  for (const p of parts) for (let t = p.t; t;) { if (n === cols) { rows.push([]); n = 0; } const cut = t.slice(0, cols - n); rows[rows.length - 1].push({ t: cut, c: p.c }); n += cut.length; t = t.slice(cut.length); }
  return rows;
}
/** Turn tabs into spaces, counting from column `at`. */
export const untab = (s, at = 0) => { if (!s.includes("\t")) return s; let out = "", n = at; for (const ch of s) { if (ch === "\t") { const k = 8 - n % 8; out += " ".repeat(k); n += k; } else { out += ch; n++; } } return out; };
