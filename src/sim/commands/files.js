/** Files and directories. */
import { FsError, basename, bytes, dirname, joinPath } from "../vfs.js";
import { G, K, M, byName, columns, dateLs, esc, globRe, hash, human, lines, parseSize, sgr, table, magic, seal, sealed, unseal } from "../util.js";
import { CmdError } from "../shell/shell.js";
import { modeBits } from "./perms.js";
import { B, canon, syncDev } from "../storage.js";
import { sha256 } from "../sha256.js";
import { isReal, notHere } from "../real.js";
import { strftime } from "./services.js";

const TYPE = { d: "d", f: "-", l: "l", c: "c", b: "b", s: "s", p: "p" };
export function modeStr(n) {
  let s = "";
  for (const [sh, sp, ch] of [[6, 0o4000, "s"], [3, 0o2000, "s"], [0, 0o1000, "t"]]) {
    const b = (n.m >> sh) & 7, x = b & 1;
    s += (b & 4 ? "r" : "-") + (b & 2 ? "w" : "-") + (n.m & sp ? (x ? ch : ch.toUpperCase()) : x ? "x" : "-");
  }
  return (TYPE[n.t] ?? "-") + s;
}
export const context = n => `${n.u >= 1000 || n.se.startsWith("user_") ? "unconfined_u" : "system_u"}:object_r:${n.se}:s0`;
function paint(c, name, n, dangling) {
  if (!c.tty) return name;
  if (n.t === "l") return sgr(dangling ? "40;31;01" : "01;36", name);
  if (n.t === "d") return sgr(n.m & 0o1002 && n.m & 0o1000 ? "30;42" : n.m & 0o002 ? "34;42" : "01;34", name);
  if (n.t === "b" || n.t === "c") return sgr("40;33;01", name);
  if (n.m & 0o4000) return sgr("37;41", name);
  if (n.m & 0o111) return sgr("01;32", name);
  if (/\.(tar|t?gz|zip|bz2|xz|rpm|tgz)$/.test(name)) return sgr("01;31", name);
  return name;
}
const q = s => /^[\w@%+=:,.\/~-]+$/.test(s) ? s : `'${s}'`;

function ls(c) {
  const o = c.opt("aAlhtSrRdinog1FZUCcupQmXvLsG", { all: "a", "almost-all": "A", "human-readable": "h", reverse: "r", recursive: "R", directory: "d", inode: "i", "numeric-uid-gid": "n", classify: "F", context: "Z", color: "$", "full-time": "full", "time-style": "style:", sort: "by:", si: "si", "quote-name": "Q", dereference: "L", size: "s", "no-group": "G", "group-directories-first": "dirs" }, { code: 2 });
  if (o.by) { const k = { time: "t", size: "S", none: "U", name: "", extension: "X", version: "v" }[o.by]; if (k === undefined) c.die(`ls: invalid argument ‘${o.by}’ for ‘--sort’\nTry 'ls --help' for more information.`, 2); if (k) o[k] = true; } if (o.full) { o.l = true; o.style = "full-iso"; } if (o.G) o.o = o.l;
  const long = o.l || o.n || o.o || o.g, v = c.vfs, now = c.sys.now, big = n => o.si ? human(n, 1000) : o.h ? human(n) : n, iso = t => new Date(t).toISOString(); let code = 0, first = true;
  const day = t => !o.style || o.style === "locale" ? dateLs(t, now) : o.style === "full-iso" ? `${iso(t).slice(0, 19).replace("T", " ")}.000000000 +0000` : o.style === "long-iso" ? iso(t).slice(0, 16).replace("T", " ") : o.style === "iso" ? (now - t > 180 * 864e5 ? iso(t).slice(0, 10) + " " : iso(t).slice(5, 16).replace("T", " ")) : o.style[0] === "+" ? strftime(o.style.slice(1), t) : c.die(`ls: invalid argument ‘${o.style}’ for ‘time style’\nValid arguments are:\n  - [posix-]full-iso\n  - [posix-]long-iso\n  - [posix-]iso\n  - [posix-]locale\n  - +FORMAT (e.g., +%H:%M) for a 'date'-style format\nTry 'ls --help' for more information.`, 2), ext = s => /.\.([^.]*)$/.exec(s)?.[1] ?? "";
  const files = [], dirs = [];
  for (const p of o._.length ? o._ : ["."]) {
    try { const w = v.walk(p, { ...c.fo, follow: !(long || o.d) || o.L || p.endsWith("/") }); (w.node.t === "d" && !o.d ? dirs : files).push({ show: p, node: w.node, path: w.path }); }
    catch (e) { if (!(e instanceof FsError)) throw e; c.raw(`ls: cannot access ${q(p) === p ? `'${p}'` : q(p)}: ${e.message}\n`); code = 2; }
  }
  const sort = a => { if (!o.U) a.sort((x, y) => (o.t ? y.node.mt - x.node.mt : o.S ? v.size(y.node) - v.size(x.node) : o.X ? byName(ext(x.show), ext(y.show)) : o.v ? x.show.localeCompare(y.show, "en", { numeric: true }) : 0) || byName(x.show, y.show)); if (o.r) a.reverse(); return o.dirs ? a.sort((x, y) => (y.node.t === "d") - (x.node.t === "d")) : a; };
  const show = (list, dirNode) => {
    sort(list);
    const shift = c.tty && list.some(e => q(e.show) !== e.show), label = e => {
      const dang = e.node.t === "l" && !v.has(e.node.to.startsWith("/") ? e.node.to : dirname(e.path) + "/" + e.node.to);
      const nm = o.Q ? `"${e.show}"` : c.tty ? q(e.show) : e.show;
      return (shift && !o.Q && !o.m && nm[0] !== "'" ? " " : "") + paint(c, nm, e.node, dang) + (o.p ? (e.node.t === "d" ? "/" : "") : o.F ? (e.node.t === "d" ? "/" : e.node.t === "l" ? "@" : e.node.t === "f" && e.node.m & 0o111 ? "*" : "") : "");
    };
    if (!long) {
      const names = list.map(e => (o.i ? e.node.ino + " " : "") + (o.s ? big(v.blocks(e.node) / (o.h || o.si ? 1 : 1024)) + " " : "") + (o.Z ? context(e.node) + " " : "") + label(e));
      if (o.s && dirNode) c.line(`total ${big(list.reduce((a, e) => a + v.blocks(e.node), 0) / (o.h || o.si ? 1 : 1024))}`); if (o.m) return names.length && c.line(names.join(", "));
      return c.out((c.tty || o.C) && !o["1"] && !o.Z ? columns(names, c.io.cols ?? 80) : names.map(n => n + "\n").join(""));
    }
    if (dirNode) c.line(`total ${o.h || o.si ? big(list.reduce((a, e) => a + v.blocks(e.node), 0)) : list.reduce((a, e) => a + v.blocks(e.node) / 1024, 0)}`);
    c.out(table(list.map(e => {
      const n = e.node, dev = n.t === "b" || n.t === "c";
      if (e.blind) { c.raw(`ls: cannot access '${joinPath(e.dir, e.show)}': Permission denied\n`); code = 1; return ["?????????? ".replace(/^\?/, n.t === "d" ? "d" : "-").trim(), "?", "?", "?", "?", "           ?", e.show]; }
      return [...(o.i ? [n.ino] : []), ...(o.s ? [big(v.blocks(n) / (o.h || o.si ? 1 : 1024))] : []), modeStr(n) + (n.acl || n.dacl ? "+" : "."), v.links(n), ...(o.g ? [] : [o.n ? n.u : c.sys.uname(n.u)]), ...(o.o ? [] : [o.n ? n.g : c.sys.gname(n.g)]), ...(o.Z ? [context(n)] : []),
        dev ? (n.maj ?? "1:3").replace(":", ", ") : big(v.size(n)), day(n.mt), label(e) + (n.t === "l" ? ` -> ${n.to}` : "")];
    }), (o.i ? "r" : "") + (o.s ? "r" : "") + "lr" + (o.g ? "" : "l") + (o.o ? "" : "l") + (o.Z ? "l" : "") + "rl"));
  };
  if (files.length) { show(files); first = false; }
  const many = o._.length > 1 || o.R;
  const listDir = d => {
    if (!v.can(d.node, c.cred, "r")) { c.raw(`ls: cannot open directory '${d.show}': Permission denied\n`); code = 2; return; }
    if (many) c.out(`${first ? "" : "\n"}${d.show}:\n`); first = false;
    const blind = !v.can(d.node, c.cred, "x"), kids = [...d.node.c].filter(([k]) => o.a || o.A || k[0] !== ".").map(([k, n]) => { const m = n.t === "d" && v.crossing(n); const path = (d.path === "/" ? "" : d.path) + "/" + k; return { show: k, node: m ? m.root : o.L && n.t === "l" ? v.get(path) ?? n : n, path, blind: blind && long, dir: d.show }; });
    if (o.a) kids.push({ show: ".", node: d.node, path: d.path }, { show: "..", node: v.get(dirname(d.path)) ?? d.node, path: dirname(d.path) });
    show(kids, d.node);
    if (o.R) for (const k of kids) if (k.node.t === "d" && k.show !== "." && k.show !== "..") listDir({ show: (d.show === "/" ? "" : d.show) + "/" + k.show, node: k.node, path: k.path });
  };
  sort(dirs).forEach(listDir);
  return code;
}

async function cat(c) {
  const o = c.opt("nAbETsvetu", { number: "n", "show-all": "A", "number-nonblank": "b", "show-ends": "E", "show-tabs": "T", "squeeze-blank": "s", "show-nonprinting": "v" }); let n = 0; if (o.e) o.E = true; if (o.t) o.T = true;
  if (!o._.length && c.stdin.tty) { for (;;) { const l = await c.stdin.readLine(); if (l === null) return 0; c.line(l); } }
  return c.eachInput(o._, (t, f) => {
    const node = c.tty || f === "-" ? null : c.vfs.get(f, c.fo); if (node?.bin) return c.out(sealed(node, t));
    if (o.s) t = t.replace(/\n{3,}/g, "\n\n"); if (o.n || o.b) t = t.replace(/^(.*)(\n|$)/gm, (m, a, e, at) => (at === t.length && !a ? "" : o.b && !a ? m : `${String(++n).padStart(6)}\t${m}`));
    if (o.A || o.E) t = t.replace(/\n/g, "$\n"); if (o.A || o.T) t = t.replace(/\t/g, "^I");
    c.out(t);
  });
}
const tac = c => c.eachInput(c.args, t => c.out(lines(t).reverse().map(l => l + "\n").join("")));

