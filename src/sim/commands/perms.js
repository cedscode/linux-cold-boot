/** Ownership, permission bits, ACLs and file attributes. */
import { FsError, basename } from "../vfs.js";

/** Work out new mode bits from "755", "u+x,go-w" or "a=rX". Returns null when the spec is not valid. */
export function modeBits(spec, cur, isDir = false, mask = 0o022) {
  if (/^[0-7]{1,5}$/.test(spec)) { const v = parseInt(spec, 8); if (v > 0o7777) return null; return isDir && spec.length < 5 ? v | (cur & 0o6000) : v; }
  let m = cur;
  for (const part of spec.split(",")) {
    const x = /^([ugoa]*)((?:[-+=](?:[rwxXst]*|[ugo]))+)$/.exec(part); if (!x) return null;
    const who = x[1] || "a", bare = !x[1];
    for (const [, op, perm] of x[2].matchAll(/([-+=])([rwxXst]*|[ugo])/g)) {
      let set = 0, clear = 0;
      for (const w of who === "a" || who.includes("a") ? "ugo" : who) {
        const sh = { u: 6, g: 3, o: 0 }[w]; let b = 0;
        if (/^[ugo]$/.test(perm)) b = (m >> { u: 6, g: 3, o: 0 }[perm]) & 7;
        else for (const p of perm) b |= { r: 4, w: 2, x: 1, X: isDir || cur & 0o111 ? 1 : 0 }[p] ?? 0;
        if (bare) b &= ~(mask >> sh) & 7;
        set |= b << sh; clear |= 7 << sh;
        if (perm.includes("s")) set |= w === "u" ? 0o4000 : w === "g" ? 0o2000 : 0;
        if (w === "u" && op === "=" && !isDir) clear |= 0o4000; if (w === "g" && op === "=" && !isDir) clear |= 0o2000;
      }
      if (perm.includes("t") && (who.includes("a") || who.includes("o") || bare)) set |= 0o1000;
      m = op === "+" ? m | set : op === "-" ? m & ~set : (m & ~clear) | set;
    }
  }
  return m;
}
/** Run fn on each operand, going down into directories when asked. */
export function eachFile(c, files, deep, fn, { follow = true } = {}) {
  let code = 0;
  const go = (n, show, path) => {
    try { if (fn(n, show, path) === false) code = 1; } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`${c.doing ?? ""}'${show}': ${e.message}`); code = 1; }
    if (deep && n.t === "d") {
      if (!c.vfs.can(n, c.cred, "r") || !c.vfs.can(n, c.cred, "x")) { c.err(`cannot read directory '${show}': Permission denied`); code = 1; return; }
      for (const k of [...n.c.keys()].sort()) { const x = n.c.get(k), m = x.t === "d" && c.vfs.crossing(x); if (x.t !== "l" || c.links) go(m ? m.root : x, (show.endsWith("/") ? show : show + "/") + k, (path === "/" ? "" : path) + "/" + k); }
    }
  };
  for (const f of files) {
    let w; try { w = c.vfs.walk(f, { ...c.fo, follow }); } catch (e) { if (!(e instanceof FsError)) throw e; c.err(`cannot access '${f}': ${e.message}`); code = 1; continue; }
    go(w.node, f, w.path);
  }
  return code;
}
const mine = (c, n) => c.root || n.u === c.cred.uid;
const frozen = n => n.attr?.includes("i") || n.attr?.includes("a");
const oct = m => (m & 0o7777).toString(8).padStart(4, "0");
const rwx = b => (b & 4 ? "r" : "-") + (b & 2 ? "w" : "-") + (b & 1 ? "x" : "-");
const sym = m => rwx(m >> 6) + rwx(m >> 3) + rwx(m);

