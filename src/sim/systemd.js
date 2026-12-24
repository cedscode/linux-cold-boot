/** systemd: unit files on the simulated disk are the source of truth, runtime state lives in sys.s.sd.rt. */
import { basename } from "./vfs.js";
import { DAEMONS, ONSTOP, RELOAD } from "./daemons.js";
import { deny } from "./selinux.js";
import { canon, fstab, mount } from "./storage.js";
import { activate, profiles } from "./net.js";
import { calNext, calendar, cronHit, cronLine, span } from "./schedule.js";
import { Blocked, Input, Reboot, Shell } from "./shell/shell.js";
import { hms } from "./util.js";

const ETC = "/etc/systemd/system", LIB = "/usr/lib/systemd/system", DIRS = [ETC, "/run/systemd/system", LIB];
const KINDS = /\.(service|socket|target|timer|mount|path|swap|slice|scope)$/;
export const full = n => KINDS.test(n) ? n : n + ".service";
const STATUS = { 1: "FAILURE", 2: "INVALIDARGUMENT", 126: "n/a", 127: "n/a", 200: "CHDIR", 203: "EXEC", 217: "USER", 255: "EXCEPTION" };
export const statusName = c => STATUS[c] ?? "n/a";
const SIGNO = { HUP: 1, INT: 2, QUIT: 3, ABRT: 6, KILL: 9, SEGV: 11, PIPE: 13, TERM: 15 };
const last = a => a?.[a.length - 1];

export function parseUnit(text) {
  const def = {}, bad = []; let sec = null;
  for (const [i, raw] of text.replace(/\\\n/g, " ").split("\n").entries()) {
    const l = raw.trim(); if (!l || l[0] === "#" || l[0] === ";") continue;
    const m = /^\[(.+)\]$/.exec(l); if (m) { sec = m[1]; def[sec] ??= {}; continue; }
    const j = l.indexOf("=");
    if (!sec || j < 1) { bad.push({ ln: i + 1, msg: sec ? `Missing '=', ignoring line.` : "Assignment outside of section. Ignoring." }); continue; }
    const k = l.slice(0, j).trim(), v = l.slice(j + 1).trim();
    if (v === "") def[sec][k] = []; else (def[sec][k] ??= []).push(v);
  }
  return { def, bad };
}
export const val = (u, sec, key, d) => { const v = last(u.def[sec]?.[key]) ?? d; return typeof v === "string" && u.inst ? v.replace(/%[iI]/g, u.inst) : v; };
/** What the distribution would choose for this unit: shown next to the real state. */
export const presetOf = name => /\.timer$/.test(name) || ["sshd", "crond", "chronyd", "firewalld", "rsyslog", "auditd", "NetworkManager", "tuned", "atd", "getty@"].includes(name.split(".")[0]) ? "enabled" : "disabled";

/** Find a unit file. Until `daemon-reload`, systemd keeps using the text it first loaded. */
export function load(sys, name) {
  name = full(name);
  const u = { name, path: null, state: "not-found", def: {}, bad: [], drops: [], text: "", stale: false, flaws: [] }, at = /^(.*@)([^.]+)(\..*)$/.exec(name);
  u.inst = at?.[2] ?? "";
  outer: for (const f of at ? [name, at[1] + at[3]] : [name]) for (const d of DIRS) {
    if (!sys.vfs.find(`${d}/${f}`, { follow: false })) continue;
    const real = sys.vfs.find(`${d}/${f}`); if (!real) continue;
    u.path = `${d}/${f}`;
    if (real.path === "/dev/null") { u.state = "masked"; return u; }
    if (real.path.startsWith(LIB) || real.path.startsWith(ETC)) { u.path = real.path; if (!at) u.name = name = basename(real.path); }
    u.text = sys.vfs.text(real.node); break outer;
  }
  if (!u.path) return u;
  for (const d of DIRS) { const dd = sys.vfs.get(`${d}/${name}.d`); if (dd) for (const k of [...dd.c.keys()].sort()) if (k.endsWith(".conf")) u.drops.push(`${d}/${name}.d/${k}`); }
  const disk = [u.text, ...u.drops.map(p => sys.vfs.cat(p))].join("\n"), seen = sys.s.sd.seen[name];
  u.stale = seen !== undefined && seen !== disk; u.disk = disk;
  Object.assign(u, parseUnit(u.stale ? seen : disk)); const { refused, says } = inspect(u); u.flaws = says; u.state = refused ? "bad-setting" : "loaded";
  return u;
}
/** What systemd writes to the journal about a unit file that it cannot use, or not all of it. */
export function inspect(u) {
  if (u.name.endsWith(".service")) { const refused = !u.def.Service?.ExecStart?.length && !(val(u, "Service", "Type") === "oneshot" && u.def.Service?.ExecStop); return { refused, says: refused ? [`${u.name}: Service has no ExecStart=, ExecStop=, or SuccessAction=. Refusing.`] : [] }; }
  if (!u.name.endsWith(".timer")) return { refused: false, says: [] };
  const T = u.def.Timer ?? {}, all = T.OnCalendar ?? [], odd = all.filter(x => !calendar(x)), refused = all.length === odd.length && !Object.keys(T).some(k => /^On\w+Sec$/.test(k)), L = u.text.split("\n");
  return { refused, says: [...odd.map(x => `${u.path}:${L.findIndex(l => l.trim().startsWith("OnCalendar") && l.includes(x)) + 1}: Failed to parse calendar specification, ignoring: ${x}`), ...(refused ? [`${u.name}: Timer unit lacks value setting. Refusing.`] : [])] };
}
const remember = (sys, u) => { if (u.path && sys.s.sd.seen[u.name] === undefined) sys.s.sd.seen[u.name] = u.disk; };
export const daemonReload = sys => {
  sys.s.sd.seen = {}; sys.s.sd.fstab = sys.vfs.cat("/etc/fstab");
  for (const n of ["sysinit.target", "multi-user.target", "timers.target"].flatMap(t => wantedBy(sys, t))) for (const msg of load(sys, n).flaws) sys.log({ id: "systemd", pid: 1, unit: full(n), msg, pri: 3 });
};
export const rt = (sys, name) => sys.s.sd.rt[full(name)] ??= { active: "inactive", sub: "dead", pid: 0, since: 0, result: "success" };
export const isActive = (sys, name) => ["active", "reloading"].includes(sys.s.sd.rt[load(sys, name).name]?.active);

