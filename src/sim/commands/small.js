/** Small tools for text and bytes: fold, expand, fmt, shuf, split, join, od, hexdump, xxd, zgrep, printenv. */
import { FsError } from "../vfs.js";
import { lines, parseSize } from "../util.js";

const count = (c, s, what) => { const n = parseSize(String(s)); if (n === null || n < 0) c.fail(`invalid ${what}: ‘${s}’`); return n; };

function fold(c) {
  c.args = c.args.map(a => /^-\d+$/.test(a) ? "-w" + a.slice(1) : a); const o = c.opt("w:sb", { width: "w:", spaces: "s", bytes: "b" }), w = count(c, o.w ?? 80, "number of columns") || c.fail("invalid number of columns: ‘0’");
  return c.eachInput(o._, t => { for (let l of lines(t)) { while (l.length > w) { const at = o.s ? l.lastIndexOf(" ", w - 1) + 1 || w : w; c.line(l.slice(0, at)); l = l.slice(at); } c.line(l); } });
}
function expand(c) {
  const o = c.opt("t:i", { tabs: "t:", initial: "i" }), n = count(c, o.t ?? 8, "tab size") || c.fail("tab size cannot be 0");
  return c.eachInput(o._, t => c.out(t.replace(/^.*$/gm, l => { let s = ""; for (const ch of l) s += ch === "\t" && !(o.i && s.trim()) ? " ".repeat(n - s.length % n) : ch; return s; })));
}
function fmt(c) {
  c.args = c.args.map(a => /^-\d+$/.test(a) ? "-w" + a.slice(1) : a); const o = c.opt("w:us", { width: "w:", "uniform-spacing": "u", "split-only": "s" }), w = count(c, o.w ?? 75, "width");
  return c.eachInput(o._, t => { for (const p of t.replace(/\n$/, "").split(/\n(?=\s*\n)|\n(?=\s)/)) { if (!p.trim()) { c.line(""); continue; } const pre = /^\n?(\s*)/.exec(p)[1]; if (/^\n/.test(p)) c.line(""); let l = pre; for (const x of p.trim().split(/\s+/)) { if (l.trim() && l.length + 1 + x.length > w) { c.line(l); l = pre + x; } else l += (l.trim() ? " " : "") + x; } c.line(l); } });
}
async function shuf(c) {
  const o = c.opt("n:ei:ro:z", { "head-count": "n:", echo: "e", "input-range": "i:", repeat: "r", output: "o:" }); let L; const r = o.i === undefined ? null : /^(\d+)-(\d+)$/.exec(o.i); if (o.i !== undefined && !r) c.fail(`invalid input range: ‘${o.i}’`);
  if (r) L = Array.from({ length: Math.max(0, r[2] - r[1] + 1) }, (_, i) => String(+r[1] + i)); else if (o.e) L = o._.slice(); else L = lines(o._[0] && o._[0] !== "-" ? c.vfs.read(o._[0], c.fo) : await c.stdin.readAll());
  const n = o.n === undefined ? Infinity : count(c, o.n, "line count"), out = []; if (o.r) { if (n === Infinity) c.fail("no end in sight: use -n with -r here"); while (L.length && out.length < n) out.push(L[c.sys.rand(L.length)]); } else while (L.length && out.length < n) out.push(L.splice(c.sys.rand(L.length), 1)[0]);
  const t = out.map(l => l + "\n").join(""); if (o.o) c.vfs.write(o.o, t, c.fo); else c.out(t);
}
async function split(c) {
  c.args = c.args.flatMap(a => /^-\d+$/.test(a) ? ["-l", a.slice(1)] : [a]); const o = c.opt("l:b:a:dn:", { lines: "l:", bytes: "b:", "suffix-length": "a:", "numeric-suffixes": "d", number: "n:", "additional-suffix": "tail:", verbose: "v" }), t = o._[0] && o._[0] !== "-" ? c.vfs.read(o._[0], c.fo) : await c.stdin.readAll(), pre = o._[1] ?? "x", w = +(o.a ?? 2), P = [];
  if (o.b || o.n) { const n = o.b ? count(c, o.b, "number of bytes") : Math.ceil(t.length / +o.n); if (!n) c.fail("invalid number of bytes: ‘0’"); for (let i = 0; i < t.length; i += n) P.push(t.slice(i, i + n)); } else { const n = count(c, o.l ?? 1000, "number of lines"), L = t.match(/[^\n]*\n|[^\n]+$/g) ?? []; if (!n) c.fail("invalid number of lines: ‘0’"); for (let i = 0; i < L.length; i += n) P.push(L.slice(i, i + n).join("")); }
  const name = i => { let s = ""; for (let k = 0; k < w; k++) { s = (o.d ? String(i % 10) : String.fromCharCode(97 + i % 26)) + s; i = Math.floor(i / (o.d ? 10 : 26)); } if (i) c.fail("output file suffixes exhausted"); return pre + s + (o.tail ?? ""); };
  P.forEach((p, i) => { if (o.v) c.line(`creating file '${name(i)}'`); c.vfs.write(name(i), p, c.fo); });
}
/** Lines of two sorted files that share a field. */
async function join(c) {
  const o = c.opt("t:1:2:a:v:i", { "ignore-case": "i" }); if (o._.length !== 2) c.usage(o._.length ? `missing operand after ‘${o._[0]}’` : "missing operand");
  const F = []; for (const p of o._) F.push(lines(p === "-" ? await c.stdin.readAll() : c.vfs.read(p, c.fo)).map(l => o.t ? l.split(o.t) : l.trim().split(/\s+/)));
  const k = [+(o[1] ?? 1) - 1, +(o[2] ?? 1) - 1], key = (r, i) => o.i ? (r[k[i]] ?? "").toLowerCase() : r[k[i]] ?? "", say = (...R) => c.line(R.flat().join(o.t ?? " ")), rest = (r, i) => r.filter((_, j) => j !== k[i]), met = new Set(), lone = i => [o.a, o.v].includes(String(i + 1));
  for (const x of F[0]) { const hits = F[1].filter(y => key(y, 1) === key(x, 0)); hits.forEach(y => { met.add(y); if (!o.v) say(x[k[0]], rest(x, 0), rest(y, 1)); }); if (!hits.length && lone(0)) say(x[k[0]] ?? "", rest(x, 0)); }
  if (lone(1)) for (const y of F[1]) if (!met.has(y)) say(y[k[1]] ?? "", rest(y, 1));
}