function chmod(c) {
  let mode = null, ref = null; const o = {}, files = [];
  for (const a of c.args) {
    if (/^-[Rvcf]+$/.test(a)) for (const x of a.slice(1)) o[x] = true;
    else if (a === "--recursive") o.R = true; else if (a === "--verbose") o.v = true; else if (a === "--changes") o.c = true;
    else if (a.startsWith("--reference=")) { ref = c.vfs.walk(a.slice(12), c.fo).node.m & 0o7777; mode = ""; }
    else if (a.startsWith("--")) c.usage(`unrecognized option '${a}'`);
    else if (mode === null) mode = a; else files.push(a);
  }
  if (mode === null) c.usage("missing operand");
  if (ref === null && modeBits(mode, 0) === null) c.usage(`invalid mode: ‘${mode}’`);
  if (!files.length) c.usage(`missing operand after ‘${mode}’`);
  return eachFile(c, files, o.R, (n, show) => {
    if (!mine(c, n) || frozen(n)) { c.err(`changing permissions of '${show}': Operation not permitted`); return false; }
    const was = n.m & 0o7777, now = ref ?? modeBits(mode, was, n.t === "d", c.sh.mask); n.m = now;
    if (o.v || (o.c && was !== now)) c.line(was === now ? `mode of '${show}' retained as ${oct(now)} (${sym(now)})` : `mode of '${show}' changed from ${oct(was)} (${sym(was)}) to ${oct(now)} (${sym(now)})`);
  });
}
function chown(c) {
  const grp = c.name === "chgrp", o = c.opt("RvhcfHLP", { recursive: "R", verbose: "v", changes: "c", "no-dereference": "h", reference: "r:" }), s = c.sys;
  const spec = o.r ? "" : o._.shift(); if (spec === undefined) c.usage("missing operand"); if (!o._.length) c.usage(`missing operand after ‘${spec}’`);
  let [u, g] = grp ? [null, spec] : /[:.]/.test(spec) && !s.user(spec) ? spec.split(/[:.](.*)/s).slice(0, 2) : [spec, null], uid = null, gid = null;
  if (o.r) { const n = c.vfs.walk(o.r, c.fo).node; uid = grp ? null : n.u; gid = n.g; }
  else {
    if (u) { const x = s.user(u); if (!x && !/^\d+$/.test(u)) c.fail(`invalid user: ‘${spec}’`); uid = x ? x.uid : +u; if (g === "") gid = x?.gid ?? null; }
    if (g) { const x = s.group(g); if (!x && !/^\d+$/.test(g)) c.fail(`invalid group: ‘${spec}’`); gid = x ? x.gid : +g; }
  }
  return eachFile(c, o._, o.R, (n, show) => {
    const ok = c.root || (n.u === c.cred.uid && (uid === null || uid === n.u) && (gid === null || c.cred.groups.includes(gid)));
    if (!ok || frozen(n)) { c.err(`changing ${grp ? "group" : "ownership"} of '${show}': Operation not permitted`); return false; }
    const was = `${s.uname(n.u)}:${s.gname(n.g)}`; if (uid !== null) n.u = uid; if (gid !== null) n.g = gid;
    if (n.t === "f") { n.m &= ~0o4000; if (n.m & 0o010) n.m &= ~0o2000; }
    if (o.v) c.line(`${grp ? "group" : "ownership"} of '${show}' changed from ${grp ? was.split(":")[1] : was} to ${grp ? s.gname(n.g) : `${s.uname(n.u)}:${s.gname(n.g)}`}`);
  }, { follow: !o.h });
}