/** enabled | disabled | static | masked | "" (no such unit), judged from the symlinks on disk. */
export function enabledState(sys, name) {
  const u = load(sys, name);
  if (u.state === "masked") return "masked";
  if (!u.path) return "";
  for (const [k, d] of sys.vfs.get(ETC)?.c ?? []) if (d.t === "d" && /\.(wants|requires)$/.test(k) && d.c.has(u.name)) return "enabled";
  if (u.name.endsWith(".target") && sys.vfs.find(ETC + "/default.target")?.path === u.path) return "enabled";
  return parseUnit(u.text).def.Install ? "disabled" : "static";
}
export const wantedBy = (sys, target) => { const out = new Set(); for (const d of [ETC, LIB]) for (const k of ["wants", "requires"]) for (const n of sys.vfs.get(`${d}/${target}.${k}`)?.c.keys() ?? []) out.add(n); return [...out]; };
/** Every unit with a file on disk. */
export function allUnits(sys) { const s = new Set(); for (const d of DIRS) for (const [k, n] of sys.vfs.get(d)?.c ?? []) if (KINDS.test(k) && n.t !== "d" && !k.includes("@.")) s.add(k); return [...s].sort(); }

export function enable(sys, name) {
  const u = load(sys, name), out = [];
  if (u.state === "masked") return { code: 1, err: `Failed to enable unit: Unit file ${u.path} is masked.` };
  if (!u.path) return { code: 1, err: `Failed to enable unit: Unit file ${full(name)} does not exist.` };
  const ins = parseUnit(u.text).def.Install;
  if (!ins || !(ins.WantedBy || ins.RequiredBy || ins.Also || ins.Alias)) return { code: 0, err: "The unit files have no installation config (WantedBy=, RequiredBy=, UpheldBy=,\nAlso=, or Alias= settings in the [Install] section, and DefaultInstance= for\ntemplate units). This means they are not meant to be enabled or disabled using systemctl." };
  for (const [key, ext] of [["WantedBy", "wants"], ["RequiredBy", "requires"]]) for (const t of (ins[key] ?? []).join(" ").split(/\s+/).filter(Boolean)) {
    const link = `${ETC}/${t}.${ext}/${u.name}`; sys.vfs.dirs(`${ETC}/${t}.${ext}`);
    if (!sys.vfs.find(link, { follow: false })) { sys.vfs.symlink(u.path, link); out.push(`Created symlink ${link} → ${u.path}.`); }
  }
  for (const a of (ins.Also ?? []).join(" ").split(/\s+/).filter(Boolean)) if (load(sys, a).path) out.push(...enable(sys, a).out ?? []);
  daemonReload(sys); return { code: 0, out };
}
export function disable(sys, name) {
  const u = load(sys, name), out = [];
  if (!u.path) return { code: 1, err: `Failed to disable unit: Unit file ${full(name)} does not exist.` };
  for (const [k, d] of sys.vfs.get(ETC).c) if (d.t === "d" && /\.(wants|requires)$/.test(k) && d.c.has(u.name)) { d.c.delete(u.name); out.push(`Removed "${ETC}/${k}/${u.name}".`); }
  daemonReload(sys); return { code: 0, out };
}
export function mask(sys, name) {
  name = full(name); const p = `${ETC}/${name}`, w = sys.vfs.find(p, { follow: false });
  if (w && w.node.t !== "l") return { code: 1, err: `Failed to mask unit: File '${p}' already exists.` };
  if (w) sys.vfs.zap(p);
  sys.vfs.symlink("/dev/null", p); daemonReload(sys); return { code: 0, out: [`Created symlink ${p} → /dev/null.`] };
}
export function unmask(sys, name) { name = full(name); const p = `${ETC}/${name}`, w = sys.vfs.find(p, { follow: false }); if (!w || w.node.to !== "/dev/null") return { code: 0, out: [] }; sys.vfs.zap(p); daemonReload(sys); return { code: 0, out: [`Removed "${p}".`] }; }