/* ---------- bytes ---------- */
const hex = (n, w = 2) => n.toString(16).padStart(w, "0"), seen = b => b >= 32 && b < 127 ? String.fromCharCode(b) : ".", pairs = (r, f) => { const out = []; for (let i = 0; i < r.length; i += 2) out.push(f(r[i] | (r[i + 1] ?? 0) << 8)); return out; };
/** The bytes of all inputs in rows of sixteen: [address, bytes]. Rows that repeat are squeezed into one star, as the real tools do. */
async function rows(c, files, { n = Infinity, skip = 0, star = true }) {
  let t = ""; const code = await c.eachInput(files, x => { t += x; }), B = new TextEncoder().encode(t).slice(skip, skip + n), out = []; let was = null;
  for (let i = 0; i < B.length; i += 16) { const r = [...B.slice(i, i + 16)], s = r.join(); if (star && s === was && i + 16 < B.length) { if (out.at(-1) !== null) out.push(null); continue; } was = s; out.push([skip + i, r]); } return { out, end: skip + B.length, code };
}
async function hexdump(c) {
  const o = c.opt("Cn:s:vx", { canonical: "C", length: "n:", skip: "s:", "no-squeezing": "v" }), { out, end, code } = await rows(c, o._, { n: o.n === undefined ? undefined : count(c, o.n, "length"), skip: count(c, o.s ?? 0, "offset"), star: !o.v });
  for (const r of out) { if (!r) { c.line("*"); continue; } const [at, B] = r; if (o.C) { const h = B.map(b => hex(b)); c.line(`${hex(at, 8)}  ${h.slice(0, 8).join(" ").padEnd(23)}  ${h.slice(8).join(" ").padEnd(23)}  |${B.map(seen).join("")}|`); } else c.line(`${hex(at, 7)} ${pairs(B, x => hex(x, 4)).join(o.x ? "    " : " ").padStart(0)}`); }
  if (out.length) c.line(hex(end, o.C ? 8 : 7)); return code;
}
async function xxd(c) {
  const o = c.opt("l:s:pub"), { out, code } = await rows(c, o._.slice(0, 1), { n: o.l === undefined ? undefined : count(c, o.l, "length"), skip: count(c, o.s ?? 0, "offset"), star: false });
  for (const [at, B] of out) { const h = B.map(b => o.b ? b.toString(2).padStart(8, "0") : o.u ? hex(b).toUpperCase() : hex(b)); if (o.p) { c.line(h.join("")); continue; } if (o.b) { for (let i = 0; i < B.length; i += 6) c.line(`${hex(at + i, 8)}: ${h.slice(i, i + 6).join(" ").padEnd(53)}  ${B.slice(i, i + 6).map(seen).join("")}`); continue; } const g = []; for (let i = 0; i < h.length; i += 2) g.push(h.slice(i, i + 2).join("")); c.line(`${hex(at, 8)}: ${g.join(" ").padEnd(39)}  ${B.map(seen).join("")}`); } return code;
}
async function od(c) {
  const o = c.opt("cxbA:t:N:j:vdo", { "address-radix": "A:", format: "t:", "read-bytes": "N:", "skip-bytes": "j:" }), f = o.t ?? (o.c ? "c" : o.b ? "o1" : o.x ? "x2" : o.d ? "u2" : "o2"), m = /^([acdoux])([124C])?(z)?$/.exec(f) ?? c.fail(`invalid type string ‘${f}’`), size = m[1] === "c" || m[1] === "a" ? 1 : +(m[2] ?? 4) || 1; if (size === 4) c.fail(`only 1 and 2 byte numbers here, as in -t ${m[1]}1`);
  const { out, end, code } = await rows(c, o._, { n: o.N === undefined ? undefined : count(c, o.N, "length"), skip: count(c, o.j ?? 0, "offset"), star: !o.v }), R = { o: 8, x: 16, d: 10 }, A = o.A ?? "o", at = n => A === "n" ? "" : n.toString(R[A] ?? 8).padStart(A === "x" ? 6 : 7, "0");
  const ESC = { 0: "\\0", 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r" }, num = (x, w) => m[1] === "x" ? " " + hex(x, w * 2) : m[1] === "o" ? " " + x.toString(8).padStart(w * 3, "0") : String(x).padStart(w === 1 ? 4 : 6);
  for (const r of out) { if (!r) { c.line("*"); continue; } const [a, B] = r; c.line(at(a) + (size === 2 ? pairs(B, x => num(x, 2)) : B.map(b => m[1] === "c" || m[1] === "a" ? (ESC[b] ?? (b < 32 || b > 126 ? b.toString(8).padStart(3, "0") : String.fromCharCode(b))).padStart(4) : num(b, 1))).join("") + (m[3] ? `  >${B.map(seen).join("")}<` : "")); }
  if (A !== "n") c.line(at(end)); return code;
}

/** grep that also reads .gz files, such as rotated logs. */
async function zgrep(c) {
  const take = new Set([..."ABCefm"]), opts = [], F = []; let pat = false; for (let i = 0; i < c.args.length; i++) { const x = c.args[i]; if (/^-./.test(x)) { opts.push(x); if (!x.startsWith("--")) { const last = x.at(-1); if (/[ef]/.test(x.slice(1))) pat = true; if (take.has(last)) opts.push(c.args[++i]); } } else F.push(x); } if (!pat) { if (!F.length) c.die("Usage: zgrep [OPTION]... [-e] PATTERN [FILE]..."); opts.push("-e", F.shift()); }
  let hit = false, bad = false; for (const f of F.length ? F : ["-"]) { let t; try { if (f === "-") t = await c.stdin.readAll(); else { const n = c.vfs.walk(f, c.fo).node; if (!c.vfs.can(n, c.cred, "r")) throw new FsError("EACCES", f); t = n.bin?.kind === "gz" ? n.bin.c ?? "" : c.vfs.text(n); } } catch (e) { if (!(e instanceof FsError)) throw e; c.raw(`gzip: ${f}: ${e.message}\n`); bad = true; continue; }
    let buf = ""; const r = await c.sh.invoke(["grep", ...opts, "-"], { ...c.fds, in: { readAll: async () => t, readLine: async () => null }, out: { write: s => { buf += s; } } }, { external: true }); if (r === 0) hit = true; const name = F.length > 1 && !opts.includes("-h"); c.out(buf.replace(/\(standard input\)/g, f).replace(/^(?=.)/gm, name && !opts.some(x => /^-\w*[lL]/.test(x)) ? f + ":" : "")); }
  return bad ? 2 : hit ? 0 : 1;
}
const printenv = c => { const o = c.opt("0", { null: "0" }), end = o["0"] ? "\0" : "\n", all = c.sh.env(); let code = 0; if (!o._.length) for (const [k, v] of Object.entries(all)) c.out(`${k}=${v}${end}`); for (const k of o._) if (all[k] === undefined) code = 1; else c.out(all[k] + end); return code; };

/** rename FROM TO FILE...: swap one bit of text in many names. */
function rename(c) {
  const o = c.opt("vnosi", { verbose: "v", "no-act": "n", "no-overwrite": "o", symlink: "s", interactive: "i" }), [from, to, ...F] = o._; if (!F.length) c.usage("not enough arguments"); let done = 0;
  for (const p of F) { const at = p.lastIndexOf("/") + 1, name = p.slice(at); if (!name.includes(from)) continue; const next = p.slice(0, at) + name.replace(from, () => to); c.vfs.walk(p, { ...c.fo, follow: false }); if (o.o && c.vfs.find(next, { ...c.fo, follow: false })) { c.raw(`Skipping existing file: \`${next}'\n`); continue; } if (o.v) c.line(`\`${p}' -> \`${next}'`); if (!o.n) c.vfs.rename(p, next, c.fo); done++; }
  return done ? 0 : 4;
}

export default { rename, fold, expand, fmt, shuf, split, join, od, hexdump, xxd, zgrep, printenv };