/* ---------- ACLs ---------- */
const bits = p => { if (/^[0-7]$/.test(p)) return +p; if (!/^[rwxX-]*$/.test(p)) return null; let b = 0; for (const x of p) b |= { r: 4, w: 2, x: 1, X: 1 }[x] ?? 0; return b; };
function getfacl(c) {
  const o = c.opt("cadRpnt", { "omit-header": "c", access: "a", default: "d", recursive: "R", "absolute-names": "p" }), s = c.sys; if (!o._.length) c.die("Usage: getfacl [-aceEsRLPtpndvh] file ...", 2);
  let stripped = false;
  return eachFile(c, o._, o.R, (n, show) => {
    let f = show; if (f[0] === "/" && !o.p) { if (!stripped) c.raw("getfacl: Removing leading '/' from absolute path names\n"); stripped = true; f = f.slice(1); }
    if (!o.c) c.line(`# file: ${f}\n# owner: ${s.uname(n.u)}\n# group: ${s.gname(n.g)}`);
    if (!o.c && n.m & 0o7000) c.line(`# flags: ${n.m & 0o4000 ? "s" : "-"}${n.m & 0o2000 ? "s" : "-"}${n.m & 0o1000 ? "t" : "-"}`);
    const mask = (n.m >> 3) & 7, eff = (l, b) => n.acl && (b & mask) !== b ? `${l.padEnd(24)}\t#effective:${rwx(b & mask)}` : l;
    if (!o.d) {
      c.line(`user::${rwx(n.m >> 6)}`); for (const [u, b] of Object.entries(n.acl?.u ?? {})) c.line(eff(`user:${s.uname(+u)}:${rwx(b)}`, b));
      c.line(n.acl ? eff(`group::${rwx(n.acl.own)}`, n.acl.own) : `group::${rwx(mask)}`); for (const [g, b] of Object.entries(n.acl?.g ?? {})) c.line(eff(`group:${s.gname(+g)}:${rwx(b)}`, b));
      if (n.acl) c.line(`mask::${rwx(mask)}`); c.line(`other::${rwx(n.m)}`);
    }
    if (n.dacl) { const d = n.dacl; c.line(`default:user::${rwx(d.usr ?? n.m >> 6)}`); for (const [u, b] of Object.entries(d.u)) c.line(`default:user:${s.uname(+u)}:${rwx(b)}`); c.line(`default:group::${rwx(d.own)}`); for (const [g, b] of Object.entries(d.g)) c.line(`default:group:${s.gname(+g)}:${rwx(b)}`); c.line(`default:mask::${rwx(d.mask ?? 7)}`); c.line(`default:other::${rwx(d.oth ?? 0)}`); }
    c.line();
  });
}
function setfacl(c) {
  const ops = [], files = []; let deep = false, dflt = false; const a = c.args.slice(), s = c.sys;
  while (a.length) {
    const x = a.shift(); if (!/^-./.test(x)) { files.push(x); continue; }
    if (x === "--recursive") { deep = true; continue; } if (x === "--remove-all") { ops.push(["b"]); continue; } if (x === "--default") { dflt = true; continue; } if (x === "--modify") { ops.push(["m", a.shift()]); continue; } if (/^--(set|modify|remove)(=|$)/.test(x) && x !== "--remove") { const [, k, v0] = /^--(\w+)=?(.*)$/s.exec(x), v = v0 || a.shift() || ""; if (k === "set") { if (!["u", "g", "o"].every(t => new RegExp(`(^|,)${t}[a-z]*::`).test(v))) c.die(`setfacl: Malformed access ACL \`${v}': Missing or wrong entry at entry 1`, 1); ops.push(["b"]); } ops.push([k === "remove" ? "x" : "m", v]); continue; } if (x === "--remove") { ops.push(["x", a.shift()]); continue; }
    if (x.startsWith("--")) c.die(`setfacl: unrecognized option '${x.split("=")[0]}'\nTry \`setfacl --help' for more information.`, 2);
    for (let i = 1; i < x.length; i++) { const k = x[i]; if (k === "R") deep = true; else if (k === "d") dflt = true; else if (k === "b" || k === "k") ops.push([k]); else if (k === "m" || k === "x") { const v = x.slice(i + 1) || a.shift(); if (v === undefined) c.die(`setfacl: option requires an argument -- '${k}'\nTry \`setfacl --help' for more information.`, 2); ops.push([k, v]); break; } else c.die(`setfacl: invalid option -- '${k}'\nTry \`setfacl --help' for more information.`, 2); }
  }
  if (!ops.length || !files.length) c.die("Usage: setfacl [-bkndRLP] { -m|-M|-x|-X ... } file ...\nTry `setfacl --help' for more information.", 2);
  const plan = ops.flatMap(([op, v]) => op === "b" || op === "k" ? [{ op }] : v.split(",").map(e => {
    const bad = () => c.die(`setfacl: Option -${op}: Invalid argument near character ${Math.max(1, v.indexOf(e) + e.lastIndexOf(":") + 2)}`, 2);
    let p = e.split(":"), d = dflt; if (/^d(efault)?$/.test(p[0])) { d = true; p = p.slice(1); }
    if (p.length === 2 && op === "m" && /^(o|other|m|mask)$/.test(p[0])) p = [p[0], "", p[1]]; if (!/^(u|user|g|group|o|other|m|mask)$/.test(p[0])) bad();
    const kind = p[0][0], perm = op === "m" ? bits(p[2] ?? "?") : 0; if (perm === null) bad(); let id = null;
    if (p[1]) { const w = kind === "u" ? s.user(p[1])?.uid : s.group(p[1])?.gid; id = w ?? (/^\d+$/.test(p[1]) ? +p[1] : c.die(`setfacl: Option -${op}: Invalid argument near character ${v.indexOf(p[1]) + 1}`, 2)); }
    return { op, d, kind, id, perm, X: /X/.test(p[2] ?? "") };
  }));
  return eachFile(c, files, deep, (n, show) => {
    if (!mine(c, n) || frozen(n)) { c.err(`${show}: Operation not permitted`); return false; }
    let masked = false, touched = false, dTouched = false, dMasked = false;
    for (const e of plan) {
      if (e.op === "b") { if (n.acl) { n.m = (n.m & ~0o070) | (n.acl.own << 3); delete n.acl; } delete n.dacl; continue; } if (e.op === "k") { delete n.dacl; continue; }
      const perm = e.X && n.t !== "d" && !(n.m & 0o111) ? e.perm & 6 : e.perm;
      if (e.d) {
        if (n.t !== "d") { if (deep) continue; c.err(`${show}: Only directories can have default ACLs`); return false; }
        const D = n.dacl ??= { u: {}, g: {}, own: (n.acl?.own ?? n.m >> 3) & 7, usr: (n.m >> 6) & 7, oth: n.m & 7 }; dTouched = true;
        if (e.kind === "m") { D.mask = perm; dMasked = true; } else if (e.kind === "o") D.oth = perm; else if (e.id === null) { if (e.kind === "u") D.usr = perm; else D.own = perm; } else if (e.op === "x") delete D[e.kind][e.id]; else D[e.kind][e.id] = perm; continue;
      }
      touched = true;
      if (e.kind === "o") n.m = (n.m & ~7) | perm; else if (e.kind === "u" && e.id === null) n.m = (n.m & ~0o700) | (perm << 6);
      else if (e.kind === "g" && e.id === null) { if (n.acl) n.acl.own = perm; else n.m = (n.m & ~0o070) | (perm << 3); }
      else { n.acl ??= { u: {}, g: {}, own: (n.m >> 3) & 7 }; if (e.kind === "m") { n.m = (n.m & ~0o070) | (perm << 3); masked = true; } else if (e.op === "x") delete n.acl[e.kind][e.id]; else n.acl[e.kind][e.id] = perm; }
    }
    if (touched && n.acl) { const all = [...Object.values(n.acl.u), ...Object.values(n.acl.g)]; if (!masked) n.m = (n.m & ~0o070) | (all.reduce((x, y) => x | y, n.acl.own) << 3); }
    if (dTouched && !dMasked) n.dacl.mask = [...Object.values(n.dacl.u), ...Object.values(n.dacl.g)].reduce((x, y) => x | y, n.dacl.own);
  });
}