function mkdir(c) {
  const o = c.opt("pm:vZ", { parents: "p", mode: "m:", verbose: "v" }); let code = 0;
  if (!o._.length) c.usage("missing operand");
  for (const p of o._) try {
    const said = d => o.v && c.line(`mkdir: created directory '${d}'`);
    if (o.p) { c.vfs.mkdirp(p, c.fo).forEach(said); } else { c.vfs.mkdir(p, c.fo); said(p); }
    if (o.m) { const n = c.vfs.get(p, c.fo); n.m = modeBits(o.m, 0o777, true) ?? c.fail(`invalid mode '${o.m}'`); }
  } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot create directory '${p}': ${e.message}`); code = 1; }
  return code;
}
function rmdir(c) {
  const o = c.opt("pv", { parents: "p", verbose: "v" }); let code = 0;
  if (!o._.length) c.usage("missing operand");
  for (let p of o._) for (let up = p; ; up = dirname(up)) { if (o.v) c.line(`rmdir: removing directory, '${up}'`); try { c.vfs.rmdir(up, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`failed to remove '${up}': ${e.message}`); code = 1; break; } if (!o.p || !up.includes("/")) break; }
  return code;
}
function touch(c) {
  const o = c.opt("acmd:r:t:", { date: "d:", reference: "r:", "no-create": "c" }); let code = 0;
  if (!o._.length) c.usage("missing file operand");
  const stamp = o.t === undefined ? null : /^(\d\d)?(\d\d)?(\d\d)(\d\d)(\d\d)(\d\d)(?:\.(\d\d))?$/.exec(o.t); if (o.t !== undefined && !stamp) c.fail(`invalid date format '${o.t}'`);
  const t = stamp ? Date.UTC(stamp[2] === undefined ? stamp[1] === undefined ? new Date(c.sys.now).getUTCFullYear() : 2000 + +stamp[1] : +(stamp[1] + stamp[2]), stamp[3] - 1, +stamp[4], +stamp[5], +stamp[6], +(stamp[7] ?? 0)) : o.d ? parseWhen(o.d, c.sys.now) : o.r ? c.vfs.walk(o.r, c.fo).node.mt : c.sys.now;
  if (t === null) c.fail(`invalid date format '${o.d}'`);
  for (const p of o._) try {
    const w = c.vfs.find(p, c.fo);
    if (!w && o.c) continue;
    if (w && !c.vfs.can(w.node, c.cred, "w")) throw new FsError("EACCES", p);
    (w ? w.node : c.vfs.create(p, "", c.fo)).mt = t;
  } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot touch '${p}': ${e.message}`); code = 1; }
  return code;
}
/** "yesterday", "2 days ago", "+1 week", "2026-06-01 10:00", "now" */
export function parseWhen(s, now) {
  s = s.trim().toLowerCase(); let t = now;
  const day = Math.floor(now / 864e5) * 864e5, U = { sec: 1e3, second: 1e3, min: 6e4, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 30 * 864e5, year: 365 * 864e5 };
  if (/^@\d+$/.test(s)) return +s.slice(1) * 1000;
  const iso = /^(\d{4})-(\d\d?)-(\d\d?)(?:[t ](\d\d?):(\d\d)(?::(\d\d))?)?/.exec(s);
  if (iso) { t = Date.UTC(+iso[1], iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0)); s = s.slice(iso[0].length).trim(); }
  else if (s.startsWith("now")) s = s.slice(3).trim(); else if (s.startsWith("today")) s = s.slice(5).trim(); else if (s.startsWith("yesterday")) { t = now - 864e5; s = s.slice(9).trim(); } else if (s.startsWith("tomorrow")) { t = now + 864e5; s = s.slice(8).trim(); }
  const hm = /^(\d\d?):(\d\d)(?::(\d\d))?$/.exec(s); if (hm) return day + (+hm[1] * 60 + +hm[2]) * 6e4 + +(hm[3] ?? 0) * 1e3;
  while (s) { const m = /^([+-]?)\s*(\d+)\s*([a-z]+?)s?(\s+ago)?(?:\s+|$)/.exec(s); if (!m || !U[m[3]]) return null; t += (m[1] === "-" || m[4] ? -1 : 1) * +m[2] * U[m[3]]; s = s.slice(m[0].length); }
  return t;
}

