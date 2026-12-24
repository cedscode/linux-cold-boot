/** A working sed: addresses, blocks, s///, d, p, q, a/i/c, y, n/N, hold space, branches and -i. */
import { FsError } from "../vfs.js";
import { lines, reSrc } from "../util.js";

function compile(c, src, ere) {
  const die = (m, i) => c.die(`sed: -e expression #1, char ${i ?? src.length}: ${m}`); let i = 0; const labels = {}, prog = [], stack = [];
  const ws = () => { while (/[\s;]/.test(src[i] ?? "")) i++; };
  const upto = (d, inRe) => { let s = "", cls = false; for (;;) { if (i >= src.length || src[i] === "\n" && inRe) return null; const ch = src[i++]; if (ch === "\\" && i < src.length) { const n = src[i++]; s += n === d && d !== "&" ? (inRe && !/[|(){}+?.*^$[\]]/.test(d) ? d : n === d ? d : "\\" + n) : n === "\n" ? "\n" : "\\" + n; continue; } if (inRe && ch === "[" && !cls) { cls = true; s += ch; if (src[i] === "^") s += src[i++]; if (src[i] === "]") s += src[i++]; continue; } if (ch === "]" && cls) cls = false; if (ch === d && !cls) return s; s += ch; } };
  const re = (s, f = "") => { try { return new RegExp(reSrc(s.replace(/\\n/g, "\n"), ere), f); } catch (e) { return die(/Unterminated group|Unmatched/.test(e.message) ? "Unmatched ( or \\(" : "Invalid preceding regular expression"); } };
  const addr = () => {
    if (/\d/.test(src[i] ?? "")) { let n = ""; while (/\d/.test(src[i] ?? "")) n += src[i++]; if (src[i] === "~") { i++; let s = ""; while (/\d/.test(src[i] ?? "")) s += src[i++]; return { first: +n, step: +s }; } return { n: +n }; }
    if (src[i] === "$") { i++; return { last: true }; } if (src[i] === "/" || src[i] === "\\") { if (src[i] === "\\") i++; const d = src[i++], s = upto(d, true); if (s === null) die("unterminated address regex"); const f = src[i] === "I" ? (i++, "i") : ""; return { re: s === "" ? null : re(s, f) }; } return null;
  };
  const text = () => { while (/[ \t]/.test(src[i] ?? "")) i++; if (src[i] === "\\") { i++; while (/[ \t]/.test(src[i] ?? "")) i++; if (src[i] === "\n") i++; } let s = ""; while (i < src.length) { if (src[i] === "\\" && src[i + 1] === "\n") { s += "\n"; i += 2; continue; } if (src[i] === "\n") break; if (src[i] === "\\" && i + 1 < src.length) { s += src[++i] === "t" ? "\t" : src[i] === "n" ? "\n" : src[i]; i++; continue; } s += src[i++]; } return s; };
  for (ws(); i < src.length; ws()) {
    if (src[i] === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (src[i] === "}") { const b = stack.pop(); if (b === undefined) die("unexpected `}'", i + 1); prog[b].to = prog.length; i++; continue; }
    const k = { a: addr() }; while (src[i] === " ") i++;
    if (k.a && src[i] === ",") { i++; while (src[i] === " ") i++; if (src[i] === "+" || src[i] === "~") { const plus = src[i++] === "+"; let n = ""; while (/\d/.test(src[i] ?? "")) n += src[i++]; k.b = plus ? { plus: +n } : { mult: +n }; } else k.b = addr(); if (!k.b) die("unexpected `,'", i); }
    while (/[ !]/.test(src[i] ?? "")) if (src[i++] === "!") k.not = true;
    const ch = k.c = src[i++]; if (ch === undefined) die("missing command");
    if (ch === "{") { stack.push(prog.length); prog.push(k); continue; }
    if (ch === "s") {
      const d = src[i++], p = upto(d, true), r = p === null ? null : upto(d); if (r === null) die("unterminated `s' command"); let f = "g"; k.nth = 1; k.g = false;
      while (i < src.length && !/[;\n}\s]/.test(src[i])) { const x = src[i++]; if (x === "g") k.g = true; else if (x === "p") k.p = true; else if (x === "i" || x === "I") f += "i"; else if (x === "e" || x === "m" || x === "M") f += "m"; else if (/\d/.test(x)) { let n = x; while (/\d/.test(src[i] ?? "")) n += src[i++]; k.nth = +n; } else if (x === "w") { k.w = text(); break; } else die("unknown option to `s'", i); }
      k.re = p === "" ? null : re(p, f); k.r = r;
    } else if (ch === "y") { const d = src[i++], a = upto(d), b = upto(d); if (b === null) die("unterminated `y' command"); if (a.length !== b.length) die("strings for `y' command are different lengths", i); k.from = a; k.to = b; }
    else if ("aic".includes(ch)) { k.t = text(); if (!k.t && ch !== "c") die("expected \\ after `a', `c' or `i'"); }
    else if (ch === ":" || ch === "b" || ch === "t" || ch === "T") { while (src[i] === " ") i++; let s = ""; while (i < src.length && !/[;\n}]/.test(src[i])) s += src[i++]; k.l = s.trim(); if (ch === ":") labels[k.l] = prog.length; }
    else if (ch === "r" || ch === "w") k.f = text(); else if (ch === "q" || ch === "Q") { let n = ""; while (/[ \d]/.test(src[i] ?? "")) n += src[i++]; k.code = +n || 0; }
    else if (!"pdDPnNhHgGx=l".includes(ch)) die(`unknown command: \`${ch}'`, i);
    prog.push(k); while (/[ \t]/.test(src[i] ?? "")) i++; if (i < src.length && !/[;\n}#]/.test(src[i]) && !"aicrw".includes(ch)) die("extra characters after command", i + 1);
  }
  if (stack.length) die("unmatched `{'", 0); for (const k of prog) if ("btT".includes(k.c) && k.l && labels[k.l] === undefined) c.die(`sed: -e expression #1, char ${src.length}: can't find label for jump to \`${k.l}'`); return { prog, labels };
}
export async function sed(c) {
  const a = c.args.slice(); let quiet = false, inplace = null, ere = false, sep = false, zero = false; const ex = [], files = [];
  while (a.length) {
    const x = a.shift(); if (x === "--") { files.push(...a.splice(0)); break; } if (!/^-./.test(x)) { files.push(x); continue; }
    if (x === "--quiet" || x === "--silent") quiet = true; else if (x === "--regexp-extended") ere = true; else if (/^--in-place(=.*)?$/.test(x)) { inplace = x.slice(11); } else if (/^--expression(=|$)/.test(x)) ex.push(x[12] ? x.slice(13) : a.shift()); else if (/^--file(=|$)/.test(x)) ex.push(c.vfs.read(x[6] ? x.slice(7) : a.shift(), c.fo)); else if (x === "--separate") sep = true; else if (x === "--null-data" || x === "--zero-terminated") zero = true; else if (x === "--unbuffered") ; else if (x === "--version") { c.line("sed (GNU sed) 4.8"); return 0; } else if (x.startsWith("--")) c.usage(`unrecognized option '${x}'`);
    else for (let i = 1; i < x.length; i++) { const k = x[i]; if (k === "n") quiet = true; else if (k === "E" || k === "r") ere = true; else if (k === "s") sep = true; else if (k === "i") { inplace = x.slice(i + 1); break; } else if (k === "e" || k === "f") { const v = x.slice(i + 1) || a.shift(); if (v === undefined) c.usage(`option requires an argument -- '${k}'`); ex.push(k === "e" ? v : c.vfs.read(v, c.fo)); break; } else if (k === "z") zero = true; else if (k !== "u") c.usage(`invalid option -- '${k}'`); }
  }
  if (!ex.length) { if (!files.length) c.die("Usage: sed [OPTION]... {script-only-if-no-other-script} [input-file]..."); ex.push(files.shift()); }
  const EOL = zero ? "\0" : "\n", cut = t => zero ? t ? t.replace(/\0$/, "").split("\0") : [] : lines(t);
  const { prog, labels } = compile(c, ex.join("\n"), ere); let lastRe = null, code = 0;
  const run = (L, tailNl, out, at0 = 0) => {
    let hold = "", quit = null; const live = new Map();
    const lineNo = i => at0 + i + 1, isLast = i => i === L.length - 1;
    for (let i = 0; i < L.length && quit === null; i++) {
      let ps = L[i], append = [], did = false, del = false; const put = s => out(s + (isLast(i) && !tailNl ? "" : EOL));
      const one = (x) => x.n !== undefined ? lineNo(i) === x.n : x.last ? isLast(i) : x.step !== undefined ? (x.step ? lineNo(i) >= x.first && (lineNo(i) - x.first) % x.step === 0 : lineNo(i) === x.first) : (x.re === null ? lastRe : (lastRe = x.re)).test(ps);
      const sel = (k, id) => {
        let r; if (!k.a) r = true; else if (!k.b) r = one(k.a);
        else if (live.has(id)) { r = true; const end = live.get(id); if (end !== null ? lineNo(i) >= end : one(k.b)) live.delete(id); }
        else if ((r = one(k.a))) { const b = k.b; if (b.n !== undefined) { if (b.n > lineNo(i)) live.set(id, b.n); } else if (b.plus !== undefined) { if (b.plus) live.set(id, lineNo(i) + b.plus); } else if (b.mult !== undefined) { const e = Math.ceil(lineNo(i) / b.mult) * b.mult; if (e > lineNo(i)) live.set(id, e); } else if (!(b.last && isLast(i))) live.set(id, null); }
        return r !== !!k.not;
      };
      let pc = 0, spins = 0;
      while (pc < prog.length && spins++ < 20000) {
        const k = prog[pc]; if (!sel(k, pc)) { pc = k.c === "{" ? k.to : pc + 1; continue; } pc++;
        if (k.c === "s") {
          const r = k.re ?? lastRe; if (!r) c.die("sed: -e expression #1, char 0: no previous regular expression"); lastRe = k.re ?? new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g"); let n = 0, hit = false;
          ps = ps.replace(lastRe, (...m) => { n++; const full = m[0]; if (k.g ? n < k.nth : n !== k.nth) return full; hit = true; let mode = null, once = null; const cs = s => { if (once) { s = (once === "u" ? s.slice(0, 1).toUpperCase() : s.slice(0, 1).toLowerCase()) + s.slice(1); if (s) once = null; } else if (mode) s = mode === "U" ? s.toUpperCase() : s.toLowerCase(); return s; }; let o = ""; for (let q = 0; q < k.r.length; q++) { const ch = k.r[q]; if (ch === "&") o += cs(full); else if (ch === "\\") { const x = k.r[++q]; if (/\d/.test(x)) o += cs(x === "0" ? full : typeof m[+x] === "string" ? m[+x] : ""); else if (x === "n") o += "\n"; else if (x === "t") o += "\t"; else if ("UL".includes(x)) mode = x; else if (x === "E") mode = null; else if ("ul".includes(x)) once = x; else o += x; } else o += cs(ch); } return o; });
          if (hit) { did = true; if (k.p) put(ps); if (k.w) c.vfs.write(k.w, ps + "\n", { ...c.fo, append: true }); }
        } else if (k.c === "p") out(ps + EOL); else if (k.c === "d") { del = true; break; } else if (k.c === "D") { const j = ps.indexOf("\n"); if (j < 0) { del = true; break; } L[i] = ps.slice(j + 1); i--; del = "D"; break; } else if (k.c === "P") out(ps.split("\n")[0] + "\n");
        else if (k.c === "q" || k.c === "Q") { quit = k.code; if (k.c === "Q") del = true; break; } else if (k.c === "a") append.push(k.t); else if (k.c === "i") out(k.t + "\n"); else if (k.c === "c") { if (!k.b || k.not || !live.has(pc - 1)) out(k.t + "\n"); del = true; break; }
        else if (k.c === "y") ps = [...ps].map(x => { const j = k.from.indexOf(x); return j < 0 ? x : k.to[j]; }).join(""); else if (k.c === "=") out(lineNo(i) + "\n"); else if (k.c === "l") out(ps.replace(/\t/g, "\\t") + "$\n");
        else if (k.c === "n") { if (isLast(i)) { if (!quiet) put(ps); del = true; quit = 0; break; } if (!quiet) out(ps + "\n"); ps = L[++i]; } else if (k.c === "N") { if (isLast(i)) { quit = 0; break; } ps += "\n" + L[++i]; }
        else if (k.c === "h") hold = ps; else if (k.c === "H") hold += "\n" + ps; else if (k.c === "g") ps = hold; else if (k.c === "G") ps += "\n" + hold; else if (k.c === "x") [ps, hold] = [hold, ps];
        else if (k.c === "b" || (k.c === "t" && did) || (k.c === "T" && !did)) { if (k.c === "t") did = false; pc = k.l ? labels[k.l] : prog.length; } else if (k.c === "r") { const f = c.vfs.find(k.f, c.fo); if (f) append.push(c.vfs.text(f.node).replace(/\n$/, "")); } else if (k.c === "w") c.vfs.write(k.f, ps + "\n", { ...c.fo, append: true });
      }
      if (!del && !quiet) put(ps); for (const t of append) out(t + "\n");
    }
    if (quit) code = quit;
  };
  if (inplace !== null) {
    if (!files.length) c.die("sed: no input files");
    for (const f of files) {
      let t; try { t = c.vfs.read(f, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.raw(e.code === "EISDIR" ? `sed: couldn't edit ${f}: not a regular file\n` : `sed: can't read ${f}: ${e.message}\n`); code = e.code === "EISDIR" ? 4 : 2; continue; }
      const w = c.vfs.walk(f, c.fo); if (!c.vfs.can(w.dir, c.cred, "w") || w.node.attr) c.die(w.node.attr ? `sed: cannot rename ${f}: Operation not permitted` : `sed: couldn't open temporary file ${f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "."}/sed${"kP3xQ1"}: Permission denied`, 4);
      if (inplace) c.vfs.copyFile(w.node, f + inplace, { ...c.fo, keep: true }); let o = ""; run(cut(t), t.endsWith(EOL), s => { o += s; });
      c.vfs.space(w.mnt, o.length - t.length, f); w.node.c = o; delete w.node.sz; w.node.mt = c.sys.now;
    }
    return code;
  }
  let L = [], nl = true; const got = await c.eachInput(files, (t, f) => { if (sep) run(cut(t), t.endsWith(EOL), s => c.out(s)); else { L.push(...cut(t)); nl = t.endsWith(EOL) || !t; } void f; }).catch(e => { throw e; });
  if (!sep) run(L, nl, s => c.out(s)); return got ? 2 : code;
}