/* ---------- attributes ---------- */
const flags = n => "----" + (n.attr?.includes("i") ? "i" : "-") + (n.attr?.includes("a") ? "a" : "-") + "-".repeat(16);
function lsattr(c) {
  const o = c.opt("dRa"); let code = 0;
  for (const p of o._.length ? o._ : ["."]) {
    const w = c.vfs.find(p, c.fo); if (!w) { c.raw(`lsattr: No such file or directory while trying to stat ${p}\n`); code = 1; continue; }
    if (w.node.t !== "d" || o.d) { c.line(`${flags(w.node)} ${p}`); continue; }
    const go = (n, show) => { for (const [k, x] of [...n.c].sort((a, b) => a[0] < b[0] ? -1 : 1)) { if (k[0] === "." && !o.a) continue; if (x.t === "f" || x.t === "d") c.line(`${flags(x)} ${show}/${k}`); if (o.R && x.t === "d") { c.line(`\n${show}/${k}:`); go(x, `${show}/${k}`); c.line(); } } }; go(w.node, p.replace(/(.)\/$/, "$1"));
  }
  return code;
}
function chattr(c) {
  const ops = c.args.filter(a => /^[-+=][ia]+$/.test(a)), deep = c.args.includes("-R"), files = c.args.filter(a => !/^[-+=]/.test(a)); let code = 0;
  const odd = c.args.find(a => /^[-+=]/.test(a) && !ops.includes(a) && a !== "-R" && a !== "-V"); if (odd || !ops.length || !files.length) c.die(odd ? `chattr: this training machine only knows the i (immutable) and a (append-only) attributes` : "Usage: chattr [-pRVf] [-+=aAcCdDeijPsStTuFx] [-v version] files...");
  const set = (n, show) => {
    if (!c.root) { c.raw(`chattr: Operation not permitted while setting flags on ${show}\n`); code = 1; return; }
    let s = new Set(n.attr ?? ""); for (const op of ops) { if (op[0] === "=") s = new Set(); for (const k of op.slice(1)) if (op[0] === "-") s.delete(k); else s.add(k); }
    if (s.size) n.attr = [...s].join(""); else delete n.attr;
    if (deep && n.t === "d") for (const [k, x] of n.c) set(x, show + "/" + k);
  };
  for (const f of files) { const w = c.vfs.find(f, c.fo); if (!w) { c.raw(`chattr: No such file or directory while trying to stat ${f}\n`); code = 1; } else set(w.node, f); }
  return code;
}

export function umask(c) {
  const o = c.args.filter(a => !/^-[Sp]$/.test(a)), S = c.args.includes("-S"), m = c.sh.mask;
  if (!o.length) { c.line(S ? ["u", "g", "o"].map((w, i) => `${w}=${rwx(~(m >> (6 - i * 3)) & 7).replace(/-/g, "")}`).join(",") : m.toString(8).padStart(4, "0")); return 0; }
  if (/^[0-7]{1,4}$/.test(o[0])) c.sh.mask = parseInt(o[0], 8) & 0o777;
  else { const v = modeBits(o[0], ~m & 0o777, false, 0); if (v === null) c.fail(`${o[0]}: ${/^\d/.test(o[0]) ? "octal number out of range" : "invalid symbolic mode operator"}`); c.sh.mask = ~v & 0o777; }
  return 0;
}
export default { chmod, chown, chgrp: chown, getfacl, setfacl, lsattr, chattr };
export { basename };