/* ---------- cp mv rm ln ---------- */
/** With -b, what is there already moves aside and gets a ~ behind its name. */
const aside = (c, o, to) => { if (o.b && c.vfs.find(to, { ...c.fo, follow: false })) c.vfs.rename(to, to + "~", c.fo); };
/** The way from one folder to a path: ../../etc/hosts */
const relative = (from, to) => { const A = from.split("/").filter(Boolean), B = to.split("/").filter(Boolean); let i = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++; return [...A.slice(i).map(() => ".."), ...B.slice(i)].join("/") || "."; };
function cp(c) {
  const o = c.opt("rRapinvfuLPdTt:blsxZ", { recursive: "r", archive: "a", preserve: "p", interactive: "i", "no-clobber": "n", verbose: "v", force: "f", update: "u", context: "$", "target-directory": "t:", "no-target-directory": "T", backup: "b", link: "l", "symbolic-link": "s", parents: "par", "one-file-system": "x", dereference: "L", "no-dereference": "P" });
  return transfer(c, o, async (from, to, w) => {
    const keep = o.a || o.p, deep = o.r || o.R || o.a;
    const go = async (n, src, dst) => {
      if (n.t === "d") {
        if (!deep) { c.err(`-r not specified; omitting directory '${src}'`); return 1; }
        if (!c.vfs.can(n, c.cred, "r")) { c.err(`cannot access '${src}': Permission denied`); return 1; }
        if (joinPath(c.cwd, dst).startsWith(c.vfs.walk(src, c.fo).path + "/")) { c.err(`cannot copy a directory, '${src}', into itself, '${dst}'`); return 1; }
        let d = c.vfs.get(dst, c.fo), made = !d, code = 0;
        if (!d) d = c.vfs.mkdir(dst, { ...c.fo, mode: n.m & 0o777 });
        for (const k of [...n.c.keys()]) code |= await go(n.c.get(k), src + "/" + k, dst + "/" + k);
        if (keep && made) c.vfs.keep(n, d, c.cred); return code;
      }
      const old = c.vfs.find(dst, c.fo); if (old && (o.n || (o.u && old.node.mt >= n.mt))) return 0;
      if (n.t === "l" && !o.L && (o.a || deep)) { const old = c.vfs.find(dst, { ...c.fo, follow: false }); if (old) c.vfs.unlink(dst, c.fo); c.vfs.symlink(n.to, dst, c.fo); return 0; }
      if (n.t !== "f" && n.t !== "l") { c.vfs.write(dst, "", c.fo); return 0; }
      if (!c.vfs.can(n, c.cred, "r")) { c.err(`cannot open '${src}' for reading: Permission denied`); return 1; }
      if (o.i && c.vfs.find(dst, c.fo) && !/^y/i.test(await c.ask(`cp: overwrite '${dst}'? `) ?? "")) return 0;
      if (o.s && src[0] !== "/" && dst.includes("/")) { c.err(`'${dst}': can make relative symbolic links only in current directory`); return 1; }
      try { aside(c, o, dst); if (o.l || o.s) { if (old && !o.b) { if (!o.f) throw new FsError("EEXIST", dst); c.vfs.unlink(dst, c.fo); } if (o.s) c.vfs.symlink(src, dst, c.fo); else c.vfs.link(src, dst, c.fo); } else c.vfs.copyFile(n, dst, { ...c.fo, keep }); }
      catch (e) { if (e instanceof FsError) { c.err(e.code === "EINVAL" ? `'${src}' and '${dst}' are the same file` : e.code === "ENOSPC" ? `error writing '${dst}': ${e.message}` : `cannot create regular file '${dst}': ${e.message}`); return 1; } throw e; }
      if (o.v) c.line(`'${src}' -> '${dst}'`); return 0;
    };
    return go(w.node, from.replace(/(.)\/+$/, "$1"), to);
  }, (o.a || o.P || o.d) && !o.L);
}
function mv(c) {
  const o = c.opt("invfuTt:bZ", { interactive: "i", "no-clobber": "n", verbose: "v", force: "f", update: "u", "target-directory": "t:", "no-target-directory": "T", backup: "b", context: "Z" });
  return transfer(c, o, async (from, to) => {
    const old = c.vfs.find(to, c.fo);
    if (old && (o.n || (o.u && old.node.mt >= c.vfs.walk(from, { ...c.fo, follow: false }).node.mt))) return 0;
    if (old && o.i && !/^y/i.test(await c.ask(`mv: overwrite '${to}'? `) ?? "")) return 0;
    try { aside(c, o, to); c.vfs.rename(from, to, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(e.code === "EINVAL" ? `cannot move '${from}' to a subdirectory of itself, '${to}'` : `cannot move '${from}' to '${to}': ${e.message}`); return 1; }
    if (o.v) c.line(`renamed '${from}' -> '${to}'`); return 0;
  }, true);
}
async function transfer(c, o, each, nofollow) {
  if (!o._.length) c.usage("missing file operand");
  if (o._.length === 1 && o.t === undefined) c.usage(`missing destination file operand after '${o._[0]}'`);
  const dest = o.t ?? o._.pop(), dir = !o.T && c.vfs.isDir(dest, c.fo); let code = 0; if (o.par && !dir) c.usage("with --parents, the destination must be a directory");
  if ((o._.length > 1 || o.t !== undefined) && !dir) c.fail(`target '${dest}'${c.vfs.find(dest, c.fo) ? " is not a directory" : ": No such file or directory"}`);
  if (dest.endsWith("/") && !dir && o._.length === 1 && c.vfs.get(o._[0], c.fo)?.t !== "d") c.fail(`cannot create regular file '${dest}': Not a directory`);
  for (const s of o._) {
    let w; try { w = c.vfs.walk(s, { ...c.fo, follow: !nofollow || s.endsWith("/") }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot stat '${s}': ${e.message}`); code = 1; continue; }
    const to = dir ? (dest === "/" ? "" : dest.replace(/\/$/, "")) + "/" + (o.par ? s.replace(/^\/+/, "") : basename(s) === "." || basename(s) === ".." ? "" : basename(s)) : dest;
    try { if (o.par) c.vfs.mkdirp(dirname(to), c.fo); code |= await each(s, to.replace(/(.)\/$/, "$1"), w); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot create '${to}': ${e.message}`); code = 1; }
  }
  return code;
}
/** install: copy files and set mode and owner in one go. */
function install(c) {
  const o = c.opt("m:o:g:dDvp", { mode: "m:", owner: "o:", group: "g:", directory: "d", verbose: "v", "preserve-timestamps": "p" }); let mode = 0o755;
  if (o.m) mode = modeBits(o.m, 0, false, 0) ?? c.fail(`invalid mode '${o.m}'`);
  const u = o.o === undefined ? undefined : c.sys.user(o.o) ?? c.fail(`invalid user '${o.o}'`), g = o.g === undefined ? undefined : c.sys.group(o.g) ?? c.fail(`invalid group '${o.g}'`);
  const finish = path => { const n = c.vfs.get(path, c.fo); if ((u || g) && c.cred.uid !== 0) c.fail(`cannot change ownership of '${path}': Operation not permitted`); n.m = mode; if (u) n.u = u.uid; if (g) n.g = g.gid; };
  if (o.d) { for (const p of o._) { let cur = p[0] === "/" ? "" : "."; for (const part of p.split("/").filter(Boolean)) { cur += "/" + part; if (!c.vfs.find(cur, c.fo)) { c.vfs.mkdir(cur, c.fo); if (o.v) c.line(`install: creating directory '${cur.replace(/^\.\//, "")}'`); } } finish(p); } return 0; }
  return transfer(c, o, (from, to, w) => {
    if (w.node.t === "d") { c.err(`omitting directory '${from}'`); return 1; } if (!c.vfs.can(w.node, c.cred, "r")) { c.err(`cannot open '${from}' for reading: Permission denied`); return 1; }
    if (o.D) { let cur = ""; for (const part of dirname(joinPath(c.cwd, to)).split("/").filter(Boolean)) { cur += "/" + part; if (!c.vfs.find(cur, c.fo)) c.vfs.mkdir(cur, c.fo); } }
    try { c.vfs.copyFile(w.node, to, { ...c.fo, keep: false }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(e.code === "EINVAL" ? `'${from}' and '${to}' are the same file` : `cannot create regular file '${to}': ${e.message}`); return 1; }
    finish(to); if (o.p) c.vfs.get(to, c.fo).mt = w.node.mt; if (o.v) c.line(`'${from}' -> '${to}'`); return 0;
  });
}
async function rm(c) {
  const o = c.opt("rRfivdI", { recursive: "r", force: "f", verbose: "v", interactive: "interactive", dir: "d", "no-preserve-root": "N", "one-file-system": "$" }); let code = 0;
  if (!o._.length) { if (o.f) return 0; c.usage("missing operand"); } if (o.interactive) { if (o.interactive === true || /^(always|yes)$/.test(o.interactive)) o.i = true; else if (o.interactive === "once") o.I = true; } const all = o.r || o.R;
  if (o.I && !o.f && (all || o._.length > 3) && !/^y/i.test(await c.ask(`rm: remove ${o._.length} argument${o._.length > 1 ? "s" : ""}${all ? " recursively" : ""}? `) ?? "")) return 0;
  const del = async (path, show) => {
    let w; try { w = c.vfs.walk(path, { ...c.fo, follow: false }); } catch (e) { if (!(e instanceof FsError)) throw e; if (o.f && e.code === "ENOENT") return 0; c.err(`cannot remove '${show}': ${e.message}`); return 1; }
    if (w.node.t === "d") {
      if (!(o.r || o.R)) { if (o.d) { c.vfs.rmdir(path, c.fo); return 0; } c.err(`cannot remove '${show}': Is a directory`); return 1; }
      if (w.path === "/" && !o.N) { c.err(`it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe`); return 1; }
      if (w.node.c.size && !c.vfs.can(w.node, c.cred, "r")) { c.err(`cannot remove '${show}': Permission denied`); return 1; }
      if (o.i && !/^y/i.test(await c.ask(`rm: descend into directory '${show}'? `) ?? "")) return 0;
      let bad = 0; for (const k of [...w.node.c.keys()]) bad |= await del((path === "/" ? "" : path) + "/" + k, (show === "/" ? "" : show) + "/" + k);
      if (bad || w.path === "/") return bad;
      try { c.vfs.rmdir(path, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot remove '${show}': ${e.message}`); return 1; }
      if (o.v) c.line(`removed directory '${show}'`); return 0;
    }
    const guard = !o.f && !o.i && c.stdin.tty && w.node.t === "f" && !c.vfs.can(w.node, c.cred, "w"), kind = w.node.t === "l" ? "symbolic link" : c.vfs.size(w.node) ? "regular file" : "regular empty file";
    if ((o.i && !o.f) || guard) { if (!/^y/i.test(await c.ask(`rm: remove ${guard ? "write-protected " : ""}${kind} '${show}'? `) ?? "")) return 0; }
    try { c.vfs.unlink(path, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot remove '${show}': ${e.message}`); return 1; }
    if (o.v) c.line(`removed '${show}'`); return 0;
  };
  for (const p of o._) {
    if (/(^|\/)\.\.?\/*$/.test(p)) { c.err(`refusing to remove '.' or '..' directory: skipping '${p}'`); code = 1; continue; }
    code |= await del(p.replace(/(.)\/+$/, "$1"), p.replace(/(.)\/+$/, "$1"));
  }
  return code;
}
function ln(c) {
  const o = c.opt("sfnvrTt:b", { symbolic: "s", force: "f", verbose: "v", "no-dereference": "n", relative: "r", "target-directory": "t:", "no-target-directory": "T", backup: "b" }), real = p => c.vfs.find(p, c.fo)?.path ?? joinPath(c.cwd, p);
  if (!o._.length) c.usage("missing file operand"); if (o.r && !o.s) c.fail("cannot do --relative without --symbolic");
  const last = o.t ?? (o._.length > 1 ? o._.pop() : "."), dir = !o.T && c.vfs.isDir(last, { ...c.fo, follow: !o.n }); let code = 0; if (o.t !== undefined && !dir) c.fail(`target '${o.t}' is not a directory`);
  for (let t of o._) {
    const to = dir ? last.replace(/\/$/, "") + "/" + basename(t) : last;
    try {
      if (o.r) t = relative(real(dirname(to)), real(t)); aside(c, o, to); if (o.f && c.vfs.find(to, { ...c.fo, follow: false })) c.vfs.unlink(to, c.fo);
      if (o.s) c.vfs.symlink(t, to, c.fo); else c.vfs.link(t, to, c.fo);
      if (o.v) c.line(`'${to}' -> '${t}'`);
    } catch (e) { if (!(e instanceof FsError)) throw e; code = 1; c.err(e.path === t && !o.s ? (e.code === "EPERM" ? `${t}: hard link not allowed for directory` : `failed to access '${t}': ${e.message}`) : `failed to create ${o.s ? "symbolic" : "hard"} link '${to}': ${e.message}`); }
  }
  return code;
}
function readlink(c) {
  const o = c.opt("femn", { canonicalize: "f", "canonicalize-existing": "e", "canonicalize-missing": "m", "no-newline": "n" }); let code = 0; if (!o._.length) c.usage("missing operand");
  for (const p of o._) { const w = c.vfs.find(p, { ...c.fo, follow: !!(o.f || o.e || o.m) }); if (o.f || o.e || o.m) { if (w) c.line(w.path); else if (o.f && c.vfs.find(dirname(p), c.fo)) c.line(joinPath(c.vfs.find(dirname(p), c.fo).path, basename(p))); else if (o.m) c.line(joinPath(c.cwd, p)); else code = 1; } else if (w?.node.t === "l") c.out(w.node.to + (o.n ? "" : "\n")); else code = 1; }
  return code;
}
function realpath(c) {
  const o = c.opt("sem", { strip: "s", "no-symlinks": "s", "canonicalize-existing": "e", "canonicalize-missing": "m", "relative-to": "to:" }); let code = 0; if (!o._.length) c.usage("missing operand");
  for (const p of o._) try { const up = o.s || c.vfs.has(p, c.fo) ? null : c.vfs.find(dirname(p), c.fo), at = o.s ? joinPath(c.cwd, p) : up && !o.e ? joinPath(up.path, basename(p)) : o.m && !up && !c.vfs.has(p, c.fo) ? joinPath(c.cwd, p) : c.vfs.walk(p, c.fo).path; c.line(o.to === undefined ? at : relative(c.vfs.walk(o.to, c.fo).path, at)); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${p}: ${e.message}`); code = 1; }
  return code;
}

/* ---------- looking at files ---------- */
const KIND = { d: "directory", f: "regular file", l: "symbolic link", c: "character special file", b: "block special file" };
function stat(c) {
  const o = c.opt("c:Lft", { format: "c:", printf: "raw:", dereference: "L", "file-system": "f", terse: "t" }); let code = 0; if (o.t) o.c ??= "%n %s %b %f %u %g fd00 %i %h 0 0 %Y %Y %Y %Y 4096 %C"; const say = o.raw === undefined ? s => c.line(s) : s => c.out(s); o.c ??= o.raw;
  if (!o._.length) c.usage("missing operand");
  for (const p of o._) {
    let w; try { w = c.vfs.walk(p, { ...c.fo, follow: !!o.L }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot statx '${p}': ${e.message}`); code = 1; continue; }
    if (o.f) { const f = c.sys.fsOf(w.mnt), size = f?.size ?? w.mnt.size, free = c.sys.freeSpace(w.mnt), ino = Math.round(size / (w.mnt.type === "xfs" ? 2048 : 16384)); c.out(`  File: "${p}"\n    ID: ${hash(w.mnt.dev).toString(16).padStart(8, "0")}00000000 Namelen: 255     Type: ${w.mnt.type === "ext4" ? "ext2/ext3" : w.mnt.type}\nBlock size: 4096       Fundamental block size: 4096\nBlocks: Total: ${String(Math.floor(size / 4096)).padEnd(10)} Free: ${String(Math.floor(free / 4096)).padEnd(10)} Available: ${Math.floor(free / 4096)}\nInodes: Total: ${String(ino).padEnd(10)} Free: ${ino - c.vfs.countInodes(w.mnt.root)}\n`); continue; }
    const n = w.node, sz = c.vfs.size(n), oct = (n.m & 0o7777).toString(8), U = c.sys.uname(n.u), Gr = c.sys.gname(n.g), kind = n.t === "f" && !sz ? "regular empty file" : KIND[n.t], ts = t => new Date(t).toISOString().replace("T", " ").replace(/\.\d+Z/, ".000000000 +0000");
    if (o.c !== undefined) { say(o.c.replace(/%([aAUGugsniFyYhCNbBtTf])/g, (_, k) => ({ a: oct, A: modeStr(n), U, G: Gr, u: n.u, g: n.g, s: sz, n: p, i: n.ino, F: kind, y: ts(n.mt), Y: Math.floor(n.mt / 1000), h: c.vfs.links(n), C: context(n), N: n.t === "l" ? `'${p}' -> '${n.to}'` : `'${p}'`, b: c.vfs.blocks(n) / 512, B: 512, f: (({ d: 0o40000, f: 0o100000, l: 0o120000, b: 0o60000, c: 0o20000 })[n.t] + (n.m & 0o7777)).toString(16) })[k] ?? "").replace(/\\n/g, "\n")); continue; }
    c.out(`  File: ${p}${n.t === "l" ? ` -> ${n.to}` : ""}\n  Size: ${String(sz).padEnd(10)}\tBlocks: ${String(c.vfs.blocks(n) / 512).padEnd(10)} IO Block: 4096   ${kind}\nDevice: fd00h/64768d\tInode: ${String(n.ino).padEnd(11)} Links: ${c.vfs.links(n)}\nAccess: (${oct.padStart(4, "0")}/${modeStr(n)})  Uid: (${String(n.u).padStart(5)}/${U.padStart(8)})   Gid: (${String(n.g).padStart(5)}/${Gr.padStart(8)})\nContext: ${context(n)}\nAccess: ${ts(n.mt)}\nModify: ${ts(n.mt)}\nChange: ${ts(n.mt)}\n Birth: ${ts(n.mt)}\n`);
  }
  return code;
}
export function kindOf(v, n) {
  if (n.t === "d") return n.m & 0o1000 ? "sticky, directory" : "directory";
  if (n.t === "b") return `block special (${(n.maj ?? "0:0").replace(":", "/")})`; if (n.t === "c") return "character special (1/3)";
  if (n.bin) return n.bin.kind === "tar" && !n.bin.z ? "POSIX tar archive (GNU)" : { gz: "gzip compressed data", bz2: "bzip2 compressed data, block size = 900k", xz: "XZ compressed data" }[n.bin.z ?? "gz"] + ((n.bin.z ?? "gz") !== "gz" ? "" : `${n.bin.kind === "gz" ? `, was "${n.bin.name}"` : ""}, from Unix`);
  const t = v.text(n); if (!v.size(n)) return "empty";
  if (t.startsWith("\x7fELF")) return `${n.m & 0o4000 ? "setuid " : ""}ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, for GNU/Linux 3.2.0, stripped`;
  if (t.startsWith("\x1f\x8b")) return "gzip compressed data";
  const sh = /^#!\s*\S*\/(\w+)(?:\s+(\w+))?/.exec(t); if (sh) { const i = sh[1] === "env" ? sh[2] : sh[1]; return `${{ bash: "Bourne-Again shell", sh: "POSIX shell", python3: "Python" }[i] ?? i} script, ${/[^\x00-\x7f]/.test(t) ? "Unicode text, UTF-8 text" : "ASCII text"} executable`; }
  if (/BEGIN OPENSSH PRIVATE KEY/.test(t)) return "OpenSSH private key"; if (/^ssh-ed25519 /.test(t)) return "OpenSSH ED25519 public key";
  return /[^\x00-\x7f]/.test(t) ? "Unicode text, UTF-8 text" : lines(t).every(l => l.split(",").length > 2) ? "CSV text" : "ASCII text";
}
/** The same, the way programs name it: text/plain. */
const mime = (v, n, k) => { const A = [[/directory/, "inode/directory"], [/symbolic link/, "inode/symlink"], [/^block/, "inode/blockdevice"], [/^character/, "inode/chardevice"], [/^empty/, "inode/x-empty"], [/ELF/, "application/x-pie-executable"], [/^gzip/, "application/gzip"], [/^bzip2/, "application/x-bzip2"], [/^XZ/, "application/x-xz"], [/^POSIX tar/, "application/x-tar"]].find(x => x[0].test(k)); return A ? `${A[1]}; charset=binary` : `text/${/script/.test(k) ? "x-shellscript" : "plain"}; charset=${/UTF-8/.test(k) ? "utf-8" : "us-ascii"}`; };
function file(c) {
  const o = c.opt("bLi", { brief: "b", dereference: "L", mime: "i" }), w = Math.max(...o._.map(p => p.length)) + 1; if (!o._.length) c.die("Usage: file [-bchiklLNnprsvzZ0] [file ...]");
  for (const p of o._) { const x = c.vfs.find(p, { ...c.fo, follow: !!o.L }); const k = !x ? `cannot open \`${p}' (No such file or directory)` : x.node.t === "l" ? `symbolic link to ${x.node.to}` : x.node.t === "f" && !c.vfs.can(x.node, c.cred, "r") ? "regular file, no read permission" : kindOf(c.vfs, x.node), said = x && o.i ? mime(c.vfs, x.node, k) : k; c.line(o.b ? said : `${(p + ":").padEnd(w)} ${said}`); }
}
function tree(c) {
  const o = c.opt("L:dafhpugsDCiFI:P:", { dirsfirst: "dirs", noreport: "quiet" }), max = o.L ? +o.L : Infinity, v = c.vfs; let nd = 0, nf = 0; const fits = (list, k) => list?.some(p => p.split("|").some(x => globRe(x).test(k)));
  const size = n => o.h ? human(v.size(n)).padStart(4) : String(v.size(n)).padStart(11), info = n => { const L = [...(o.p ? [modeStr(n)] : []), ...(o.u ? [c.sys.uname(n.u).padEnd(8)] : []), ...(o.g ? [c.sys.gname(n.g).padEnd(8)] : []), ...(o.s || o.h ? [size(n)] : []), ...(o.D ? [strftime("%b %e %H:%M", n.mt)] : [])]; return L.length ? `[${L.join(" ")}]  ` : ""; }, tail = n => o.F ? n.t === "d" ? "/" : n.t === "f" && n.m & 0o111 ? "*" : "" : "";
  for (const root of o._.length ? o._ : ["."]) {
    const w = c.vfs.find(root, c.fo); if (w?.node.t !== "d") { c.line(`${root}  [error opening dir]`); continue; }
    c.line(paint(c, root, w.node));
    const go = (n, pre, d, way) => {
      if (d > max || !c.vfs.can(n, c.cred, "r")) return;
      const kids = [...n.c].filter(([k, x]) => (o.a || k[0] !== ".") && (!o.d || x.t === "d") && !fits(o.$I, k) && (!o.P || x.t === "d" || fits(o.$P, k))).sort((a, b) => (o.dirs ? (b[1].t === "d") - (a[1].t === "d") : 0) || byName(a[0], b[0]));
      kids.forEach(([k, x], i) => { const end = i === kids.length - 1; if (x.t === "d") nd++; else nf++; c.line((o.i ? "" : pre + (end ? "└── " : "├── ")) + info(x) + paint(c, o.f ? `${way}/${k}` : k, x) + tail(x) + (x.t === "l" ? ` -> ${x.to}` : "")); if (x.t === "d") go(x, pre + (end ? "    " : "│   "), d + 1, `${way}/${k}`); });
    };
    go(w.node, "", 1, root.replace(/\/$/, ""));
  }
  if (!o.quiet) c.line(`\n${nd} director${nd === 1 ? "y" : "ies"}${o.d ? "" : `, ${nf} file${nf === 1 ? "" : "s"}`}`);
}

/* ---------- find ---------- */
async function find(c) {
  const a = c.args.slice(), roots = []; let links = false; while (/^-[LHP]$/.test(a[0] ?? "")) links = a.shift() === "-L"; while (a.length && !/^(-|\(|!)/.test(a[0])) roots.push(a.shift());
  let from = c.sys.now, stop = false, i = 0, max = Infinity, min = 0, depthFirst = false, acts = false, code = 0; const plus = [], v = c.vfs, now = c.sys.now;
  const need = k => { if (i >= a.length) c.fail(`missing argument to \`${k}'`); return a[i++]; };
  const cmp = (s, x) => { const m = /^([+-]?)(\d+)/.exec(s); return m[1] === "+" ? x > +m[2] : m[1] === "-" ? x < +m[2] : x === +m[2]; };
  const num = (k, s) => { if (!/^[+-]?\d+$/.test(s)) c.fail(`invalid argument \`${s}' to \`${k}'`); return s; };
  const run = async argv => c.sh.invoke(argv, c.fds, { external: true });
  function prim() {
    const k = a[i++];
    switch (k) {
      case "(": { const e = or(); if (a[i++] !== ")") c.fail("invalid expression; you have used a '(' without a matching ')'."); return e; }
      case "!": case "-not": { const e = prim(); return async f => !(await e(f)); }
      case "-name": case "-iname": { const r = globRe(need(k), k === "-iname" ? "i" : ""); return f => r.test(basename(f.path)); }
      case "-path": case "-wholename": { const r = globRe(need(k)); return f => r.test(f.show); }
      case "-regex": case "-iregex": { const r = new RegExp("^(?:" + need(k) + ")$", k === "-iregex" ? "i" : ""); return f => r.test(f.show); }
      case "-type": { const t = need(k).split(","); return f => t.includes(f.node.t); }
      case "-size": { const s = need(k), m = /^([+-]?)(\d+)([cwbkMG]?)$/.exec(s); if (!m) c.fail(`invalid argument \`${s}' to \`-size'`); const u = { c: 1, w: 2, b: 512, "": 512, k: K, M, G }[m[3]]; return f => cmp(m[1] + m[2], Math.ceil(v.size(f.node) / u)); }
      case "-mtime": case "-ctime": case "-atime": { const s = num(k, need(k)), at = from; return f => cmp(s, Math.floor((at - f.node.mt) / 864e5)); }
      case "-mmin": case "-cmin": case "-amin": { const s = num(k, need(k)), at = from; return f => cmp(s, Math.ceil((at - f.node.mt) / 6e4)); }
      case "-newer": { const t = v.walk(need(k), c.fo).node.mt; return f => f.node.mt > t; }
      case "-newermt": { const s = need(k), t = parseWhen(s, now); if (t === null) c.fail(`I cannot figure out how to interpret ‘${s}’ as a date or time`); return f => f.node.mt > t; } case "-quit": return () => { stop = true; return true; };
      case "-user": { const s = need(k), u = c.sys.user(s)?.uid ?? (/^\d+$/.test(s) ? +s : c.fail(`‘${s}’ is not the name of a known user`)); return f => f.node.u === u; }
      case "-group": { const s = need(k), g = c.sys.group(s)?.gid ?? (/^\d+$/.test(s) ? +s : c.fail(`‘${s}’ is not the name of an existing group`)); return f => f.node.g === g; }
      case "-uid": { const s = num(k, need(k)); return f => cmp(s, f.node.u); } case "-gid": { const s = num(k, need(k)); return f => cmp(s, f.node.g); }
      case "-nouser": return f => !c.sys.user(String(f.node.u)); case "-nogroup": return f => !c.sys.group(String(f.node.g));
      case "-perm": { const s = need(k), m = /^([-\/]?)(.+)$/.exec(s), b = modeBits(m[2], 0, false, 0); if (b === null) c.fail(`invalid mode ‘${s}’`); return f => m[1] === "-" ? (f.node.m & b) === b : m[1] === "/" ? b === 0 || (f.node.m & b) !== 0 : (f.node.m & 0o7777) === b; }
      case "-empty": return f => f.node.t === "d" ? !f.node.c.size : f.node.t === "f" && !v.size(f.node);
      case "-links": { const s = num(k, need(k)); return f => cmp(s, v.links(f.node)); } case "-inum": { const s = num(k, need(k)); return f => cmp(s, f.node.ino); }
      case "-context": { const r = globRe(need(k)); return f => r.test(context(f.node)); }
      case "-samefile": { const n = v.walk(need(k), c.fo).node; return f => f.node === n; }
      case "-readable": return f => v.can(f.node, c.cred, "r"); case "-writable": return f => v.can(f.node, c.cred, "w"); case "-executable": return f => v.can(f.node, c.cred, "x");
      case "-true": return () => true; case "-false": return () => false;
      case "-maxdepth": max = +num(k, need(k)); return () => true; case "-mindepth": min = +num(k, need(k)); return () => true;
      case "-xdev": case "-mount": case "-depth": case "-daystart": case "-noleaf": if (k === "-daystart") from = (Math.floor(now / 864e5) + 1) * 864e5; if (k === "-depth") depthFirst = true; if (k === "-xdev" || k === "-mount") c.xdev = true; return () => true;
      case "-prune": return f => { f.prune = true; return true; };
      case "-print": acts = true; return f => { c.line(f.show); return true; }; case "-print0": acts = true; return f => { c.out(f.show + "\0"); return true; };
      case "-ls": acts = true; return f => { const n = f.node; c.line(`${String(n.ino).padStart(9)} ${String(v.blocks(n) / 1024).padStart(6)} ${modeStr(n)} ${String(v.links(n)).padStart(3)} ${c.sys.uname(n.u).padEnd(8)} ${c.sys.gname(n.g).padEnd(8)} ${String(v.size(n)).padStart(8)} ${dateLs(n.mt, now)} ${f.show}`); return true; };
      case "-printf": { acts = true; const s = need(k); return f => { const n = f.node; c.out(s.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\0/g, "\0").replace(/%(-?)(\d*)(?:([ACT])(.)|([%pfhHPsugUGmMyiInlkbdt]))/g, (m, left, w, T, unit, x) => { const r = String(T ? unit === "@" ? `${Math.floor(n.mt / 1000)}.0000000000` : unit === "+" ? strftime("%Y-%m-%d+%H:%M:%S.0000000000", n.mt) : unit === "S" ? strftime("%S.0000000000", n.mt) : strftime("%" + unit, n.mt) : ({ "%": "%", p: f.show, f: basename(f.show) || f.show, h: dirname(f.show), H: f.root, P: f.show === f.root ? "" : f.show.slice(f.root.replace(/\/$/, "").length + 1), s: v.size(n), u: c.sys.uname(n.u), g: c.sys.gname(n.g), U: n.u, G: n.g, m: (n.m & 0o7777).toString(8), M: modeStr(n), y: n.t, i: n.ino, n: v.links(n), l: n.t === "l" ? n.to : "", k: v.blocks(n) / 1024, b: v.blocks(n) / 512, d: f.d, t: new Date(n.mt).toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) (\S+) .*/, (_, D, d, M, Y, h) => `${D} ${M} ${d.replace(/^0/, " ")} ${h}.0000000000 ${Y}`) })[x]); return left ? r.padEnd(+w) : r.padStart(+w); })); return true; }; }
      case "-delete": acts = depthFirst = true; return f => { if (f.path === "/") return true; try { if (f.node.t === "d") v.rmdir(f.path, c.fo); else v.unlink(f.path, c.fo); return true; } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot delete ‘${f.show}’: ${e.message}`); code = 1; return false; } };
      case "-exec": case "-ok": {
        acts = true; const argv = []; for (;;) { if (i >= a.length) c.fail("missing argument to `-exec'"); const x = a[i++]; if (x === ";" || (x === "+" && argv[argv.length - 1] === "{}")) { if (!argv.length) c.fail("invalid argument `;' to `-exec'"); if (x === "+") { const list = []; plus.push([argv, list]); return f => { list.push(f.show); return true; }; } break; } argv.push(x); }
        return async f => { if (k === "-ok" && !/^y/i.test(await c.ask(`< ${argv.join(" ").replace("{}", f.show)} > ? `) ?? "")) return false; return await run(argv.map(x => x.replaceAll("{}", f.show))) === 0; };
      }
    }
    if (k === undefined || k === ")") c.fail(k ? "invalid expression; you have too many ')'" : "expected an expression");
    if (k[0] !== "-") c.fail(`paths must precede expression: \`${k}'${/[*?]/.test(c.con.src ?? "") || roots.length ? "\nfind: possible unquoted pattern after predicate `-name'?" : ""}`);
    return c.fail(isReal("find", k.slice(1)) ? notHere("find", k.slice(1)).slice(6).replace(/^--/, "-") : `unknown predicate \`${k}'`);
  }
  function and() { let l = prim(); while (i < a.length && a[i] !== ")" && a[i] !== "-o" && a[i] !== "-or" && a[i] !== ",") { if (a[i] === "-a" || a[i] === "-and") i++; const x = l, y = prim(); l = async f => (await x(f)) && (await y(f)); } return l; }
  function or() { let l = and(); while (a[i] === "-o" || a[i] === "-or") { i++; const x = l, y = and(); l = async f => (await x(f)) || (await y(f)); } return l; }
  const expr = a.length ? or() : () => true; if (i < a.length) c.fail("invalid expression; you have too many ')'");
  const visit = async (node, path, show, d, root = show, over = []) => {
    if (stop) return; if (links && node.t === "l") { const t = v.find(path); if (t && !over.includes(t.node)) node = t.node; } const f = { node, path, show, d, root }, test = async () => { if (!stop && d >= min && await expr(f) && !acts) c.line(show); };
    if (!depthFirst) await test();
    if (node.t === "d" && d < max && !f.prune) {
      if (!v.can(node, c.cred, "r") || !v.can(node, c.cred, "x")) { c.raw(`find: ‘${show}’: Permission denied\n`); code = 1; }
      else for (const k of [...node.c.keys()]) { let n = node.c.get(k); if (!n) continue; const m = n.t === "d" && v.crossing(n); if (m) { if (c.xdev) continue; n = m.root; } await visit(n, (path === "/" ? "" : path) + "/" + k, (show.endsWith("/") ? show : show + "/") + k, d + 1, root, [...over, node]); }
    }
    if (depthFirst) await test();
  };
  for (const r of roots.length ? roots : ["."]) { let w; try { w = v.walk(r, { ...c.fo, follow: links || r.endsWith("/") }); } catch (e) { if (!(e instanceof FsError)) throw e; c.raw(`find: ‘${r}’: ${e.message}\n`); code = 1; continue; } await visit(w.node, w.path, r, 0); }
  for (const [argv, list] of plus) if (list.length) await run(argv.flatMap(x => x === "{}" ? list : [x]));
  return code;
}

/* ---------- which, whereis ---------- */
function which(c) { let code = 0; for (const n of c.opt("a")._) { const p = n.includes("/") ? (c.vfs.has(n) ? n : null) : c.sh.which(n); if (p) c.line(p); else { c.raw(`/usr/bin/which: no ${n} in (${c.sh.get("PATH")})\n`); code = 1; } } return code; }
function whereis(c) { const o = c.opt("bms"), any = !(o.b || o.m || o.s); for (const n of o._) c.line(`${n}:${any || o.b ? ["/usr/bin/", "/usr/sbin/"].filter(d => c.vfs.has(d + n)).map(d => " " + d + n).join("") : ""}${(any || o.m) && c.con.commands.help(n) ? ` /usr/share/man/man1/${n}.1.gz` : ""}`); }

/* ---------- space ---------- */
/** The unit of --block-size: with M the sizes read 5M, with 1M only 5. */
const inBlocks = (c, B) => { const bare = /^[A-Za-z]/.test(B), n = parseSize(bare ? "1" + B : B); if (!n) c.fail(`invalid --block-size argument '${B}'`); return x => Math.ceil(x / n) + (bare ? B : ""); };
function du(c) {
  const o = c.opt("shaxcd:kmbB:t:", { summarize: "s", "human-readable": "h", all: "a", "one-file-system": "x", total: "c", "max-depth": "d:", "apparent-size": "A", bytes: "b", "block-size": "B:", si: "si", threshold: "t:", exclude: "skip:", time: "time" }); let code = 0, total = 0; const seen = new Set(), v = c.vfs, least = o.t === undefined ? null : /^-/.test(o.t) ? -(parseSize(o.t.slice(1)) ?? NaN) : parseSize(o.t); if (least !== null && !(Math.abs(least) >= 0)) c.fail(`invalid --threshold argument '${o.t}'`);
  if (o.s && o.d !== undefined) c.fail("cannot both summarize and show all entries");
  const max = o.s ? 0 : o.d !== undefined ? +o.d : Infinity, fmt = o.B ? inBlocks(c, o.B) : n => o.si ? human(n, 1000) : o.h ? human(n) : o.b ? n : o.m ? Math.ceil(n / M) : Math.ceil(n / 1024), out = (p, k) => o.$skip?.some(x => globRe(x).test(k) || globRe(x).test(p));
  const walk = (n, show, d) => {
    let t = seen.has(n) ? 0 : o.b || o.A ? v.size(n) : v.blocks(n); seen.add(n);
    if (n.t === "d") {
      if (!v.can(n, c.cred, "r") || !v.can(n, c.cred, "x")) { c.err(`cannot read directory '${show}': Permission denied`); code = 1; }
      else for (const k of n.c.keys()) { if (out((show.endsWith("/") ? show : show + "/") + k, k)) continue; let x = n.c.get(k); const m = x.t === "d" && v.crossing(x); if (m) { if (o.x) continue; x = m.root; } t += walk(x, (show.endsWith("/") ? show : show + "/") + k, d + 1); }
    }
    if ((n.t === "d" || o.a || d === 0) && d <= max && (least === null || (least < 0 ? t <= -least : t >= least))) c.line(`${fmt(t)}\t${o.time ? new Date(n.mt).toISOString().slice(0, 16).replace("T", " ") + "\t" : ""}${show}`);
    return t;
  };
  for (const p of o._.length ? o._ : ["."]) { let w; try { w = v.walk(p, { ...c.fo, follow: p.endsWith("/") }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot access '${p}': ${e.message}`); code = 1; continue; } total += walk(w.node, p, 0); }
  if (o.c) c.line(`${fmt(total)}\ttotal`);
  return code;
}
function df(c) {
  const o = c.opt("hTikaPt:x:lHmB:", { "human-readable": "h", "print-type": "T", inodes: "i", total: "sum", type: "t:", "exclude-type": "x:", all: "a", portability: "P", local: "l", si: "H", "block-size": "B:", output: "cols" }), s = c.sys, mem = s.s.hw.mem; if (o.m) o.B = "1M"; if (o.B === undefined && o.k) o.B = "1K";
  const row = (dev, type, size, used, at, ino) => ({ dev, type, size, used, at, ino });
  const tmp = [row("devtmpfs", "devtmpfs", 4 * M, 0, "/dev", [480000, 420]), row("tmpfs", "tmpfs", mem / 2, 0, "/dev/shm", [494000, 1]), row("tmpfs", "tmpfs", mem / 5, 8.6 * M, "/run", [819200, 612])];
  const real = s.vfs.mounts.map(m => { const f = s.fsOf(m), used = f ? s.usedSpace(m.dev) : s.vfs.weigh(m.root); return row(m.dev, m.type, f?.size ?? m.size, used, m.at, [Math.round((f?.size ?? m.size) / (m.type === "xfs" ? 2048 : 16384)), s.vfs.countInodes(m.root) + (m.at === "/" ? 38400 : 0)]); });
  let all = [...tmp, ...real, row("tmpfs", "tmpfs", mem / 10, 0, "/run/user/1000", [98000, 17])], code = 0;
  if (o._.length) all = o._.flatMap(p => { const d = canon(s, p), m = d && all.find(x => x.dev === d); if (m) return [m]; try { const w = c.vfs.walk(p, c.fo); return [all.find(x => x.at === w.mnt.at)]; } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${p}: ${e.message}`); code = 1; return []; } });
  if (o.t) all = all.filter(x => o.$t.includes(x.type)); if (o.x) all = all.filter(x => !o.$x.includes(x.type));
  if (!all.length) return code || (c.err("no file systems processed"), 1);
  if (o.sum) all.push(all.reduce((a, x) => ({ ...a, size: a.size + x.size, used: a.used + x.used, ino: a.ino.map((n, i) => n + x.ino[i]) }), row("total", "-", 0, 0, "-", [0, 0]))); const hum = o.h || o.H, unit = o.B && !/^1K$/i.test(o.B) ? o.B.replace(/^([A-Za-z])/, "1$1") + "-blocks" : o.P ? "1024-blocks" : "1K-blocks";
  const f = o.B && !hum ? inBlocks(c, o.B) : n => o.H ? human(n, 1000).replace("K", "k") : o.h ? human(n) : Math.ceil(n / 1024), pct = (u, a) => u + a ? Math.ceil(u / (u + a) * 100) + "%" : "-";
  if (o.cols) {   // --output=source,pcent: only these columns, in this order
    const COL = { source: ["Filesystem", x => x.dev], fstype: ["Type", x => x.type], itotal: ["Inodes", x => x.ino[0]], iused: ["IUsed", x => x.ino[1]], iavail: ["IFree", x => x.ino[0] - x.ino[1]], ipcent: ["IUse%", x => pct(x.ino[1], x.ino[0] - x.ino[1])], size: [hum ? "Size" : unit, x => f(x.size)], used: ["Used", x => f(x.used)], avail: ["Avail", x => f(x.size - x.used)], pcent: ["Use%", x => pct(x.used, x.size - x.used)], file: ["File", (x, i) => o._[i] ?? "-"], target: ["Mounted on", x => x.at] }, L = (o.cols === true ? Object.keys(COL).join() : o.cols).split(",");
    for (const k of L) if (!COL[k]) c.usage(`option --output: field '${k}' unknown`); c.out(table([L.map(k => COL[k][0]), ...all.map((x, i) => L.map(k => COL[k][1](x, i)))], L.map(k => /^(source|fstype|file|target)$/.test(k) ? "l" : "r").join(""))); return code;
  }
  const rows = o.i ? all.map(x => [x.dev, ...(o.T ? [x.type] : []), ...[x.ino[0], x.ino[1], x.ino[0] - x.ino[1]].map(n => hum ? human(n) : n), pct(x.ino[1], x.ino[0] - x.ino[1]), x.at])
    : all.map(x => [x.dev, ...(o.T ? [x.type] : []), f(x.size), f(x.used), f(x.size - x.used), pct(x.used, x.size - x.used), x.at]);
  c.out(table([["Filesystem", ...(o.T ? ["Type"] : []), ...(o.i ? ["Inodes", "IUsed", "IFree", "IUse%"] : [hum ? " Size" : unit, hum ? " Used" : "Used", hum ? "Avail" : "Available", o.P ? "Capacity" : "Use%"]), "Mounted on"], ...rows], (o.T ? "ll" : "l") + "rrrrl"));
  return code;
}
function dd(c) {
  const o = {}; for (const a of c.args) { const i = a.indexOf("="); if (i < 0) c.usage(`unrecognized operand '${a}'`); o[a.slice(0, i)] = a.slice(i + 1); }
  const bs = parseSize(o.bs ?? "512"), n = o.count === undefined ? null : +o.count; let data = "", size, dst = o.of ? c.vfs.find(o.of, c.fo) : null;
  if (bs === null) c.fail(`invalid number: '${o.bs}'`);
  if (o.if === "/dev/zero" || o.if === "/dev/urandom") { if (n === null && !(dst?.node.t === "b")) { size = dst ? c.sys.freeSpace(dst.mnt) + c.vfs.size(dst.node) : c.sys.freeSpace(c.vfs.parent(o.of ?? "x", c.fo).mnt); } else size = n === null ? B(c.sys).disks[dst.node.dev.slice(5)]?.size ?? 0 : bs * n; }
  else if (o.if) { const w = c.vfs.walk(o.if, c.fo); if (!c.vfs.can(w.node, c.cred, "r")) c.fail(`failed to open '${o.if}': Permission denied`); data = c.vfs.text(w.node); if (n !== null) data = data.slice(0, bs * n); size = n === null ? c.vfs.size(w.node) : Math.min(bs * n, c.vfs.size(w.node)); }
  if (dst?.node.t === "b") {
    if (!c.vfs.can(dst.node, c.cred, "w")) c.fail(`failed to open '${o.of}': Permission denied`);
    const dev = dst.node.dev, disk = B(c.sys).disks[dev.slice(5)];
    if (dev === "/dev/vda" || c.sys.vfs.mounts[0].dev === dev) c.sys.s.dead = "dd"; else { delete B(c.sys).fs[dev]; if (disk) { disk.label = null; disk.parts = []; syncDev(c.sys); } }
  } else if (o.of && dst?.node.t !== "c") {
    try { const f = c.vfs.write(o.of, "", c.fo); if (c.sys.freeSpace(c.vfs.walk(o.of, c.fo).mnt) < size) { f.sz = Math.floor(c.sys.freeSpace(c.vfs.walk(o.of, c.fo).mnt) / 4096) * 4096; c.fail(`error writing '${o.of}': No space left on device`); } f.c = data; if (!data) f.sz = size; }
    catch (e) { if (e instanceof FsError) c.fail(`failed to open '${o.of}': ${e.message}`); throw e; }
  } else if (!o.of) c.out(data);
  if (o.status !== "none") { const s = size / 1.1e9 + 0.001; c.raw(`${Math.floor(size / bs)}+${size % bs ? 1 : 0} records in\n${Math.floor(size / bs)}+${size % bs ? 1 : 0} records out\n${size} bytes${size > 1000 ? ` (${human(size, 1000).replace(/([KMGT])$/, " $1").toLowerCase().replace("k", "k").replace("m", "M").replace("g", "G")}B, ${human(size).replace(/([KMGT])$/, " $1i")}B)` : ""} copied, ${s.toFixed(4)} s, ${human(size / s, 1000).replace(/([KMGT])$/, " $1")}B/s\n`); }
}
async function tee(c) {
  const o = c.opt("ai", { append: "a", "ignore-interrupts": "i" }), t = await c.stdin.readAll(); let code = 0; c.out(t);
  for (const p of o._) try { c.vfs.write(p, t, { ...c.fo, append: !!o.a }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${p}: ${e.message}`); code = 1; }
  return code;
}
function truncate(c) {
  const o = c.opt("s:cr:", { size: "s:", reference: "r:", "no-create": "c" }); if (o.s === undefined && o.r === undefined) c.usage("you must specify either '--size' or '--reference'"); if (o.r !== undefined) o.s = (o.s ?? "") + c.vfs.size(c.vfs.walk(o.r, c.fo).node); if (o.c) o._ = o._.filter(p => c.vfs.has(p, c.fo)); if (!o._.length) { if (o.c) return 0; c.usage("missing file operand"); }
  const m = /^([+-]?)(.*)$/.exec(o.s), n = parseSize(m[2]); if (n === null) c.fail(`Invalid number: '${o.s}'`);
  for (const p of o._) try { const f = c.vfs.write(p, "", { ...c.fo, append: true }), was = c.vfs.size(f), to = Math.max(0, m[1] === "+" ? was + n : m[1] === "-" ? was - n : n); if (to - was > 0) c.vfs.space(c.vfs.walk(p, c.fo).mnt, to - was, p); if (to < bytes(f.c)) f.c = f.c.slice(0, to); if (to === bytes(f.c)) delete f.sz; else f.sz = to; f.mt = c.sys.now; } catch (e) { if (!(e instanceof FsError)) throw e; c.fail(`cannot open '${p}' for writing: ${e.message}`); }
}
const digestOf = (c, t, n) => sha256((n?.x ?? "") + (n?.sz ?? "") + (n?.bin ? hash(JSON.stringify(n.bin.entries?.map(e => [e.path, e.n.c]) ?? n.bin.c)) : "") + t);
async function sha256sum(c) {
  const o = c.opt("cbt", { check: "c", quiet: "$", binary: "b", text: "t" });
  if (!o.c) return c.eachInput(o._, (t, f) => c.line(`${digestOf(c, t, f === "-" ? null : c.vfs.get(f, c.fo))}  ${f}`));
  let bad = 0, gone = 0;
  await c.eachInput(o._, t => { for (const l of lines(t)) { const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l); if (!m) continue; const n = c.vfs.get(m[2], c.fo); if (!n) { c.err(`${m[2]}: No such file or directory`); c.line(`${m[2]}: FAILED open or read`); gone++; } else if (digestOf(c, c.vfs.text(n), n) === m[1]) c.line(`${m[2]}: OK`); else { c.line(`${m[2]}: FAILED`); bad++; } } });
  if (gone) c.err(`WARNING: ${gone} listed file could not be read`); if (bad) c.err(`WARNING: ${bad} computed checksum${bad > 1 ? "s" : ""} did NOT match`); return +!!(bad || gone);
}

/* ---------- diff ---------- */
function hunks(a, b, same = x => x) {
  const A = a.map(same), B = b.map(same); const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0, cur = null;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { cur = null; i++; j++; continue; }
    if (!cur) out.push(cur = { i, j, del: [], add: [] });
    if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) cur.del.push(a[i++]); else cur.add.push(b[j++]);
  }
  return out;
}
export function diffText(x, y, { unified, names = ["a", "b"], same, blank } = {}) {
  const a = lines(x), b = lines(y), H = hunks(a, b, same).filter(h => !blank || [...h.del, ...h.add].some(l => l.trim())); let s = ""; if (!H.length) return "";
  const r = (at, n) => n > 1 ? `${at + 1},${at + n}` : n === 1 ? `${at + 1}` : `${at}`;
  if (!unified) { for (const h of H) s += `${r(h.i, h.del.length)}${h.del.length ? (h.add.length ? "c" : "d") : "a"}${r(h.j, h.add.length)}\n` + h.del.map(l => `< ${l}\n`).join("") + (h.del.length && h.add.length ? "---\n" : "") + h.add.map(l => `> ${l}\n`).join(""); return s; }
  s = `--- ${names[0]}\n+++ ${names[1]}\n`; const groups = [];
  for (const h of H) { const g = groups[groups.length - 1], p = g?.[g.length - 1]; if (p && h.i - (p.i + p.del.length) <= 6) g.push(h); else groups.push([h]); }
  for (const g of groups) {
    const f = g[0], l = g[g.length - 1], s0 = Math.max(0, f.i - 3), e0 = Math.min(a.length, l.i + l.del.length + 3), s1 = Math.max(0, f.j - 3), e1 = Math.min(b.length, l.j + l.add.length + 3);
    const at0 = (a, b) => `${b === a ? a : a + 1}${b - a === 1 ? "" : "," + (b - a)}`; s += `@@ -${at0(s0, e0)} +${at0(s1, e1)} @@\n`; let at = s0;
    for (const h of g) { for (; at < h.i; at++) s += " " + a[at] + "\n"; h.del.forEach(t => { s += "-" + t + "\n"; }); h.add.forEach(t => { s += "+" + t + "\n"; }); at = h.i + h.del.length; }
    for (; at < e0; at++) s += " " + a[at] + "\n";
  }
  return s;
}
async function diff(c) {
  const o = c.opt("uqrNwbisBx:", { unified: "u", brief: "q", recursive: "r", "report-identical-files": "s", color: "$", "ignore-case": "i", "ignore-all-space": "w", "ignore-space-change": "b", "ignore-blank-lines": "B", "new-file": "N", exclude: "x:" }, { code: 2 }), same = l => { if (o.w) l = l.replace(/\s+/g, ""); else if (o.b) l = l.replace(/\s+/g, " ").trimEnd(); return o.i ? l.toLowerCase() : l; }; if (o._.length < 2) c.usage(`missing operand after '${o._[0] ?? "diff"}'`, 2);
  let [A, Bf] = o._; const get = async p => p === "-" ? c.stdin.readAll() : o.N && !c.vfs.has(p, c.fo) ? "" : c.vfs.read(p, c.fo), is = p => c.vfs.get(p, c.fo)?.t, KIND = { d: "directory", f: "regular file" };
  const one = async (x, y, head) => { let r = diffText(await get(x), await get(y), { unified: o.u, names: [x, y], same, blank: o.B }); if (!r) { if (o.s) c.line(`Files ${x} and ${y} are identical`); return 0; } if (o.q) c.line(`Files ${x} and ${y} differ`); else { if (head) c.line(`diff ${c.args.filter(a => /^-./.test(a)).map(a => a + " ").join("")}${x} ${y}`); c.out(c.tty && o.u ? r.replace(/^(\+.*)$/gm, sgr("32", "$1")).replace(/^(-.*)$/gm, sgr("31", "$1")) : r); } return 1; };
  /** Two folders: what is only in one of them, and every pair. Without -r it stops at the first level. */
  const folders = async (x, y) => {
    const [X, Y] = [x, y].map(d => { const n = c.vfs.get(d, c.fo); if (!n && o.N) return new Map(); if (!c.vfs.can(n, c.cred, "r") || !c.vfs.can(n, c.cred, "x")) throw new FsError("EACCES", d); return n.c; }); let code = 0;
    for (const k of [...new Set([...X.keys(), ...Y.keys()])].sort()) {
      const [p, q] = [`${x.replace(/\/$/, "")}/${k}`, `${y.replace(/\/$/, "")}/${k}`]; if (o.$x?.some(g => globRe(g).test(k))) continue; if ((!X.has(k) || !Y.has(k)) && !o.N) { c.line(`Only in ${X.has(k) ? x : y}: ${k}`); code = Math.max(code, 1); continue; } const [s, t] = [is(p) ?? is(q), is(q) ?? is(p)];
      try {
        if (s === "d" && t === "d") { if (o.r) code = Math.max(code, await folders(p, q)); else c.line(`Common subdirectories: ${p} and ${q}`); }
        else if (KIND[s] && KIND[t] && s !== t) { c.line(`File ${p} is a ${KIND[s]} while file ${q} is a ${KIND[t]}`); code = Math.max(code, 1); } else if (s === "f" && t === "f") code = Math.max(code, await one(p, q, true));
      } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${e.path}: ${e.message}`); code = 2; }
    } return code;
  };
  const a = c.vfs.isDir(A, c.fo), b = c.vfs.isDir(Bf, c.fo);
  try {
    if (a !== b) { if (a) A += "/" + basename(Bf); else Bf += "/" + basename(A); } else if (a) return await folders(A, Bf);
    return await one(A, Bf);
  } catch (e) { if (e instanceof FsError) c.fail(`${e.path}: ${e.message}`, 2); throw e; }
}

/* ---------- archives ---------- */
const pack = (v, w, name) => { const out = [], go = (n, path) => { const { c: body, ...rest } = n; out.push({ path: path + (n.t === "d" ? "/" : ""), n: { ...rest, c: n.t === "d" ? null : n.dyn ? v.text(n) : body } }); if (n.t === "d") for (const k of [...n.c.keys()].sort()) go(n.c.get(k), (path === "." ? "." : path) + "/" + k); }; go(w.node, name); return out; };
const zipOf = f => /\.t?gz$/.test(f) ? "gz" : /\.t?bz2$|\.tbz$/.test(f) ? "bz2" : /\.t?xz$/.test(f) ? "xz" : null;
async function tar(c) {
  if (c.args[0] && c.args[0][0] !== "-") { // old style: tar czf x.tgz dir
    const set = c.args[0], rest = c.args.slice(1), out = []; for (const ch of set) out.push("-" + ch, ...("fCT".includes(ch) ? [rest.shift() ?? c.die("tar: Old option 'f' requires an argument.\nTry 'tar --help' or 'tar --usage' for more information.", 64)] : [])); c.args = [...out, ...rest];
  }
  const o = c.opt("cxtrzjJavf:C:pPhWOT:um", { "to-stdout": "O", "files-from": "T:", update: "u", create: "c", extract: "x", get: "x", list: "t", append: "r", gzip: "z", bzip2: "j", xz: "J", verbose: "v", file: "f:", directory: "C:", "preserve-permissions": "p", exclude: "e:", "strip-components": "s:", "absolute-names": "P", selinux: "$", acls: "$" }, { code: 64 });
  const die = m => c.die(`tar: ${m}\ntar: Error is not recoverable: exiting now`, 2), modes = ["c", "x", "t", "r", "u"].filter(k => o[k]), z = o.z ? "gz" : o.j ? "bz2" : o.J ? "xz" : null;
  if (modes.length !== 1) c.die(modes.length ? "tar: You may not specify more than one '-Acdtrux', '--delete' or  '--test-label' option\nTry 'tar --help' or 'tar --usage' for more information." : "tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.", 2);
  const pipe = !o.f || o.f === "-"; if (pipe && (o.c ? c.tty : c.stdin.tty)) die(`Refusing to ${o.c ? "write archive contents to" : "read archive contents from"} terminal (missing -f option?)`);
  const base = { ...c.fo, cwd: o.C ? joinPath(c.cwd, o.C) : c.cwd }; if (o.C && !c.vfs.isDir(o.C, c.fo)) die(`${o.C}: Cannot open: No such file or directory`);
  const li = e => { const n = e.n; return o.v && o.t ? `${modeStr(n)} ${c.sys.uname(n.u)}/${c.sys.gname(n.g)} ${String(n.t === "d" ? 0 : n.sz ?? bytes(n.c ?? "")).padStart(9)} ${new Date(n.mt).toISOString().slice(0, 16).replace("T", " ")} ${e.path}${n.t === "l" ? " -> " + n.to : ""}` : e.path; };
  if (o.T !== undefined) o._.push(...lines(o.T === "-" ? await c.stdin.readAll() : c.vfs.read(o.T, c.fo)).filter(Boolean)); if (o.u) o.r = true;
  if (o.c || o.r) {
    if (!o._.length) c.die("tar: Cowardly refusing to create an empty archive\nTry 'tar --help' or 'tar --usage' for more information.", 2);
    const entries = []; let code = 0, said = false;
    for (const p of o._) {
      let w; try { w = c.vfs.walk(p, base); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${p}: Cannot stat: ${e.message}`); code = 2; continue; }
      let name = p.replace(/\/+$/, "") || "/"; if (name[0] === "/" && !o.P) { if (!said) c.raw("tar: Removing leading `/' from member names\n"); said = true; name = name.replace(/^\/+/, ""); }
      for (const e of pack(c.vfs, w, name)) {
        if (o.$e?.some(x => globRe(x).test(e.path.replace(/\/$/, "")) || globRe(x).test(basename(e.path)) || e.path.startsWith(x.replace(/^\//, "") + "/"))) continue;
        const real = c.vfs.get(p[0] === "/" ? "/" + e.path : e.path, base); if (real && !c.vfs.can(real, c.cred, "r")) { c.err(`${e.path}: Cannot open: Permission denied`); code = 2; continue; }
        entries.push(e); if (o.v) (pipe ? s => c.raw(s + "\n") : s => c.line(s))(li(e));
      }
    }
    if (o.r) {   // more files for an archive that is there: -u takes only the newer ones
      if (z) c.die("tar: Cannot update compressed archives\ntar: Error is not recoverable: exiting now", 2); const was = pipe ? null : c.vfs.find(o.f, c.fo)?.node; if (was?.bin?.z) c.die("tar: Cannot update compressed archives\ntar: Error is not recoverable: exiting now", 2);
      if (was?.bin?.entries) { const news = o.u ? entries.filter(e => !was.bin.entries.some(x => x.path === e.path && x.n.mt >= e.n.mt)) : entries.slice(); entries.length = 0; entries.push(...was.bin.entries.filter(x => !news.some(e => e.path === x.path)), ...news); }
    }
    const size = Math.round((entries.reduce((a, e) => a + 512 + (e.n.sz ?? bytes(e.n.c ?? "")), 0) + 1024) / (z ? 3.4 : 1)); if (pipe) { c.out(seal({ kind: "tar", z, entries }, size)); if (code) c.raw("tar: Exiting with failure status due to previous errors\n"); return code; }
    const f = c.vfs.write(o.f, "", c.fo); c.vfs.space(c.vfs.walk(o.f, c.fo).mnt, size, o.f);
    f.bin = { kind: "tar", z, entries }; f.c = magic(f.bin); f.sz = size; if (code) c.raw("tar: Exiting with failure status due to previous errors\n"); return code;
  }
  const w = pipe ? { node: { bin: unseal(await c.stdin.readAll())?.bin } } : c.vfs.find(o.f, c.fo); if (!w) die(`${o.f}: Cannot open: No such file or directory`); if (!pipe && !c.vfs.can(w.node, c.cred, "r")) die(`${o.f}: Cannot open: Permission denied`);
  const b = w.node.bin; if (pipe && b?.kind === "tar" && b.z && !z) die(`Archive is compressed. Use -${{ gz: "z", bz2: "j", xz: "J" }[b.z]} option`); if (b?.kind !== "tar") c.die("tar: This does not look like a tar archive\ntar: Exiting with failure status due to previous errors", 2);
  if (z && b.z !== z) c.die(`\n${{ gz: "gzip", bz2: "bzip2", xz: "xz" }[z]}: stdin: not in ${{ gz: "gzip", bz2: "bzip2", xz: "xz" }[z]} format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now`, 2);
  const want = o._.map(x => x.replace(/\/$/, "")), pick = b.entries.filter(e => !want.length || want.some(x => e.path === x || e.path === x + "/" || e.path.startsWith(x + "/"))); let code = 0;
  for (const x of want) if (!pick.some(e => e.path.replace(/\/$/, "") === x || e.path.startsWith(x + "/"))) { c.err(`${x}: Not found in archive`); code = 2; }
  for (const e of pick) {
    if (o.t) { c.line(li(e)); continue; } if (o.v) (o.O ? c.raw(e.path + "\n") : c.line(e.path)); if (o.O) { if (e.n.t === "f") c.out(e.n.c ?? ""); continue; }
    let path = e.path.replace(/\/$/, ""); if (o.s) path = path.split("/").slice(+o.s).join("/"); if (!path) continue;
    try {
      if (e.n.t === "d") { if (!c.vfs.isDir(path, base)) c.vfs.mkdirp(path, base); } else {
        if (path.includes("/")) c.vfs.mkdirp(dirname(path), base);
        if (c.vfs.find(path, { ...base, follow: false })) c.vfs.unlink(path, base);
        if (e.n.t === "l") { c.vfs.symlink(e.n.to, path, base); continue; }
        const f = c.vfs.create(path, "", base); if (e.n.sz) c.vfs.space(c.vfs.walk(path, base).mnt, e.n.sz, path); f.c = e.n.c; for (const k of ["sz", "x", "bin"]) if (e.n[k] !== undefined) f[k] = structuredClone(e.n[k]);
      }
      const f = c.vfs.get(path, base); f.m = c.root || o.p ? e.n.m : e.n.m & 0o777 & ~c.sh.mask; f.mt = e.n.mt; if (c.root) { f.u = e.n.u; f.g = e.n.g; }
    } catch (x) { if (!(x instanceof FsError)) throw x; c.err(`${path}: Cannot open: ${x.message}`); code = 2; }
  }
  if (code) c.raw("tar: Exiting with failure status due to previous errors\n"); return code;
}
/** Three packers that work the same way: [tool, kind, ending]. */
const packer = c => /^(bzip2|bunzip2|bzcat)$/.test(c.name) ? ["bzip2", "bz2", ".bz2"] : /^(xz|unxz|xzcat)$/.test(c.name) ? ["xz", "xz", ".xz"] : ["gzip", "gz", ".gz"];
const TTY = T => `${T}: compressed data not written to a terminal. Use -f to force compression.\nFor help, type: ${T} -h`, NOTTY = T => `${T}: compressed data not read from a terminal. Use -f to force decompression.\nFor help, type: ${T} -h`, isZ = (b, Z) => b && (b.z ?? (b.kind === "gz" ? "gz" : null)) === Z, small = n => Math.max(24, Math.round(n / 8));
/** Room for the result: an old file of that name goes first, but only with -f or after a yes. */
const room = async (c, o, T, path) => {
  if (!c.vfs.find(path, { ...c.fo, follow: false })) return true;
  if (!o.f) {
    if (T !== "gzip") { c.raw(T === "xz" ? `xz: ${path}: File exists\n` : `bzip2: Output file ${path} already exists.\n`); return false; }
    if (!c.stdin.tty || !/^y/i.test(await c.ask(`gzip: ${path} already exists; do you wish to overwrite (y or n)? `) ?? "")) { c.raw(c.stdin.tty ? "\tnot overwritten\n" : `gzip: ${path} already exists;\tnot overwritten\n`); return false; }
  }
  c.vfs.unlink(path, c.fo); return true;
};
async function gzip(c) {
  const o = c.opt("dkvfr19ctlnN", { decompress: "d", keep: "k", verbose: "v", force: "f", stdout: "c", best: "9", fast: "1", test: "t", list: "l", recursive: "r", name: "N", "no-name": "n" }), [T, Z, E] = packer(c), un = o.d || o.t || /^(gunzip|bunzip2|unxz)$/.test(c.name); if (o.r) { const all = p => { const n = c.vfs.get(p, c.fo); return n?.t === "d" ? [...n.c.keys()].flatMap(k => all(`${p.replace(/\/$/, "")}/${k}`)) : p.endsWith(E) === !!un ? [p] : []; }; o._ = o._.flatMap(all); if (!o._.length) return 0; } if (un) return gunzip(c, o); let code = 0;
  if (o.l) { const L = []; for (const p of o._) { const n = (c.vfs.find(p, c.fo) ?? c.vfs.find(p + E, c.fo))?.node, b = n?.bin; if (!n) { c.err(`${p}: No such file or directory`); code = 1; } else if (!isZ(b, Z)) { c.err(`${p}: not in ${T} format`); code = 1; } else { const was = b.sz ?? (b.kind === "tar" ? Math.round(n.sz * 3.4) : bytes(b.c ?? "")); L.push(`${String(n.sz).padStart(19)} ${String(was).padStart(19)} ${((1 - n.sz / Math.max(1, was)) * 100).toFixed(1).padStart(5)}% ${p.replace(/\.gz$/, "").replace(/\.tgz$/, ".tar")}`); } } if (L.length) c.line(["         compressed        uncompressed  ratio uncompressed_name", ...L].join("\n")); return code; }
  if (!o._.length || o._[0] === "-") { if (c.tty) c.die(TTY(T)); const t = await c.stdin.readAll(), box = unseal(t); c.out(box ? seal({ ...box.bin, z: Z }, Math.round(box.sz / 3.4)) : seal({ kind: "gz", z: Z, name: "", c: t }, small(bytes(t)))); return 0; }
  if (o.c && c.tty) c.die(TTY(T));
  for (const p of o._) {
    let w; try { w = c.vfs.walk(p, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${p}: ${e.message}`); code = 1; continue; } const n = w.node;
    if (n.t === "d") { c.err(`${p} is a directory -- ignored`); code = 2; continue; } if (p.endsWith(E)) { c.err(`${p} already has ${E} suffix -- unchanged`); code = 2; continue; }
    const was = c.vfs.size(n); if (o.c) { if (!c.vfs.can(n, c.cred, "r")) { c.err(`${p}: Permission denied`); code = 1; continue; } c.out(n.bin?.kind === "tar" ? seal({ ...n.bin, z: Z }, Math.round(was / 3.4)) : seal({ kind: "gz", z: Z, name: basename(p), c: c.vfs.text(n), sz: n.sz }, small(was))); continue; }
    if (!(await room(c, o, T, p + E))) { code = T === "gzip" ? 2 : 1; continue; } const f = c.vfs.create(p + E, "", c.fo); f.c = "\x1f\x8b\x08\0"; f.sz = small(was); f.m = n.m; f.mt = n.mt; if (c.root) { f.u = n.u; f.g = n.g; }
    f.bin = n.bin?.kind === "tar" ? { ...n.bin, z: Z } : { kind: "gz", z: Z, name: basename(p), c: c.vfs.text(n), sz: n.sz }; if (!o.k) c.vfs.unlink(p, c.fo); if (o.v) c.raw(`${p}:\t ${(100 - f.sz / Math.max(1, was) * 100).toFixed(1)}% -- replaced with ${p}${E}\n`);
  }
  return code;
}
/** The unpacked contents, for the screen or for a pipe. */
const pour = (c, b, sz) => c.out(b.kind === "tar" ? c.tty ? "" : seal({ ...b, z: null }, Math.round(sz * 3.4)) : b.c ?? "");
async function gunzip(c, o) {
  let code = 0; const [T, Z, E] = packer(c); if (!o._.length || o._[0] === "-") { if (c.stdin.tty) c.die(NOTTY(T)); const x = unseal(await c.stdin.readAll()); if (!isZ(x?.bin, Z)) c.die(`\n${T}: stdin: not in ${T} format`); if (!o.t) pour(c, x.bin, x.sz); return 0; }
  for (let p of o._) {
    if (!c.vfs.find(p, c.fo) && c.vfs.find(p + E, c.fo)) p += E; const w = c.vfs.find(p, c.fo); if (!w) { c.err(`${p}: No such file or directory`); code = 1; continue; }
    if (!p.endsWith(E) && !(Z === "gz" && p.endsWith(".tgz"))) { c.err(`${p}: unknown suffix -- ignored`); code = 2; continue; } const b = w.node.bin; if (!isZ(b, Z)) { c.err(`${p}: not in ${T} format`); code = 1; continue; }
    if (o.t) continue; if (o.c) { pour(c, b, w.node.sz); continue; }
    const to = p.endsWith(".tgz") ? p.replace(/\.tgz$/, ".tar") : p.slice(0, -E.length); if (!(await room(c, o, T, to))) { code = T === "gzip" ? 2 : 1; continue; } const f = c.vfs.create(to, "", c.fo); if (b.kind === "tar") { f.c = "\x01tar"; f.bin = { ...b, z: null }; f.sz = Math.round(w.node.sz * 3.4); } else { f.c = b.c; if (b.sz) f.sz = b.sz; } f.m = w.node.m; f.mt = w.node.mt; if (!o.k) c.vfs.unlink(p, c.fo);
  }
  return code;
}
/** zless: read a .gz page by page. */
const zless = async c => { const t = c.args.filter(a => a[0] !== "-").map(p => { const n = c.vfs.walk(p, c.fo).node; return n.bin?.kind === "gz" ? n.bin.c : c.vfs.text(n); }).join(""); if (c.tty) await c.con.page(t, c.args.at(-1)); else c.out(t); return 0; };
const zcat = async c => {
  let code = 0; const [T, Z, E] = packer(c), A = c.args.filter(a => a === "-" || a[0] !== "-"); if (!A.length) { if (c.stdin.tty) c.die(NOTTY(T)); A.push("-"); }
  for (const p of A) { const x = p === "-" ? unseal(await c.stdin.readAll()) : null, n = p === "-" ? { bin: x?.bin, sz: x?.sz } : (c.vfs.find(p, c.fo) ?? c.vfs.find(p + E, c.fo) ?? c.vfs.walk(p, c.fo)).node; if (n.t && !c.vfs.can(n, c.cred, "r")) { c.raw(`${T}: ${p}: Permission denied\n`); code = 1; continue; } const b = n.bin; if (isZ(b, Z)) pour(c, b, n.sz); else { c.raw(`\n${T}: ${p === "-" ? "stdin" : p}: not in ${T} format\n`); code = 1; } } return code;
};
function strings(c) { const o = c.opt("an:", { all: "a", bytes: "n:" }), least = +(o.n ?? 4); if (!(least > 0)) c.fail(`invalid minimum string length ${o.n}`); for (const p of o._) { const n = c.vfs.walk(p, c.fo).node; if (!c.vfs.can(n, c.cred, "r")) c.fail(`'${p}': Permission denied`); c.out((n.x ? `/lib64/ld-linux-x86-64.so.2\nlibc.so.6\n${n.x}\nUsage: %s [OPTION]...\nGCC: (GNU) 11.5.0\n` : "") + (c.vfs.text(n).match(new RegExp(`[\\x20-\\x7e\\t]{${least},}`, "g")) ?? []).filter(s => !s.startsWith("ELF")).join("\n") + "\n"); } }

export default {
  ls, cat, tac, mkdir, rmdir, touch, cp, install, mv, rm, ln, readlink, realpath, stat, file, tree, find, which, whereis, du, df, dd, tee, truncate, sha256sum, diff, tar, gzip, gunzip: gzip, zcat, zless, bzip2: gzip, bunzip2: gzip, bzcat: zcat, xz: gzip, unxz: gzip, xzcat: zcat, strings,
  basename: c => { const o = c.opt("as:", { suffix: "s:", multiple: "a" }); if (!o._.length) c.usage("missing operand"); const cut = (n, s) => s && n !== s && n.endsWith(s) ? n.slice(0, -s.length) : n; if (o.a || o.s) o._.forEach(p => c.line(cut(basename(p), o.s))); else c.line(cut(basename(o._[0]), o._[1])); },
  dirname: c => { if (!c.args.length) c.usage("missing operand"); c.args.forEach(p => c.line(dirname(p))); }
};
export { CmdError, esc };
