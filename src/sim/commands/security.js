/** SELinux and the audit log. */
import { FsError } from "../vfs.js";
import { BOOLEANS, PORTS, defaultLabel, policyList } from "../selinux.js";
import { hms, ymd } from "../util.js";

const cap = m => m[0].toUpperCase() + m.slice(1).toLowerCase();
const ctx = type => `system_u:object_r:${type}:s0`;
/** Every type the policy knows, so typos are caught like semanage does. */
const types = sys => new Set([...policyList().map(p => p.type), ...sys.s.se.fcontext.map(f => f.type), "user_tmp_t", "httpd_sys_rw_content_t", "httpd_sys_htaccess_t", "public_content_t", "public_content_rw_t", "samba_share_t", "nfs_t", "container_file_t", "httpd_user_content_t", "httpd_cache_t", "httpd_unit_file_t", "httpd_var_run_t", "httpd_tmp_t", "httpd_suexec_exec_t", "init_exec_t", "initrc_exec_t", "sysctl_t", "swapfile_t"]);

const getenforce = c => { if (c.args.length) c.die("usage:  getenforce"); return c.line(c.sys.s.se.mode); };
function setenforce(c) {
  const v = c.args[0], S = c.sys.s.se; if (c.args.length !== 1 || !/^(0|1|enforcing|permissive)$/i.test(v)) c.die("usage:  setenforce [ Enforcing | Permissive | 1 | 0 ]");
  if (S.mode === "Disabled") c.die("setenforce: SELinux is disabled"); if (!c.root) c.die("setenforce:  security_setenforce() failed:  Permission denied");
  S.mode = v === "0" ? "Permissive" : v === "1" ? "Enforcing" : cap(v); c.sys.s.audit.push({ t: c.sys.now, comm: "setenforce", line: `type=MAC_STATUS msg=audit(${(c.sys.now / 1000).toFixed(3)}:${++S.serial}): enforcing=${+(S.mode === "Enforcing")}` }); return 0;
}
function sestatus(c) {
  const S = c.sys.s.se, conf = /^SELINUX=(\w+)/m.exec(c.vfs.cat("/etc/selinux/config"))?.[1] ?? "enforcing"; if (S.mode === "Disabled") { c.line("SELinux status:                 disabled"); return 0; }
  c.line(`SELinux status:                 enabled\nSELinuxfs mount:                /sys/fs/selinux\nSELinux root directory:         /etc/selinux\nLoaded policy name:             targeted\nCurrent mode:                   ${S.mode.toLowerCase()}\nMode from config file:          ${conf}\nPolicy MLS status:              enabled\nPolicy deny_unknown status:     allowed\nMemory protection checking:     actual (secure)\nMax kernel policy version:      33`);
  if (c.args.includes("-b")) { c.line("\nPolicy booleans:"); for (const [k, v] of Object.entries(S.bools)) c.line(`${k.padEnd(44)}${v}`); } return 0;
}

/* ---------- labels ---------- */
/** Walk the given paths, following the command's -R flag. */
function* targets(c, paths, deep, onErr) {
  for (const p of paths) {
    let w; try { w = c.vfs.walk(p, { ...c.fo, follow: false }); } catch (e) { if (!(e instanceof FsError)) throw e; onErr(p, e); continue; }
    const node = w.node; if (deep && node.t === "d") yield* c.vfs.tree(node, w.path, 0, {}); else yield { node, path: w.path };
  }
}
function restorecon(c) {
  const o = c.opt("RrvnFiImpDx", { recursive: "r" }, { code: 255 }); if (!o._.length) c.die("usage:  restorecon [-iIDFmnprRv0xT] [-e excludedir] pathname...", 255); if (c.sys.s.se.mode === "Disabled") return 0; let code = 0;
  for (const { node, path } of targets(c, o._, o.R || o.r, (p, e) => { c.raw(`restorecon: lstat(${p}) failed: ${e.message}\n`); code = 255; })) {
    const want = defaultLabel(c.sys, path); if (node.se === want || /^\/(proc|sys)(\/|$)/.test(path)) continue; if (!c.root && node.u !== c.cred.uid) { c.raw(`restorecon: Could not set context for ${path}:  Operation not permitted\n`); code = 255; continue; }
    if (o.v || (o.n && !o.v)) c.line(`${o.n ? "Would relabel" : "Relabeled"} ${path} from ${ctx(node.se).replace("system_u", node.u >= 1000 ? "unconfined_u" : "system_u")} to ${ctx(want).replace("system_u", node.u >= 1000 ? "unconfined_u" : "system_u")}`); if (!o.n) node.se = want;
  } return code;
}
function chcon(c) {
  const o = c.opt("t:Ru:r:l:vhHLP", { type: "t:", recursive: "R", reference: "F:", user: "u:", role: "r:", range: "l:", verbose: "v", "no-dereference": "h" }); let type = o.t; const f = o._.slice();
  if (o.F) type = (c.vfs.find(o.F, c.fo) ?? c.fail(`failed to get security context of '${o.F}': No such file or directory`)).node.se; else if (!type && !o.u && !o.r && !o.l) { const s = f.shift(); if (!s) c.usage("missing operand"); type = s.split(":")[2]; if (!type) c.fail(`invalid context: '${s}'`); } if (!f.length) c.usage(`missing operand${type ? ` after '${type}'` : ""}`); let code = 0;
  for (const { node, path } of targets(c, f, o.R, (p, e) => { c.err(`cannot access '${p}': ${e.message}`); code = 1; })) {
    if (!c.root && node.u !== c.cred.uid) { c.err(`failed to change context of '${path}' to '${ctx(type)}': Operation not permitted`); code = 1; continue; } if (type && !types(c.sys).has(type)) { c.err(`failed to change context of '${path}' to '${ctx(type)}': Invalid argument`); code = 1; continue; }
    if (o.v) c.line(`changing security context of '${path}'`); if (type) node.se = type;
  } return code;
}

