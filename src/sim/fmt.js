/** printf formatting shared by the shell builtin and awk. */
export const unescape = (s, bare) => s.replace(/\\(n|t|r|a|b|f|v|e|\\|"|'|0[0-7]{0,3}|[1-7][0-7]{0,2}|x[0-9a-fA-F]{1,2}|\/)/g, (m, x) => {
  const map = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", f: "\f", v: "\v", e: "\x1b", "\\": "\\", '"': '"', "'": bare ? "'" : "\\'", "/": "/" };
  return map[x] ?? (x[0] === "x" ? String.fromCharCode(parseInt(x.slice(1), 16)) : String.fromCharCode(parseInt(x, 8)));
});
/** One %-conversion. */
export function conv(spec, arg) {
  const [, fl, w, p, k] = /^%([-+ 0#']*)(\d+)?(?:\.(\d+))?[hlL]*([a-zA-Z%])$/.exec(spec), left = fl.includes("-"); let s;
  const num = v => { const t = String(v ?? "").trim(); if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16); if (/^["'].$/.test(t)) return t.charCodeAt(1); const n = parseFloat(t); return Number.isNaN(n) ? 0 : n; };
  const sign = (n, body) => n < 0 || Object.is(n, -0) ? "-" + body : fl.includes("+") ? "+" + body : fl.includes(" ") ? " " + body : body;
  const group = t => fl.includes("'") ? t.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : t;
  switch (k) {
    case "d": case "i": { const n = Math.trunc(num(arg)); s = sign(n, group(String(Math.abs(n)).padStart(p ? +p : 1, "0"))); break; }
    case "u": s = String(Math.trunc(Math.abs(num(arg)))); break;
    case "o": s = Math.trunc(num(arg)).toString(8); break; case "x": s = Math.trunc(num(arg)).toString(16); break; case "X": s = Math.trunc(num(arg)).toString(16).toUpperCase(); break;
    case "f": case "F": { const n = num(arg); s = sign(n, group(Math.abs(n).toFixed(p ? +p : 6))); break; }
    case "e": case "E": s = num(arg).toExponential(p ? +p : 6).replace(/e([+-])(\d)$/, "e$10$2"); if (k === "E") s = s.toUpperCase(); break;
    case "g": case "G": s = String(+num(arg).toPrecision(p ? +p || 1 : 6)); break;
    case "c": s = typeof arg === "number" ? String.fromCharCode(arg) : String(arg ?? "").slice(0, 1); break;
    case "b": s = unescape(String(arg ?? "")); break;
    case "q": s = /^[\w@%+=:,.\/-]+$/.test(arg ?? "") ? arg : `'${String(arg ?? "").replace(/'/g, "'\\''")}'`; break;
    default: s = String(arg ?? ""); if (p !== undefined) s = s.slice(0, +p);
  }
  const W = +(w ?? 0); if (s.length >= W) return s;
  if (left) return s.padEnd(W); if (fl.includes("0") && "diuoxXfFeEgG".includes(k)) { const neg = /^[-+ ]/.test(s) ? s[0] : ""; return neg + s.slice(neg.length).padStart(W - neg.length, "0"); }
  return s.padStart(W);
}
/** Format with a list of arguments. `cycle` repeats the format until the arguments run out, like printf(1). */
export function format(f, args, { cycle = false, bad } = {}) {
  const parts = f.match(/%%|%[-+ 0#']*(?:\*|\d+)?(?:\.(?:\*|\d+))?[hlL]*[a-zA-Z]|%|[^%]+/g) ?? [], a = args.slice(); let out = "", took;
  do {
    took = false;
    for (let p of parts) {
      if (p === "%%") { out += "%"; continue; } if (p[0] !== "%" || p.length < 2) { out += p; continue; }
      while (p.includes("*")) { p = p.replace("*", String(parseInt(a.shift() ?? 0, 10) || 0)).replace(/%-?-/, "%-"); took = true; }
      if (a.length) took = true; const v = a.shift(), k = p[p.length - 1];
      if (bad && v !== undefined && "diouxXeEfgG".includes(k) && !/^\s*[-+]?(0x[\da-f]+|\d+\.?\d*(e[-+]?\d+)?|\.\d+)\s*$/i.test(v) && !/^["']/.test(v)) bad(v);
      out += conv(p, v ?? (/[diouxXeEfgG]/.test(k) ? 0 : ""));
    }
  } while (cycle && a.length && took);
  return out;
}
