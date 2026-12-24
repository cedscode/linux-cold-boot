/** Reading and reshaping text. */
import { FsError, bytes } from "../vfs.js";
import { esc, globRe, lines, parseSize, reSrc, sgr, table, unseal } from "../util.js";
import { format, unescape } from "../fmt.js";

/** head -5 file  ->  head -n 5 file */
const oldNum = (c, keep = "") => { c.args = c.args.flatMap((a, i, A) => /^[-+]\d+$/.test(a) && !/^(-n|-c|--lines|--bytes)$/.test(A[i - 1] ?? "") && !(a[0] === "+" && keep !== "+") ? ["-n", a[0] === "+" ? a : a.slice(1)] : [a]); };
async function head(c) {
  oldNum(c); const o = c.opt("n:c:qv", { lines: "n:", bytes: "c:", quiet: "q", verbose: "v" }); let first = true;
  const n = parseSize(String(o.n ?? "10").replace(/^-/, "")); if (n === null) c.fail(`invalid number of lines: ‘${o.n}’`);
  return c.eachInput(o._, (t, f) => {
    if ((o._.length > 1 && !o.q) || o.v) { c.out(`${first ? "" : "\n"}==> ${f === "-" ? "standard input" : f} <==\n`); first = false; }
    if (o.c) return c.out(String(o.c).startsWith("-") ? t.slice(0, -parseSize(o.c.slice(1))) : t.slice(0, parseSize(o.c)));
    const L = lines(t), k = String(o.n ?? "").startsWith("-") ? L.slice(0, Math.max(0, L.length - n)) : L.slice(0, n); if (k.length) c.out(k.join("\n") + "\n");
  });
}
async function tail(c) {
  oldNum(c, "+"); const o = c.opt("n:c:qvfFs:", { lines: "n:", bytes: "c:", quiet: "q", follow: "f", retry: "$" }), spec = String(o.n ?? "10"), n = parseSize(spec.replace(/^[-+]/, "")); let first = true;
  if (n === null) c.fail(`invalid number of lines: ‘${o.n}’`);
  const code = await c.eachInput(o._, (t, f) => {
    if ((o._.length > 1 && !o.q) || o.v) { c.out(`${first ? "" : "\n"}==> ${f === "-" ? "standard input" : f} <==\n`); first = false; }
    if (o.c) return c.out(String(o.c)[0] === "+" ? t.slice(parseSize(o.c.slice(1)) - 1) : t.slice(-parseSize(String(o.c).replace("-", ""))));
    const L = lines(t), k = spec[0] === "+" ? L.slice(Math.max(0, n - 1)) : n ? L.slice(-n) : []; if (k.length) c.out(k.join("\n") + "\n");
  });
  if (!(o.f || o.F) || !o._.length) return code; const opens = f => { try { c.vfs.read(f, c.fo); return true; } catch { return false; } };
  if (!o.F && !o.$) { o._ = o._.filter(opens); if (!o._.length) { c.err("no files remaining"); return 1; } }   // only -F waits for a file to appear
  const seen = o._.map(f => c.vfs.cat(c.vfs.find(f, c.fo)?.path ?? "").length);
  await c.sh.wait(Infinity, { poll: () => o._.forEach((f, i) => { const t = c.vfs.cat(c.vfs.find(f, c.fo)?.path ?? ""); if (t.length < seen[i]) seen[i] = 0; if (t.length > seen[i]) { c.out(t.slice(seen[i])); seen[i] = t.length; } }) });
  return code;
}
async function less(c) {
  const files = c.args.filter(a => !/^[-+]./.test(a)); if (!files.length && c.stdin.tty) c.die(c.name === "more" ? "more: bad usage\nTry 'more --help' for more information." : 'Missing filename ("less --help" for help)');
  let code = 0; for (const f of files.length ? files : ["-"]) {
    let t; try { t = f === "-" ? await c.stdin.readAll() : c.vfs.read(f, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; if (c.vfs.isDir(f, c.fo)) c.raw(`${f} is a directory\n`); else c.raw(`${f}: ${e.message}\n`); code = 1; continue; }
    if (c.tty) await c.con.page(t, f === "-" ? "" : f); else c.out(t);
  }
  return code;
}
async function wc(c) {
  const o = c.opt("lwcmL", { lines: "l", words: "w", bytes: "c", chars: "m", "max-line-length": "L" }), ks = ["l", "w", "m", "c", "L"].filter(k => o[k]), want = ks.length ? ks : ["l", "w", "c"], rows = []; let size = 0, loose = !o._.length;
  const code = await c.eachInput(o._, (t, f) => { const n = unseal(t)?.sz ?? bytes(t); if (f === "-") loose = true; size += n; rows.push([{ l: (t.match(/\n/g) ?? []).length, w: (t.match(/\S+/g) ?? []).length, c: n, m: [...t].length, L: Math.max(0, ...lines(t).map(x => x.length)) }, f]); });
  if (o._.length > 1) rows.push([Object.fromEntries(["l", "w", "c", "m", "L"].map(k => [k, k === "L" ? Math.max(0, ...rows.map(r => r[0][k])) : rows.reduce((a, r) => a + r[0][k], 0)])), "total"]);
  const w = want.length === 1 && rows.length === 1 ? 1 : loose ? 7 : String(size).length;
  for (const [n, f] of rows) c.line(want.map(k => String(n[k]).padStart(w)).join(" ") + (o._.length ? " " + f : ""));
  return code;
}

/* ---------- grep ---------- */
async function grep(c) {
  if (c.name === "egrep") c.args.unshift("-E"); if (c.name === "fgrep") c.args.unshift("-F");
  c.args = c.args.map(a => /^-\d+$/.test(a) ? "-C" + a.slice(1) : a);
  const o = c.opt("ivrRnclLowxEFGPqshHaA:B:C:e:f:m:zIUZyd:Tu", { null: "Z", "line-buffered": "$", "basic-regexp": "G", text: "a", "null-data": "z", file: "f:", directories: "d:", "initial-tab": "T", "dereference-recursive": "R", "ignore-case": "i", "invert-match": "v", recursive: "r", "line-number": "n", count: "c", "files-with-matches": "l", "files-without-match": "L", "only-matching": "o", "word-regexp": "w", "line-regexp": "x", "extended-regexp": "E", "fixed-strings": "F", quiet: "q", silent: "q", "no-messages": "s", "no-filename": "h", "with-filename": "H", "after-context": "A:", "before-context": "B:", context: "C:", regexp: "e:", "max-count": "m:", color: "$", colour: "$", include: "I2:", exclude: "X2:", "exclude-dir": "D2:", "perl-regexp": "P" }, { code: 2 });
  if (o.y) o.i = true; const end = o.Z ? "\0" : "\n"; const pats = o.$e ? o.$e.slice() : o.f ? lines(c.vfs.read(o.f, c.fo)) : []; if (!o.$e && !o.f) { if (!o._.length) c.die("Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.", 2); pats.push(o._.shift()); }
  let re; const src = pats.flatMap(p => p.split("\n")).map(p => o.F ? esc(p) : o.P ? p : (() => { try { return reSrc(p, !!o.E); } catch (e) { return c.fail(e.message, 2); } })()).map(p => o.w ? `(?<![\\w])(?:${p})(?![\\w])` : p).map(p => o.x ? `^(?:${p})$` : `(?:${p})`).join("|");
  try { re = new RegExp(src, "g" + (o.i ? "i" : "")); } catch { c.fail("Unmatched ( or \\(", 2); }
  const deep = o.r || o.R, targets = []; let bad = false, hit = false;
  if (deep) for (const p of o._.length ? o._ : ["."]) {
    const w = c.vfs.find(p, c.fo); if (!w) { if (!o.s) c.err(`${p}: No such file or directory`); bad = true; continue; }
    for (const { node, path } of c.vfs.tree(w.node, w.path, 0, { cred: c.cred, denied: d => { if (!o.s) c.err(`${show(d)}: Permission denied`); bad = true; } })) { if (node.t === "f" && !node.dyn && (!o.$I2 || o.$I2.some(g => globRe(g).test(path.split("/").pop()))) && !o.$X2?.some(g => globRe(g).test(path.split("/").pop())) && !o.$D2?.some(d => path.split("/").includes(d))) targets.push([show(path), node]); }
    function show(d) { const rel = d.slice(w.path === "/" ? 0 : w.path.length); return o._.length ? (p === "/" ? "" : p.replace(/(.)\/$/, "$1")) + (rel.startsWith("/") || !rel ? rel : "/" + rel) : rel.replace(/^\//, ""); }
  } else for (const p of o._.length ? o._ : ["-"]) targets.push([p, null]);
  const many = !o.h && (o.H || deep || targets.length > 1), col = (code, s) => c.tty ? sgr(code, s) : s, A = +(o.A ?? o.C ?? 0), B = +(o.B ?? o.C ?? 0);
  for (const [name, node] of targets) {
    let t; const label = name === "-" ? "(standard input)" : name;
    try { if (name === "-") t = await c.stdin.readAll(); else { const n = node ?? c.vfs.walk(name, c.fo).node; if (n.t === "d") { if (!o.s && o.d !== "skip") c.err(`${name}: Is a directory`); continue; } if (!c.vfs.can(n, c.cred, "r")) throw new FsError("EACCES", name); t = c.vfs.text(n); if (n.x || n.bin || /\0/.test(t)) { re.lastIndex = 0; if (re.test((n.x ?? "") + t)) { hit = true; if (!o.q) c.line(o.l ? label : o.c ? `${many ? label + ":" : ""}1` : `grep: ${label}: binary file matches`); } continue; } } }
    catch (e) { if (!(e instanceof FsError)) throw e; if (!o.s) c.err(`${name}: ${e.message}`); bad = true; continue; }
    const L = o.z ? t.split("\0").filter((x, i, A) => x || i < A.length - 1) : lines(t), picks = []; let cnt = 0;
    for (let i = 0; i < L.length && (o.m === undefined || cnt < +o.m); i++) { re.lastIndex = 0; if (re.test(L[i]) !== !!o.v) { cnt++; picks.push(i); } }
    if (cnt) hit = true; if (o.q) { if (hit) return 0; continue; }
    if (o.l) { if (cnt) c.out(col("35", label) + end); continue; } if (o.L) { if (!cnt) c.out(col("35", label) + end); continue; }
    const pre = sep => many ? col("35", label) + col("36", sep) : ""; if (o.c) { c.line(pre(":") + cnt); continue; }
    if (o.o) { re.lastIndex = 0; for (const i of picks) for (const m of L[i].matchAll(re)) if (m[0]) c.line(pre(":") + (o.n ? col("32", i + 1) + col("36", ":") : "") + col("01;31", m[0])); continue; }
    const set = new Set(picks); let last = -1;
    for (let i = 0; i < L.length; i++) {
      const near = set.has(i) || picks.some(p => (i > p && i <= p + A) || (i < p && i >= p - B)); if (!near) continue;
      if ((A || B) && last >= 0 && i > last + 1) c.line(col("36", "--")); last = i; const sep = set.has(i) ? ":" : "-";
      c.line(pre(sep) + (o.n ? col("32", i + 1) + col("36", sep) : "") + (set.has(i) && !o.v && c.tty ? L[i].replace(re, m => m ? sgr("01;31", m) : "") : L[i]));
    }
  }
  return bad ? 2 : hit ? 0 : 1;
}

/* ---------- sort uniq cut tr ---------- */
const rank = ch => /[a-z]/i.test(ch) ? 2 : /\d/.test(ch) ? 1 : 0;
export function collate(a, b) {
  const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) { const x = a[i].toLowerCase(), y = b[i].toLowerCase(); if (x !== y) return rank(x) - rank(y) || (x < y ? -1 : 1); }
  if (a.length !== b.length) return a.length - b.length; for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] === a[i].toLowerCase() ? -1 : 1; return 0;
}
const MON = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" "), num = s => { const m = /^\s*(-?\d*\.?\d+)/.exec(s.replace(/,/g, "")); return m ? +m[1] : 0; };
const hum = s => { const m = /^\s*(-?\d*\.?\d+)\s*([KMGTP]?)/i.exec(s); return m ? +m[1] * 1024 ** " KMGTP".indexOf((m[2] || " ").toUpperCase()) : 0; };
const vers = (a, b) => { const x = a.match(/\d+|\D+/g) ?? [], y = b.match(/\d+|\D+/g) ?? []; for (let i = 0; i < Math.max(x.length, y.length); i++) { if (x[i] === undefined) return -1; if (y[i] === undefined) return 1; if (x[i] !== y[i]) { const d = /^\d/.test(x[i]) && /^\d/.test(y[i]) ? +x[i] - +y[i] : x[i] < y[i] ? -1 : 1; if (d) return d; } } return 0; };
async function sort(c) {
  const o = c.opt("nrhuk:t:fVo:cbMRszdgmiS:T:C", { merge: "m", "ignore-nonprinting": "i", "buffer-size": "S:", "temporary-directory": "T:", parallel: "$:", "ignore-leading-blanks": "b", "dictionary-order": "d", "general-numeric-sort": "g", "zero-terminated": "z", sort: "by:", "numeric-sort": "n", reverse: "r", "human-numeric-sort": "h", unique: "u", key: "k:", "field-separator": "t:", "ignore-case": "f", "version-sort": "V", output: "o:", check: "c", stable: "s", "random-sort": "R", "month-sort": "M" }, { code: 2 });
  if (o.by) { const k = { numeric: "n", "human-numeric": "h", version: "V", month: "M", random: "R", "general-numeric": "g" }[o.by]; if (!k) c.fail(`invalid argument ‘${o.by}’ for ‘--sort’`, 2); o[k] = true; } if (o.C) o.c = true; const nul = o.z ? "\0" : "\n";
  let L = []; const code = await c.eachInput(o._, t => { L.push(...(o.z ? t.split("\0").filter((x, i, A) => x || i < A.length - 1) : lines(t))); }), t = o.t === "\\t" ? "\t" : o.t; if (t !== undefined && t.length !== 1) c.fail(t ? `multi-character tab ‘${t}’` : "empty tab", 2);
  const keys = (o.$k ?? []).map(k => { const m = /^(\d+)(?:\.(\d+))?([bdfgihMnRrV]*)(?:,(\d+)(?:\.(\d+))?([bdfgihMnRrV]*))?$/.exec(k); if (!m) c.fail(`-: invalid field specification ‘${k}’`, 2); if (m[1] === "0") c.fail("-: invalid number at field start: field number is zero", 2); return { sf: +m[1], sc: +(m[2] ?? 1), ef: m[4] ? +m[4] : 0, ec: +(m[5] ?? 0), f: m[3] + (m[6] ?? "") }; });
  const cut = (s, k) => {
    const at = []; if (t) { let p = 0; for (const x of s.split(t)) { at.push([p, p + x.length]); p += x.length + 1; } } else for (const m of s.matchAll(/\s*\S+/g)) at.push([m.index, m.index + m[0].length]);
    const a = at[k.sf - 1]; if (!a) return ""; const skip = k.f.includes("b") || o.b ? /^\s*/.exec(s.slice(a[0]))[0].length : 0, e = k.ef ? at[k.ef - 1]?.[k.ec ? 0 : 1] ?? s.length : s.length; return s.slice(a[0] + skip + k.sc - 1, k.ec ? e + k.ec : e);
  };
  const cmp = (a, b, f) => f.includes("n") || f.includes("g") ? num(a) - num(b) : f.includes("h") ? hum(a) - hum(b) : f.includes("V") ? vers(a, b) : f.includes("M") ? MON.indexOf(a.trim().slice(0, 3).toUpperCase()) - MON.indexOf(b.trim().slice(0, 3).toUpperCase()) : f.includes("f") ? collate(a.toLowerCase(), b.toLowerCase()) : collate(a, b);
  const glob = ["n", "h", "V", "M", "f", "g"].filter(k => o[k]).join("");
  const by = (a, b) => { for (const k of keys) { const own = k.f.replace(/b/g, ""), r = cmp(cut(a, k), cut(b, k), own.replace("r", "") || glob); if (r) return (own ? own.includes("r") : o.r) ? -r : r; } if (!keys.length) { const r = cmp(a, b, glob); if (r) return o.r ? -r : r; } return 0; };
  if (o.c) { for (let i = 1; i < L.length; i++) if (by(L[i - 1], L[i]) > 0) { if (!o.C) c.raw(`sort: ${o._[0] ?? "-"}:${i + 1}: disorder: ${L[i]}\n`); return 1; } return 0; }
  if (o.R) L = L.map(x => [c.sys.rand(1e9), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  else { L = L.map((x, i) => [x, i]).sort((a, b) => by(a[0], b[0]) || (o.s || o.u ? a[1] - b[1] : (o.r ? -1 : 1) * collate(a[0], b[0]))).map(x => x[0]); if (o.u) L = L.filter((x, i) => !i || by(L[i - 1], x) !== 0); }
  const out = L.map(x => x + nul).join(""); if (o.o) c.vfs.write(o.o, out, c.fo); else c.out(out); return code;
}
async function uniq(c) {
  const o = c.opt("cduif:s:w:D", { count: "c", repeated: "d", unique: "u", "ignore-case": "i", "all-repeated": "D", "skip-fields": "f:", "skip-chars": "s:", "check-chars": "w:" }), L = lines(o._[0] && o._[0] !== "-" ? c.vfs.read(o._[0], c.fo) : await c.stdin.readAll()), g = []; const k = s => { if (o.f) s = s.replace(new RegExp(`^(\\s*\\S+){0,${o.f}}`), ""); if (o.s) s = s.slice(+o.s); if (o.w) s = s.slice(0, +o.w); return o.i ? s.toLowerCase() : s; };
  for (const l of L) { const p = g[g.length - 1]; if (p && k(p[0]) === k(l)) { p[1]++; p[2].push(l); } else g.push([l, 1, [l]]); }
  const out = o.D ? g.filter(x => x[1] > 1).flatMap(x => x[2]).map(l => l + "\n").join("") : g.filter(x => o.d ? x[1] > 1 : o.u ? x[1] === 1 : true).map(x => (o.c ? String(x[1]).padStart(7) + " " : "") + x[0] + "\n").join(""); if (o._[1]) c.vfs.write(o._[1], out, c.fo); else c.out(out);
}
function listOf(c, s) { return s.split(",").map(p => { const m = /^(\d*)(-?)(\d*)$/.exec(p); if (!m || (!m[1] && !m[3])) c.usage(`invalid field range`); if (m[1] === "0" || m[3] === "0") c.usage("fields and positions are numbered from 1"); return [+(m[1] || 1), m[2] ? +(m[3] || Infinity) : +m[1]]; }); }
async function cut(c) {
  const o = c.opt("d:f:c:b:s", { delimiter: "d:", fields: "f:", characters: "c:", "only-delimited": "s", complement: "V", "output-delimiter": "O:" }), spec = o.f ?? o.c ?? o.b; if (!spec) c.usage("you must specify a list of bytes, characters, or fields"); if (o.d !== undefined && o.d.length !== 1) c.usage("the delimiter must be a single character"); if (o.d !== undefined && !o.f) c.usage("an input delimiter may be specified only when operating on fields");
  const R = listOf(c, spec), ok = i => R.some(([a, b]) => i >= a && i <= b) !== !!o.V, d = o.d ?? "\t";
  return c.eachInput(o._, t => { for (const l of lines(t)) { if (o.f) { if (!l.includes(d)) { if (!o.s) c.line(l); continue; } c.line(l.split(d).filter((_, i) => ok(i + 1)).join(o.O ?? d)); } else c.line([...l].filter((_, i) => ok(i + 1)).join("")); } });
}
function trSet(s) { s = unescape(s).replace(/\[:(\w+):\]/g, (_, k) => ({ upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lower: "abcdefghijklmnopqrstuvwxyz", digit: "0123456789", alpha: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", alnum: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", space: " \t\n\r\f\v", blank: " \t", punct: "!\"#$%&'()*+,./:;<=>?@[\\]^_`{|}~-" })[k] ?? ""); let r = ""; for (let i = 0; i < s.length; i++) if (s[i + 1] === "-" && s[i + 2]) { for (let x = s.charCodeAt(i); x <= s.charCodeAt(i + 2); x++) r += String.fromCharCode(x); i += 2; } else r += s[i]; return r; }
async function tr(c) {
  const o = c.opt("dscCt", { delete: "d", "squeeze-repeats": "s", complement: "c" }); if (!o._.length) c.usage("missing operand"); if (o._.length < 2 && !o.d && !o.s) c.usage(`missing operand after ‘${o._[0]}’\nTwo strings must be given when translating.`); if (o._.length > 2) c.usage(`extra operand ‘${o._[2]}’`);
  const a = trSet(o._[0]), b = trSet(o._[1] ?? ""), t = await c.stdin.readAll(), inv = o.c || o.C, hit = ch => a.includes(ch) !== !!inv; let out = "", prev = null; const sq = o.s ? (b ? ch => b.includes(ch) : hit) : null;
  for (const ch of t) { if (o.d && hit(ch)) continue; const x = !o.d && b && hit(ch) ? (inv ? b[b.length - 1] : b[Math.min(a.indexOf(ch), b.length - 1)]) : ch; if (sq && x === prev && sq(x)) continue; out += x; prev = x; }
  c.out(out);
}

/* ---------- xargs and small tools ---------- */
async function xargs(c) {
  const o = c.opt("n:I:0rtP:d:L:i", { "max-args": "n:", replace: "I:", null: "0", "no-run-if-empty": "r", verbose: "t", delimiter: "d:", "max-procs": "P:" }, { stop: true }), t = await c.stdin.readAll(), cmd = o._.length ? o._ : ["echo"]; if (o.i) o.I = "{}";
  const items = o["0"] ? t.split("\0").filter(Boolean) : o.d ? t.replace(/\n$/, "").split(unescape(o.d)) : o.I !== undefined || o.L ? lines(t).map(x => x.trim()).filter(Boolean) : (t.match(/"[^"]*"|'[^']*'|(?:\\.|[^\s\\])+/g) ?? []).map(x => x.replace(/^(["'])(.*)\1$/, "$2").replace(/\\(.)/g, "$1"));
  if (!items.length && (o.r || o.I !== undefined)) return 0; let code = 0; const run = async a => { if (o.t) c.raw(a.join(" ") + "\n"); const r = await c.sh.invoke(a, { ...c.fds, in: { readAll: async () => "", readLine: async () => null } }, { external: true }); if (r === 127) code = 127; else if (r && code !== 127) code = 123; };
  if (o.I !== undefined) for (const x of items) await run(cmd.map(a => a.replaceAll(o.I, x))); else { const n = o.n ? +o.n : o.L ? +o.L : Infinity; if (n === Infinity) await run([...cmd, ...items]); else for (let i = 0; i < items.length; i += n) await run([...cmd, ...items.slice(i, i + n)]); }
  return code;
}
function seq(c) {
  let s = null, w = false; const a = c.args.slice(); while (a[0]?.[0] === "-" && !/^-[\d.]/.test(a[0])) { const x = a.shift(); if (x === "-s") s = unescape(a.shift() ?? ""); else if (x.startsWith("-s")) s = x.slice(2); else if (x === "-w") w = true; else c.usage(`invalid option -- '${x[1]}'`); }
  if (!a.length) c.usage("missing operand"); const bad = a.find(x => Number.isNaN(+x)); if (bad !== undefined) c.usage(`invalid floating point argument: ‘${bad}’`); const [f, st, l] = a.length === 1 ? [1, 1, +a[0]] : a.length === 2 ? [+a[0], 1, +a[1]] : a.map(Number); if (!st) c.usage("invalid Zero increment value: ‘0’");
  const dp = Math.max(...a.map(x => (x.split(".")[1] ?? "").length)), out = []; for (let i = 0, x = f; st > 0 ? x <= l + 1e-9 : x >= l - 1e-9; x = f + ++i * st) { out.push(x.toFixed(dp)); if (i > 1e5) break; } const W = w ? Math.max(...out.map(x => x.length)) : 0; if (out.length) c.out(out.map(x => x.padStart(W, "0")).join(s ?? "\n") + "\n");
}
async function nl(c) {
  const o = c.opt("b:w:s:n:v:i:", { "body-numbering": "b:", "number-width": "w:", "number-separator": "s:", "number-format": "n:", "starting-line-number": "v:", "line-increment": "i:" }), w = +(o.w ?? 6), by = +(o.i ?? 1); let n = +(o.v ?? 1) - by;
  const show = x => o.n === "ln" ? String(x).padEnd(w) : String(x).padStart(w, o.n === "rz" ? "0" : " "); return c.eachInput(o._, t => lines(t).forEach(l => c.line((o.b === "n" ? false : l || o.b === "a") ? `${show(n += by)}${o.s ?? "\t"}${l}` : " ".repeat(w + 1) + l)));
}
async function paste(c) {
  const o = c.opt("d:s", { delimiters: "d:", serial: "s" }), d = unescape(o.d ?? "\t"), F = [], rest = lines(o._.includes("-") || !o._.length ? await c.stdin.readAll() : ""), dash = o._.filter(x => x === "-").length || 1; let k = 0;
  for (const f of o._.length ? o._ : ["-"]) if (f === "-") { const me = k++; F.push(rest.filter((_, i) => i % dash === me)); } else F.push(lines(c.vfs.read(f, c.fo)));
  if (o.s) { for (const f of F) c.line(f.map((x, i) => x + (i < f.length - 1 ? d[i % d.length] ?? "" : "")).join("")); return; }
  for (let i = 0; i < Math.max(...F.map(f => f.length)); i++) c.line(F.map((f, j) => (f[i] ?? "") + (j < F.length - 1 ? d[j % d.length] ?? "" : "")).join(""));
}
async function column(c) {
  const o = c.opt("ts:o:N:", { table: "t", separator: "s:", "output-separator": "o:", "table-columns": "N:" }); let L = [];
  const code = await c.eachInput(o._, t => { L.push(...lines(t)); }); L = L.filter(l => l.trim());
  if (!o.t) { L.forEach(l => c.line(l)); return code; }
  const rows = L.map(l => o.s ? l.split(new RegExp(`[${esc(o.s)}]`)) : l.trim().split(/\s+/)); if (o.N) rows.unshift(o.N.split(",")); const w = []; rows.forEach(r => r.forEach((x, i) => { w[i] = Math.max(w[i] ?? 0, x.length); }));
  for (const r of rows) c.line(r.map((x, i) => i === r.length - 1 ? x : x.padEnd(w[i])).join(o.o ?? "  ")); return code;
}
export function echo(c) {
  const a = c.args.slice(); let n = false, e = false; while (/^-[neE]+$/.test(a[0] ?? "")) { const x = a.shift(); if (x.includes("n")) n = true; if (x.includes("e")) e = true; if (x.includes("E")) e = false; }
  let s = a.join(" "); if (e) { const k = s.indexOf("\\c"); if (k >= 0) { s = s.slice(0, k); n = true; } s = unescape(s, true); } c.out(s + (n ? "" : "\n"));
}
export function printf(c) {
  const a = c.args.slice(); let to = null, code = 0; if (a[0] === "-v" && c.builtin) { a.shift(); to = a.shift(); } if (a[0] === "--") a.shift(); if (!a.length) c.die(c.builtin ? "printf: usage: printf [-v var] format [arguments]" : "printf: missing operand\nTry 'printf --help' for more information.", 2);
  const s = format(unescape(a[0], true), a.slice(1), { cycle: true, bad: v => { c.err(`${v}: invalid number`); code = 1; } }); if (to) c.sh.set(to, s); else c.out(s); return code;
}
export default {
  head, tail, less, more: less, wc, grep, egrep: grep, fgrep: grep, sort, uniq, cut, tr, xargs, seq, nl, paste, column, echo, printf,
  rev: c => c.eachInput(c.args, t => lines(t).forEach(l => c.line([...l].reverse().join(""))))
};
export { table };