/* ---------- semanage ---------- */
function semanage(c) {
  const [what, ...rest] = c.args, S = c.sys.s.se, U = m => c.die(`usage: semanage ${what && ["fcontext", "port", "boolean"].includes(what) ? what : ""} [-h] ...\nsemanage: error: ${m}`.replace("  ", " "), 2); if (!what || what === "-h") c.die("usage: semanage [-h] {import,export,login,user,port,ibpkey,ibendport,interface,module,node,fcontext,boolean,permissive,dontaudit} ...", 2); if (!["fcontext", "port", "boolean", "login", "user", "permissive", "module"].includes(what)) U(`argument subcommand: invalid choice: '${what}'`); if (!["fcontext", "port", "boolean"].includes(what)) c.die(`semanage ${what}: not simulated here. This machine knows fcontext, port and boolean.`);
  c.args = rest; const o = c.opt("adlmCDnt:p:s:r:f:1:0Ne:", { add: "a", delete: "d", list: "l", modify: "m", locallist: "C", deleteall: "D", noheading: "n", type: "t:", proto: "p:", on: "1", off: "0", extract: "E", ftype: "f:", seuser: "s:", equal: "e:" }, { code: 2 }); if (o["1"] && typeof o["1"] === "string") { o._.unshift(o["1"]); o["1"] = true; } if (!c.root) c.die("ValueError: SELinux policy is not managed or store cannot be accessed.");
  if (!(o.a || o.d || o.l || o.m || o.D || o.E)) U("one of the arguments -a/--add -d/--delete -m/--modify -l/--list -E/--extract -D/--deleteall is required"); const x = o._[0], need = w => x ?? U(`the following arguments are required: ${w}`), known = () => { if (!o.t) U("argument -t/--type is required"); if (what === "port" ? !PORTS[o.t] : !types(c.sys).has(o.t)) c.die(`ValueError: Type ${o.t} is invalid, must be a ${what === "port" ? "port" : "file or device"} type`); };
  if (what === "fcontext") {
    if (o.l) { const row = (r, t) => `${r.padEnd(50)} all files          ${ctx(t)} `; if (!o.n) c.line(`SELinux fcontext                                   type               Context\n`); if (!o.C) policyList().forEach(p => c.line(row(p.src, p.type))); S.fcontext.filter(f => !f.eq).forEach(f => c.line(row(f.src, f.type))); if (S.fcontext.some(f => f.eq)) { if (!o.n) c.line("\nSELinux Local fcontext Equivalence \n"); S.fcontext.filter(f => f.eq).forEach(f => c.line(`${f.src} = ${f.eq}`)); } return 0; } if (o.D) { S.fcontext = []; return 0; }
    const src = need("file_spec"), i = S.fcontext.findIndex(f => f.src === src); if (o.d) { if (i < 0) c.die(policyList().some(p => p.src === src) ? `ValueError: File context for ${src} is defined in policy, cannot be deleted` : `ValueError: File context for ${src} is not defined`); S.fcontext.splice(i, 1); return 0; } if (o.e !== undefined) { for (const x of [src, o.e]) if (x[0] !== "/" || (x.length > 1 && x.endsWith("/"))) c.die(`ValueError: Target ${x} is not valid. Target is not allowed to end with '/'`); if (src === o.e) c.die(`ValueError: Substitute ${src} is not valid. Substitute is not allowed to be the same`); if (i >= 0) S.fcontext.splice(i, 1); S.fcontext.push({ src, eq: o.e }); return 0; } known(); if (src[0] !== "/") c.die(`ValueError: File spec ${src} must start with a slash`); if (src.length > 1 && src.endsWith("/")) c.die("ValueError: Target " + src + " is not valid. Target is not allowed to end with '/'"); try { new RegExp("^(?:" + src + ")$"); } catch { c.die(`ValueError: Bad regular expression ${src}`); }
    if (o.a && i >= 0) { c.raw(`File context for ${src} already defined, modifying instead\n`); } else if (o.m && i < 0) { if (!policyList().some(p => p.src === src)) c.die(`ValueError: File context for ${src} is not defined`); } if (i >= 0) S.fcontext[i].type = o.t; else S.fcontext.push({ src, type: o.t }); return 0;
  }
  if (what === "port") {
    if (o.l) { if (!o.n) c.line("SELinux Port Type              Proto    Port Number\n"); const rows = o.C ? [] : Object.entries(PORTS).flatMap(([t, P]) => Object.entries(P).map(([p, L]) => [t, p, L.slice()])); for (const p of S.ports) { const r = rows.find(r => r[0] === p.type && r[1] === p.proto); if (r) r[2].unshift(p.port); else rows.push([p.type, p.proto, [p.port]]); } rows.sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(([t, p, L]) => c.line(`${t.padEnd(30)} ${p.padEnd(8)} ${L.join(", ")}`)); return 0; } if (o.D) { S.ports = []; return 0; }
    const port = +need("port"), proto = o.p ?? U("argument -p/--proto is required"); if (!(port > 0 && port < 65536)) c.die("ValueError: Invalid Port"); if (!/^(tcp|udp|dccp|sctp)$/.test(proto)) c.die(`ValueError: Protocol has to be one of tcp, udp, dccp or sctp`); const i = S.ports.findIndex(p => p.port === port && p.proto === proto), base = Object.entries(PORTS).find(([, P]) => P[proto]?.includes(port)); if (o.d) { if (i < 0) c.die(base ? `ValueError: Port ${proto}/${port} is defined in policy, cannot be deleted` : `ValueError: Port ${proto}/${port} is not defined`); S.ports.splice(i, 1); return 0; } known(); if (o.a && (i >= 0 || base)) c.die(`ValueError: Port ${proto}/${port} already defined`); if (o.m && i < 0 && !base) c.die(`ValueError: Port ${proto}/${port} is not defined`); if (i >= 0) S.ports[i].type = o.t; else S.ports.push({ type: o.t, proto, port }); return 0;
  }
  if (o.l) { if (!o.n) c.line("SELinux boolean                State  Default Description\n"); for (const [k, v] of Object.entries(S.bools)) { const saved = S.saved[k] ?? BOOLEANS[k]?.[0]; if (o.C && saved === BOOLEANS[k]?.[0]) continue; c.line(`${k.padEnd(30)} (${v.padEnd(4)},${saved.padStart(5)})  ${BOOLEANS[k]?.[1] ?? ""}`); } return 0; } need("boolean"); if (BOOLEANS[x] === undefined) c.die(`ValueError: Boolean ${x} is not defined`); if (o.d) S.saved[x] = BOOLEANS[x][0]; else { if (!o["1"] && !o["0"]) U("one of the arguments --on --off is required"); S.saved[x] = o["1"] ? "on" : "off"; } S.bools[x] = S.saved[x]; return 0;
}
function getsebool(c) {
  const B = c.sys.s.se.bools; if (c.args[0] === "-a") { for (const k of Object.keys(B).sort()) c.line(`${k} --> ${B[k]}`); return 0; } if (!c.args.length) c.die("usage:  getsebool -a or getsebool boolean..."); let code = 0; for (const k of c.args) if (B[k] === undefined) { c.raw(`Error getting active value for ${k}\n`); code = 1; } else c.line(`${k} --> ${B[k]}`); return code;
}
function setsebool(c) {
  const o = c.opt("PNV", {}), S = c.sys.s.se, L = o._.slice(), pairs = []; if (!L.length) c.die("\nUsage:  setsebool [ -NPV ] boolean value | bool1=val1 bool2=val2...\n"); while (L.length) { const a = L.shift(); if (a.includes("=")) pairs.push(a.split("=")); else pairs.push([a, L.shift()]); }
  for (const [k, v] of pairs) { if (BOOLEANS[k] === undefined) c.die(`Boolean ${k} is not defined`); if (!/^(on|off|1|0|true|false)$/i.test(v ?? "")) c.die(v === undefined ? "\nUsage:  setsebool [ -NPV ] boolean value | bool1=val1 bool2=val2...\n" : `setsebool: illegal value ${v} for boolean ${k}`); if (!c.root) c.die(o.P ? "Cannot set persistent booleans, please try as root." : `setsebool:  Could not change active booleans: Permission denied`); }
  for (const [k, v] of pairs) { const on = /^(on|1|true)$/i.test(v) ? "on" : "off"; S.bools[k] = on; if (o.P) S.saved[k] = on; } return 0;
}