/* ---------- running a command line from a unit ---------- */
function words(line) { return (line.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(w => w.replace(/^(["'])(.*)\1$/, "$2")); }
class LogSink { constructor(sys, unit, id) { this.sys = sys; this.unit = unit; this.id = id; this.buf = ""; } write(s) { this.buf += s; let i; while ((i = this.buf.indexOf("\n")) >= 0) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); // "<3>text" is how a program tells the journal that a line is an error.
    const m = /^<([0-7])>(.*)$/.exec(l), msg = m ? m[2] : l; if (msg) this.sys.log({ id: this.id, pid: this.sys.s.nextPid, unit: this.unit, msg, pri: m ? +m[1] : 6 }); } } }
const HOME_LABELS = new Set(["user_home_t", "admin_home_t", "user_tmp_t"]);

/** The user a service runs as. DynamicUser=yes invents one for as long as the service lives. */
const yes = v => /^(yes|true|on|1)$/i.test(last(v) ?? ""), runsAs = u => last(u.def.Service?.User) ?? (yes(u.def.Service?.DynamicUser) ? u.name.replace(/@.*$|\.service$/, "") : "root");
const dynamic = (u, name) => { if (!yes(u.def.Service?.DynamicUser)) return null; const id = 61184 + [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 4336, 7); return { name, uid: id, gid: id, groups: [id] }; };
async function run(sys, con, u, line) {
  const S = u.def.Service ?? {}, soft = /^[-+@:!]*-/.test(line), log = (msg, pri = 3) => sys.log({ id: "systemd", pid: 1, unit: u.name, msg, pri });
  const argv = words(line.replace(/^[-+@:!]+/, "").replace(/%i|%I/g, u.inst).replace(/%n/g, u.name).replace(/%H/g, sys.host).replace(/%%/g, "%"));
  const user = runsAs(u), cred = sys.cred(user) ?? dynamic(u, user), no = (code, ...m) => { m.forEach(x => log(x)); return { ok: soft, code }; };
  if (!cred) return no(217, `${u.name}: Failed to determine user credentials: No such process`, `${u.name}: Failed at step USER spawning ${argv[0]}: No such process`);
  if (last(S.Group) && sys.group(last(S.Group))) cred.gid = sys.gid(last(S.Group));
  let bin = argv[0];
  if (!bin.startsWith("/")) bin = ["/usr/local/sbin", "/usr/local/bin", "/usr/sbin", "/usr/bin"].map(d => `${d}/${argv[0]}`).find(p => sys.vfs.has(p)) ?? bin;
  const w = sys.vfs.find(bin), exec = why => no(203, `${u.name}: Failed to locate executable ${bin}: ${why}`, `${u.name}: Failed at step EXEC spawning ${bin}: ${why}`);
  if (!w || w.node.t !== "f") return exec("No such file or directory");
  if (!sys.vfs.can(w.node, cred, "x")) return no(203, `${u.name}: Unable to locate executable '${bin}': Permission denied`, `${u.name}: Failed at step EXEC spawning ${bin}: Permission denied`);
  if (HOME_LABELS.has(w.node.se) && deny(sys, { comm: `(${basename(bin).slice(0, 7)})`, perm: "execute", path: w.path, scontext: "init_t", tcontext: w.node.se })) return exec("Permission denied");
  if (DAEMONS[w.node.x]) {
    const r = DAEMONS[w.node.x](sys, { argv, unit: u.name });
    for (const m of r.logs ?? []) sys.log({ id: w.node.x, pid: sys.s.nextPid, unit: u.name, msg: m, pri: r.fail ? 3 : 6 });
    return r.fail ? { ok: soft, code: r.fail } : { ok: true, running: true, procs: r.procs };
  }
  const dir = last(S.WorkingDirectory) ?? "/";
  if (!sys.vfs.isDir(dir)) return no(200, `${u.name}: Changing to the requested working directory failed: No such file or directory`, `${u.name}: Failed at step CHDIR spawning ${bin}: No such file or directory`);
  if (!w.node.x && !sys.vfs.text(w.node).startsWith("#!")) return no(203, `${u.name}: Failed to execute ${bin}: Exec format error`, `${u.name}: Failed at step EXEC spawning ${bin}: Exec format error`);
  const env = { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin", LANG: "en_US.UTF-8", USER: user, HOME: sys.user(user)?.home ?? "/", SHELL: sys.user(user)?.shell ?? "/sbin/nologin" };
  for (const f of S.EnvironmentFile ?? []) for (const l of sys.vfs.cat(f.replace(/^-/, "")).split("\n")) { const m = /^\s*([A-Za-z_]\w*)=(.*)$/.exec(l); if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2"); }
  for (const e of S.Environment ?? []) for (const x of words(e.replace(/(\w+)="([^"]*)"/g, '"$1=$2"'))) { const i = x.indexOf("="); if (i > 0) env[x.slice(0, i)] = x.slice(i + 1); }
  const args = argv.slice(1).flatMap(a => /^\$\w+$/.test(a) ? (env[a.slice(1)] ?? "").split(/\s+/).filter(Boolean) : [a.replace(/\$\{(\w+)\}/g, (_, k) => env[k] ?? "")]);
  return { ...(await runIn(sys, con, { user, cred, cwd: dir, env, argv: [bin, ...args], sink: new LogSink(sys, u.name, basename(bin)) })), soft };
}
/** Run argv outside the terminal (services, cron, timers). A script that starts waiting counts as running. */
export async function runIn(sys, con, { user, cred, cwd = "/", env = {}, argv, sink, src }) {
  const quiet = con ?? { commands: null };
  const sh = new Shell(sys, { con: { ...quiet, commands: quiet.commands, jobs: [], hooks: {}, trace: [], write() {}, io: { sleep: async () => {}, write() {}, readLine: async () => null, cols: 80 } }, user, cred: cred ?? sys.cred(user), cwd, vars: new Map(Object.entries(env).map(([k, v]) => [k, { v, x: true }])), svc: { bg: true } });
  const fds = { in: new Input(), out: sink, err: sink };
  try {
    const code = src !== undefined ? await sh.runScript(src, { name: "/bin/sh", fds }) : await sh.guard(() => sh.exec(argv[0], argv, fds));
    if (sink.buf) sink.write("\n");
    return { ok: code === 0, code };
  } catch (e) {
    if (e instanceof Blocked) { if (sink.buf) sink.write("\n"); return { ok: true, running: true, procs: [{ cmd: e.o.cmd ?? sh.first ?? argv?.join(" "), comm: e.o.comm, user, cpu: e.o.cpu ?? 0, listen: e.o.listen, ...(e.o.conns ? { conns: e.o.conns } : {}), stat: e.o.cpu ? "Rs" : "Ss" }, ...(e.o.kids ?? []).map(k => ({ ...k, user, cpu: k.cpu ?? 0, stat: k.cpu ? "R" : "S" }))] }; }
    throw e;
  }
}

/* ---------- start / stop ---------- */
export async function start(sys, con, name, o = {}) {
  const u = load(sys, name), r = rt(sys, u.name), log = (msg, pri = 6) => sys.log({ id: "systemd", pid: 1, unit: u.name, msg, pri });
  if (u.state === "masked") return { code: 1, err: `Failed to start ${u.name}: Unit ${u.name} is masked.` };
  if (u.state === "not-found") return { code: 5, err: `Failed to start ${u.name}: Unit ${u.name} not found.` };
  for (const l of u.flaws) log(l, 3);
  if (u.state === "bad-setting") { return { code: 1, err: `Failed to start ${u.name}: Unit ${u.name} has a bad unit file setting.\nSee system logs and 'systemctl status ${u.name}' for details.` }; }
  remember(sys, u);
  if (r.active === "active") return { code: 0 };
  for (const [k, list] of [["Requires", 1], ["Wants", 0]]) for (const d of (u.def.Unit?.[k] ?? []).join(" ").split(/\s+/).filter(x => x && !x.endsWith(".target") && x !== u.name)) {
    const x = await start(sys, con, d, { dep: true });
    if (list && x.code) { log(`Dependency failed for ${val(u, "Unit", "Description", u.name)}.`, 4); return { code: 1, err: `A dependency job for ${u.name} failed. See 'journalctl -xe' for details.` }; }
  }
  const kind = u.name.split(".").pop(), desc = val(u, "Unit", "Description", u.name);
  if (kind === "target") { set(r, "active", "active", sys); for (const n of wantedBy(sys, u.name)) await start(sys, con, n, { dep: true }); log(`Reached target ${desc}.`); return { code: 0 }; }
  if (kind === "timer") {
    set(r, "active", "waiting", sys); sys.s.timers[u.name] = { last: sys.s.timers[u.name]?.last ?? 0, next: timerNext(sys, u, sys.now, true) }; log(`Started ${desc}.`); return { code: 0 };
  }
  if (kind === "socket" || kind === "path" || kind === "slice" || kind === "scope") { set(r, "active", kind === "socket" ? "listening" : "waiting", sys); return { code: 0 }; }
  return launch(sys, con, u, r, o);
}
const set = (r, active, sub, sys) => { r.active = active; r.sub = sub; r.since = sys.now; };
async function launch(sys, con, u, r) {
  const S = u.def.Service, type = (last(S.Type) ?? "simple").toLowerCase(), desc = val(u, "Unit", "Description", u.name), waits = type !== "simple" && type !== "exec" && type !== "idle";
  const log = (msg, pri = 6) => sys.log({ id: "systemd", pid: 1, unit: u.name, msg, pri });
  if (last(S.User) === "nobody") sys.log({ id: "systemd", pid: 1, unit: u.name, msg: `${u.path}:${u.text.split("\n").findIndex(l => /^\s*User\s*=\s*nobody/.test(l)) + 1}: Special user nobody configured, this is not safe!`, pri: 4 });
  if (waits) log(`Starting ${desc}...`); else log(`Started ${desc}.`);
  let x = { ok: true };
  for (const l of S.ExecStartPre ?? []) { x = await run(sys, con, u, l); if (!x.ok && !x.soft) break; }
  if (x.ok || x.soft) for (const l of S.ExecStart ?? []) { x = await run(sys, con, u, l); if (!x.ok && !x.soft) break; }
  if (x.running) {
    const [m, ...kids] = x.procs, p = sys.spawn({ ...m, unit: u.name, start: sys.now }); p.user ??= runsAs(u); if (last(S.Nice)) p.ni = +last(S.Nice);
    for (const k of kids) sys.spawn({ ...k, ppid: p.pid, unit: u.name });
    set(r, "active", "running", sys); r.pid = p.pid; r.result = "success"; delete r.code;
    if (waits) log(`Started ${desc}.`);
    return { code: 0 };
  }
  r.pid = 0; r.lastPid = sys.s.nextPid++;
  if (x.ok || x.soft) {
    r.result = "success"; r.code = 0;
    if (type === "oneshot" && /^(yes|true|1|on)$/i.test(last(S.RemainAfterExit) ?? "")) set(r, "active", "exited", sys);
    else { set(r, "inactive", "dead", sys); log(`${u.name}: Deactivated successfully.`); }
    if (waits) log(`Finished ${desc}.`);
    return { code: 0 };
  }
  const pol = last(S.Restart) ?? "no";
  log(`${u.name}: Main process exited, code=exited, status=${x.code}/${statusName(x.code)}`, 5);
  if (["always", "on-failure"].includes(pol)) { for (let i = 1; i <= 5; i++) log(`${u.name}: Scheduled restart job, restart counter is at ${i}.`); log(`${u.name}: Start request repeated too quickly.`, 4); }
  log(`${u.name}: Failed with result 'exit-code'.`, 4);
  if (waits || pol !== "no") log(`Failed to start ${desc}.`, 3);
  set(r, "failed", "failed", sys); r.result = "exit-code"; r.code = x.code;
  return waits ? { code: 1, err: `Job for ${u.name} failed because the control process exited with error code.\nSee "systemctl status ${u.name}" and "journalctl -xeu ${u.name}" for details.` } : { code: 0 };
}
export async function stop(sys, con, name) {
  const u = load(sys, name), r = rt(sys, u.name), desc = val(u, "Unit", "Description", u.name), log = msg => sys.log({ id: "systemd", pid: 1, unit: u.name, msg });
  if (!u.path && r.active === "inactive") return { code: 5, err: `Failed to stop ${u.name}: Unit ${u.name} not loaded.` };
  if (r.active === "failed") return { code: 0 };
  if (r.active === "inactive") return { code: 0 };
  if (u.name.endsWith(".timer")) delete sys.s.timers[u.name];
  if (u.name.endsWith(".service")) log(`Stopping ${desc}...`);
  for (const l of u.def.Service?.ExecStop ?? []) await run(sys, con, u, l);
  for (const p of sys.s.procs.filter(p => p.unit === u.name)) if (sys.proc(p.pid)) sys.kill(p, "TERM");
  sys.s.died = sys.s.died.filter(d => d.unit !== u.name);
  ONSTOP[u.name]?.(sys);
  set(r, "inactive", "dead", sys); r.pid = 0;
  if (u.name.endsWith(".service")) log(`${u.name}: Deactivated successfully.`);
  log(`Stopped ${desc}.`);
  return { code: 0, warn: enabledTriggers(sys, u.name) };
}
const enabledTriggers = (sys, name) => { const t = name.replace(/\.service$/, ".timer"); return t !== name && sys.s.sd.rt[t]?.active === "active" ? `Stopping '${name}', but its triggering units are still active:\n${t}` : null; };
export async function restart(sys, con, name) { const u = load(sys, name); if (u.state !== "loaded") return start(sys, con, name); await stop(sys, con, name); const r = rt(sys, u.name); if (r.active === "failed") r.active = "inactive"; return start(sys, con, name); }
export function reload(sys, name) {
  const u = load(sys, name);
  if (!u.path) return { code: 5, err: `Failed to reload ${u.name}: Unit ${u.name} not found.` };
  if (!isActive(sys, u.name)) return { code: 1, err: `${u.name} is not active, cannot reload.` };
  const f = RELOAD[u.name];
  if (!f && !u.def.Service?.ExecReload) return { code: 3, err: `Failed to reload ${u.name}: Job type reload is not applicable for unit ${u.name}.` };
  const desc = val(u, "Unit", "Description", u.name), log = (msg, pri = 6) => sys.log({ id: "systemd", pid: 1, unit: u.name, msg, pri });
  log(`Reloading ${desc}...`); const e = f?.(sys);
  if (e?.dead) {
    const r = rt(sys, u.name); log(`Reloaded ${desc}.`); e.dead.forEach(m => sys.log({ id: u.name.split(".")[0], pid: r.pid, unit: u.name, msg: m, pri: 3 })); for (const p of sys.s.procs.filter(p => p.unit === u.name)) sys.kill(p, "KILL"); sys.s.died = sys.s.died.filter(x => x.unit !== u.name); ONSTOP[u.name]?.(sys);
    log(`${u.name}: Main process exited, code=exited, status=1/FAILURE`, 5); log(`${u.name}: Failed with result 'exit-code'.`, 4); set(r, "failed", "failed", sys); Object.assign(r, { result: "exit-code", code: 1, lastPid: r.pid, pid: 0 }); return { code: 0 };
  }
  if (e) { e.split("\n").forEach(m => sys.log({ id: u.name.split(".")[0], unit: u.name, msg: m, pri: 3 })); log(`Reload failed for ${desc}.`, 4); return { code: 1, err: `Job for ${u.name} failed because the control process exited with error code.\nSee "systemctl status ${u.name}" and "journalctl -xeu ${u.name}" for details.` }; }
  log(`Reloaded ${desc}.`); return { code: 0 };
}

/** React to processes that died since the last command: restart policies, failed units, respawning parents. */
export async function settle(sys, con) {
  for (let guard = 0; sys.s.died.length && guard < 40; guard++) {
    const d = sys.s.died.shift();
    if (d.respawn) { const boss = sys.s.procs.find(p => p.comm === d.respawn.by); if (boss) for (let i = 0; i < (d.respawn.n ?? 1); i++) sys.spawn({ ...structuredClone(d.respawn.proc), ppid: boss.pid, respawn: { ...d.respawn, n: 1 } }); }
    const r = d.unit && sys.s.sd.rt[d.unit]; if (!r || !d.main || r.pid !== d.pid) continue;
    const u = load(sys, d.unit), pol = val(u, "Service", "Restart", "no"), clean = ["TERM", "INT", "HUP", "PIPE"].includes(d.sig), log = (msg, pri = 6) => sys.log({ id: "systemd", pid: 1, unit: u.name, msg, pri });
    for (const p of sys.s.procs.filter(p => p.unit === d.unit)) sys.kill(p, "KILL");
    sys.s.died = sys.s.died.filter(x => x.unit !== d.unit);
    ONSTOP[d.unit]?.(sys); log(`${u.name}: Main process exited, code=killed, status=${SIGNO[d.sig] ?? 15}/${d.sig}`, clean ? 6 : 5); r.pid = 0;
    if (!clean) log(`${u.name}: Failed with result 'signal'.`, 4);
    set(r, clean ? "inactive" : "failed", clean ? "dead" : "failed", sys); r.result = clean ? "success" : "signal";
    if (pol === "always" || (pol === "on-failure" && !clean) || (pol === "on-abnormal" && !clean)) { r.restarts = (r.restarts ?? 0) + 1; log(`${u.name}: Scheduled restart job, restart counter is at ${r.restarts}.`); r.active = "inactive"; await launch(sys, con, u, r); }
  }
}

/* ---------- time passing: timers and cron ---------- */
export function timerNext(sys, u, from, fresh) {
  const T = u.def.Timer ?? {}, when = [];
  for (const e of T.OnCalendar ?? []) { const c = calendar(e); if (c) when.push(calNext(c, from)); }
  for (const e of T.OnBootSec ?? []) { const t = sys.s.bootTime + span(e); if (t > from) when.push(t); }
  for (const e of [...(T.OnUnitActiveSec ?? []), ...(T.OnUnitInactiveSec ?? []), ...(fresh ? T.OnActiveSec ?? [] : [])]) when.push(from + span(e));
  return when.length ? Math.min(...when) : null;
}
export function crontabs(sys) {
  const out = [], add = (file, text, user) => text.split("\n").forEach((l, i) => { try { const e = cronLine(l, !user); if (e && !e.env) out.push({ ...e, user: user ?? e.user, file, ln: i + 1, env: env(text, i) }); } catch { /* crond skips bad lines */ } });
  const env = (text, n) => Object.fromEntries(text.split("\n").slice(0, n).map(l => { try { return cronLine(l, true)?.env; } catch { return null; } }).filter(Boolean));
  for (const [u, n] of sys.vfs.get("/var/spool/cron")?.c ?? []) add("/var/spool/cron/" + u, n.c, u);
  add("/etc/crontab", sys.vfs.cat("/etc/crontab"), null);
  for (const [k, n] of sys.vfs.get("/etc/cron.d")?.c ?? []) if (n.t === "f") add("/etc/cron.d/" + k, n.c, null);
  return out;
}
export async function runCron(sys, con, e) {
  sys.log({ id: "CROND", pid: sys.s.nextPid++, unit: "crond.service", msg: `(${e.user}) CMD (${e.cmd})`, to: "cron" });
  const cred = sys.cred(e.user); if (!cred) return;
  let mail = ""; const sink = { write: s => { mail += s; } };
  const [cmd] = e.cmd.split(/(?<!\\)%/);
  const r = await runIn(sys, con, { user: e.user, cred, cwd: sys.user(e.user).home, env: { PATH: "/usr/bin:/bin", SHELL: "/bin/sh", HOME: sys.user(e.user).home, LOGNAME: e.user, ...e.env }, src: cmd, sink });
  for (const p of r.running ? r.procs : []) if (p.cpu || p.conns || p.listen) sys.spawn({ ...p, cgroup: "crond.service" });   // it stays behind
  if (mail) sys.vfs.put(`/var/spool/mail/${e.user}`, sys.vfs.cat(`/var/spool/mail/${e.user}`) + `From (Cron Daemon)\nTo: ${e.user}\nSubject: Cron <${e.user}@${sys.host}> ${e.cmd}\n\n${mail}\n`, { u: e.user, m: 0o660 });
}
/** Let `ms` go by, firing cron jobs, at jobs and timers on the way. Returns what ran. */
export async function elapse(sys, con, ms) {
  const end = sys.now + ms, ran = [], down = () => { const x = sys.s.shutdown; sys.s.now = Math.max(sys.now, x.t); throw new Reboot(x.kind); };
  for (let t = Math.floor(sys.now / 6e4) * 6e4 + 6e4; t <= end; t += 6e4) {
    if (sys.s.shutdown?.t <= t) down();
    const due = isActive(sys, "crond") ? crontabs(sys).filter(e => cronHit(e, t)) : [];
    const tm = Object.entries(sys.s.timers).filter(([, x]) => x.next !== null && x.next < t + 6e4), at = isActive(sys, "atd") ? sys.s.at.filter(j => j.t < t + 6e4) : [];
    if (!due.length && !tm.length && !at.length) continue;
    sys.s.now = t;
    for (const e of due) if (ran.length < 400) { await runCron(sys, con, e); ran.push({ t, what: e.cmd, by: "cron" }); }
    for (const j of at) { sys.s.at = sys.s.at.filter(x => x !== j); await runIn(sys, con, { user: j.user, cwd: j.cwd, env: j.env, src: j.cmd, sink: { write() {} } }); ran.push({ t, what: j.cmd, by: "at" }); }
    for (const [n, x] of tm) { const u = load(sys, n), svc = val(u, "Timer", "Unit", n.replace(/\.timer$/, ".service")); sys.s.now = Math.max(t, x.next); await start(sys, con, svc); x.last = sys.now; x.next = timerNext(sys, u, sys.now); if (ran.length < 400) ran.push({ t: x.last, what: svc, by: n }); }
    await settle(sys, con);
  }
  if (sys.s.shutdown?.t <= end) down();
  // Processes that keep writing to a file: { path, every, lines }
  for (const p of sys.s.procs) if (p.grow) {
    const g = p.grow, n = sys.vfs.get(g.path); g.t ??= end - ms; g.i ??= 0;
    for (; g.t + g.every <= end; g.i++) { g.t += g.every; if (n?.t === "f") { n.c += g.lines[g.i % g.lines.length].replace("%T", hms(g.t)) + "\n"; n.mt = g.t; } }
  }
  sys.s.now = Math.max(sys.now, end); return ran;
}

/* ---------- boot ---------- */
/** Bring the machine up from what is on disk. Returns the lines a console would show. */
export async function boot(sys, con) {
  const s = sys.s, lines = [], ok = (m, good = true) => lines.push([good, m]);
  for (const l of s.logins) l.dur ??= Math.max(0, Math.round((s.now - l.t) / 6e4)); s.logins.push({ user: "reboot", tty: "system boot", from: s.hw.kernel.slice(0, 16), t: s.now });
  s.boot++; s.bootTime = s.now; s.procs = []; s.nextPid = 1; s.died = []; s.ended = {}; s.sd = { rt: {}, seen: {} }; s.timers = {}; s.logging = false; s.fs.orphans = []; s.fs.mounts = [s.fs.mounts[0]]; s.blk.swaps = []; delete s.httpd; delete s.sshd; delete s.mods; delete s.shutdown;
  if (s.newKernel) { s.hw.kernel = s.newKernel; delete s.newKernel; } s.sd.fstab = sys.vfs.cat("/etc/fstab");
  s.hostname = sys.vfs.cat("/etc/hostname").trim() || "localhost";
  const init = sys.spawn({ cmd: "/usr/lib/systemd/systemd --switched-root --system --deserialize 31", comm: "systemd", ppid: 0, rss: 17400 }); init.pid = 1; s.nextPid = 2;
  for (const k of ["kthreadd", "rcu_gp", "kworker/0:0H", "ksoftirqd/0", "kswapd0", "xfsaild/dm-0"]) sys.spawn({ cmd: `[${k}]`, comm: k, ppid: k === "kthreadd" ? 0 : 2, stat: "S", rss: 0, vsz: 0 });
  s.nextPid = 640;
  sys.log({ id: "kernel", msg: `Linux version ${s.hw.kernel}`, to: "kern" }); sys.log({ id: "kernel", msg: `Command line: BOOT_IMAGE=(hd0,msdos1)/vmlinuz-${s.hw.kernel} root=/dev/mapper/polar-root ro`, to: "kern" });
  const mode = /^SELINUX=(\w+)/m.exec(sys.vfs.cat("/etc/selinux/config"))?.[1]?.toLowerCase();
  s.se.mode = mode === "disabled" ? "Disabled" : mode === "permissive" ? "Permissive" : "Enforcing"; s.se.bools = { ...s.se.saved };
  loadSysctl(sys);
  for (const d of Object.values(s.net.ifaces)) { d.addrs = []; delete d.conn; d.up = true; } s.net.ifaces.lo.addrs = ["127.0.0.1/8"]; s.net.routes = [];
  s.fw.runtime = structuredClone(s.fw.permanent);
  // Filesystems from fstab. A missing device without `nofail` stops the boot.
  let trouble = null;
  for (const e of fstab(sys)) {
    if (e.type === "swap") { const d = canon(sys, e.spec); if (d && s.blk.fs[d]?.type === "swap") s.blk.swaps.push(d); continue; }
    if (e.dir === "/" || e.opts.includes("noauto") || !e.ok) { if (!e.ok) trouble ??= e; continue; }
    if (!sys.vfs.has(e.dir)) sys.vfs.dirs(e.dir);
    const err = mount(sys, e.spec, e.dir, { type: e.type, opts: e.opts });
    ok(`${err ? "Failed to mount" : "Mounted"} ${e.dir}.`, !err);
    if (err && !e.opts.includes("nofail")) trouble ??= e;
  }
  s.target = basename(sys.vfs.find(ETC + "/default.target")?.path ?? "multi-user.target"); s.emergency = null;
  for (const n of ["systemd-journald", "systemd-udevd", "systemd-sysctl"]) { await start(sys, con, n, { dep: true }); }
  if (trouble || s.target === "emergency.target" || s.target === "rescue.target") { s.emergency = trouble ? `Dependency failed for ${trouble.dir}.` : s.target; ok("Dependency failed for Local File Systems.", false); return { lines, emergency: true }; }
  const up = [...wantedBy(sys, "sysinit.target"), ...wantedBy(sys, "basic.target"), ...wantedBy(sys, "sockets.target"), ...wantedBy(sys, "multi-user.target"), ...(s.target === "graphical.target" ? wantedBy(sys, "graphical.target") : []), "systemd-logind.service", "dbus-broker.service", "getty@tty1.service", ...wantedBy(sys, "timers.target")];
  const first = ["dbus-broker.service", "auditd.service", "firewalld.service", "NetworkManager.service", "rsyslog.service"];
  for (const n of [...first.filter(n => up.includes(n)), ...up.filter(n => !first.includes(n))]) {
    const x = await start(sys, con, n, { dep: true }), u = load(sys, n); if (u.path) ok(`${x.code || rt(sys, n).active === "failed" ? "Failed to start" : "Started"} ${val(u, "Unit", "Description", n)}.`, !x.code && rt(sys, n).active !== "failed");
    if (n === "NetworkManager.service") { const seen = new Set(); for (const p of profiles(sys)) if (p.k.connection?.autoconnect !== "false" && !seen.has(p.dev) && activate(sys, p).ok) seen.add(p.dev); }
  }
  for (const n of ["local-fs.target", "network.target", "network-online.target", "basic.target", "sysinit.target", "timers.target", "multi-user.target", ...(s.target === "graphical.target" ? ["graphical.target"] : [])]) set(rt(sys, n), "active", "active", sys);
  for (const e of crontabs(sys)) if (e.reboot && isActive(sys, "crond")) await runCron(sys, con, e);
  await settle(sys, con); ok(`Reached target ${s.target === "graphical.target" ? "Graphical Interface" : "Multi-User System"}.`);
  return { lines, emergency: false };
}
export function loadSysctl(sys, files) {
  const d = sys.vfs.get("/etc/sysctl.d"), out = [];
  for (const f of files ?? [...(d ? [...d.c.keys()].filter(k => k.endsWith(".conf")).sort().map(k => "/etc/sysctl.d/" + k) : []), "/etc/sysctl.conf"]) {
    out.push({ file: f });
    for (const l of sys.vfs.cat(f).split("\n")) { const m = /^\s*([\w.\/-]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !l.trim().startsWith("#")) { const k = m[1].replace(/\//g, "."); if (sys.s.sysctl[k] !== undefined) { sys.s.sysctl[k] = m[2]; out.push({ k, v: m[2] }); } else out.push({ k, bad: true }); } }
  }
  return out;
}