/* ---------- audit ---------- */
function ausearch(c) {
  const far = c.args.find(a => /^-(ua|ui|ue|ul|uu|ga|ge|gi|tm|hn|pp|sc|se|su|so|ts?x|vm|bn|ec|eoe|ha|tty)$/.test(a)); if (far) c.die(`ausearch: ${far} is a real option, but this training server does not have it.`); c.args = c.args.map(a => /^-(ts|te|sv)$/.test(a) ? "-" + { ts: "S", te: "E", sv: "V" }[a.slice(1)] : a); const o = c.opt("m:S:E:c:ik:p:V:x:f:rl", { success: "V:", pid: "p:", executable: "x:", message: "m:", start: "S:", end: "E:", comm: "c:", interpret: "i", key: "k:", raw: "r", file: "f:", input: "I:" }, { code: 1 }); if (!c.root) c.die("Error opening config file (Permission denied)\nNOTE - using built-in logs: /var/log/audit/audit.log\nError opening /var/log/audit/audit.log (Permission denied)");
  if (!Object.keys(o).some(k => k !== "_" && k !== "i" && k !== "$")) c.die("usage: ausearch [options]\nTry: ausearch -m avc -ts recent"); const now = c.sys.now, day = 864e5, today = Math.floor(now / day) * day, at = (x, what) => { const m = /^(\d{1,2}):(\d{2})/.exec(x); return x === "now" ? now : x === "recent" ? now - 6e5 : x === "today" ? today : x === "yesterday" ? today - day : x === "boot" ? c.sys.s.bootTime : x === "this-week" ? now - 7 * day : x === "week-ago" ? now - 7 * day : m ? today + (+m[1] * 60 + +m[2]) * 6e4 : c.die(`Invalid ${what} time (${x}). Hour, Minute, and Second are required.`); }, from = o.S ? at(o.S, "start") : 0, till = o.E ? at(o.E, "end") : Infinity;
  const M = (o.m ?? "").toUpperCase().split(",").filter(Boolean), hit = c.sys.s.audit.filter(a => a.t >= from && a.t <= till && (!o.p || a.line.includes(` pid=${o.p} `)) && (!o.x || a.comm === o.x.split("/").pop()) && !o.k && (!o.V || /denied/.test(a.line) && (/permissive=1/.test(a.line) ? /^(yes|success)$/i : /^(no|failed)$/i).test(o.V)) && (!M.length || M.includes("ALL") || M.some(m => a.line.startsWith(`type=${m} `))) && (!o.c || a.comm === o.c) && (!o.f || a.line.includes(o.f))); if (!hit.length) { c.raw("<no matches>\n"); return 1; } const d = t => { const x = new Date(t); return `${"Sun Mon Tue Wed Thu Fri Sat".split(" ")[x.getUTCDay()]} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[x.getUTCMonth()]} ${String(x.getUTCDate()).padStart(2)} ${hms(t)} ${x.getUTCFullYear()}`; };
  for (const a of hit) { if (o.r) { c.line(a.line); continue; } c.line("----"); if (o.i) c.line(a.line.replace(/audit\([\d.]+:/, `audit(${ymd(a.t).replace(/^(\d+)-(\d+)-(\d+)$/, "$2/$3/$1")} ${hms(a.t)}.${String(a.t % 1000).padStart(3, "0")}:`)); else c.line(`time->${d(a.t)}\n${a.line}`); } return 0;
}
export default { getenforce, setenforce, sestatus, restorecon, chcon, semanage, getsebool, setsebool, ausearch };
