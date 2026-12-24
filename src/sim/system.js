/** One simulated machine: filesystem, users, processes, logs. All of it lives in `this.s`, which is plain data. */
import { VFS, basename } from "./vfs.js";
import { defaultLabel, newLabel } from "./selinux.js";
import { devices } from "./storage.js";
import { dateLog, G, hash, M } from "./util.js";

const FACILITY = { auth: "/var/log/secure", cron: "/var/log/cron", kern: "/var/log/messages", daemon: "/var/log/messages" };

export class System {
  constructor(state) { this.s = state; this.vfs = new VFS(this); this.memo = {}; }
  clone() { return new System(structuredClone(this.s)); }
  get now() { return this.s.now; }
  tick(ms = 4000) { this.s.now += ms; }
  get host() { return this.s.hostname; }
  /** Deterministic pseudo-random integer, so replays match. */
  rand(n) { this.s.seed = hash("r" + this.s.seed); return this.s.seed % n; }

  /* ---------- users and groups: always read from /etc, so editing the files works ---------- */
  parsed(path, fn) {
    const text = this.vfs.cat(path), m = this.memo[path];
    if (m && m.text === text) return m.rows;
    const rows = text.split("\n").filter(l => l && !l.startsWith("#")).map(l => fn(l.split(":"))).filter(Boolean);
    this.memo[path] = { text, rows };
    return rows;
  }
  users() { return this.parsed("/etc/passwd", f => f.length >= 7 && { name: f[0], uid: +f[2], gid: +f[3], gecos: f[4], home: f[5], shell: f[6] }); }
  groups() { return this.parsed("/etc/group", f => f.length >= 4 && { name: f[0], gid: +f[2], members: f[3].split(",").filter(Boolean) }); }
  shadow() { return this.parsed("/etc/shadow", f => ({ name: f[0], hash: f[1], last: f[2], min: f[3], max: f[4], warn: f[5], inactive: f[6], expire: f[7] })); }
  user(x) { return this.users().find(u => u.name === x || (/^\d+$/.test(x) && u.uid === +x)) ?? null; }
  group(x) { return this.groups().find(g => g.name === x || (/^\d+$/.test(x) && g.gid === +x)) ?? null; }
  uid(name) { const u = this.user(name); if (!u) throw new Error(`no user ${name}`); return u.uid; }
  gid(name) { const g = this.group(name); if (!g) throw new Error(`no group ${name}`); return g.gid; }
  uname(uid) { return this.users().find(u => u.uid === uid)?.name ?? String(uid); }
  gname(gid) { return this.groups().find(g => g.gid === gid)?.name ?? String(gid); }
  groupsOf(name) {
    const u = this.users().find(x => x.name === name); if (!u) return [];
    return [u.gid, ...this.groups().filter(g => g.gid !== u.gid && g.members.includes(name)).map(g => g.gid)];
  }
  inGroup(name, group) { const g = this.group(group); return !!g && this.groupsOf(name).includes(g.gid); }
  cred(name) { const u = this.users().find(x => x.name === name); return u ? { name, uid: u.uid, gid: u.gid, groups: this.groupsOf(name) } : null; }
  /** Rewrite one colon-separated line in /etc/passwd, group or shadow. fn returns the new fields, or null to drop it. */
  editDb(path, name, fn) {
    const n = this.vfs.get(path);
    n.c = n.c.split("\n").flatMap(l => { const f = l.split(":"); if (f[0] !== name || !l) return [l]; const r = fn(f); return r ? [r.join(":")] : []; }).join("\n");
    n.mt = this.now;
  }
  addDb(path, line) { const n = this.vfs.get(path); if (n.c && !n.c.endsWith("\n")) n.c += "\n"; n.c += line + "\n"; n.mt = this.now; }
  shadowOf(name) { return this.shadow().find(x => x.name === name) ?? null; }
  isLocked(name) { const h = this.shadowOf(name)?.hash ?? "!!"; return h.startsWith("!") || h === "*"; }
  /** Days since 1970, the unit /etc/shadow uses. */
  get today() { return Math.floor(this.now / 864e5); }

  /* ---------- SELinux glue ---------- */
  policyLabel(path) { return defaultLabel(this, path); }
  inheritLabel(dir, path) { return newLabel(this, dir, path); }

  /* ---------- disk space ---------- */
  fsOf(mnt) { return this.s.blk.fs[mnt.dev] ?? null; }
  usedSpace(dev) {
    const f = this.s.blk.fs[dev]; if (!f) return 0;
    let t = f.base + this.vfs.weigh(f.root);
    for (const o of this.s.fs.orphans) if (o.dev === dev) t += this.vfs.size(o.node);
    return Math.min(t, f.size);
  }
  freeSpace(mnt) { const f = this.fsOf(mnt); return f ? f.size - this.usedSpace(mnt.dev) : mnt.size ?? Infinity; }

  /* ---------- processes ---------- */
  spawn(o) {
    const pid = this.s.nextPid; this.s.nextPid += 1 + this.rand(7);
    const p = { pid, ppid: 1, user: "root", tty: "?", stat: "Ss", start: this.now, cpu: 0, rss: 9000 + this.rand(9000), vsz: 60000 + this.rand(200000), time: 0, ni: 0, ...o }; if (p.vsz < p.rss) p.vsz += p.rss;
    p.comm = (p.comm ?? basename(p.cmd.split(" ")[0]).replace(/^-|:$/g, "")).slice(0, 15);
    this.s.procs.push(p); return p;
  }
  proc(pid) { return this.s.procs.find(p => p.pid === +pid) ?? null; }
  children(pid) { return this.s.procs.filter(p => p.ppid === pid); }
  listeners() { return this.s.procs.flatMap(p => (p.listen ?? []).map(l => ({ ...l, proc: p }))); }
  portOwner(port, proto = "tcp") { return this.listeners().find(l => l.port === port && l.proto === proto)?.proc ?? null; }

  /** Deliver a signal. Returns false when the process does not exist. */
  signal(pid, sig) {
    const p = this.proc(pid); if (!p) return false;
    if (p.stat.startsWith("Z")) return true;                       // already dead, only its parent can clear it
    if (sig === "STOP" || sig === "TSTP") { p.stat = p.stat.replace(/^[A-Z]/, "T"); p.was ??= p.cpu; p.cpu = 0; return true; }
    if (sig === "CONT") { p.stat = p.stat.replace(/^T/, "S"); if (p.was !== undefined) { p.cpu = p.was; delete p.was; } return true; }
    if (sig === "HUP" && p.hup) return true;
    if (sig !== "KILL" && (p.ignore === "all" || p.ignore?.includes(sig))) return true;
    if (pid === 1 || ["USR1", "USR2", "WINCH", "CHLD", "0"].includes(sig)) return true;
    this.kill(p, sig); return true;
  }
  kill(p, sig = "TERM") {
    const dead = [p];
    // Workers go down with their main process; everything else is handed to PID 1.
    for (const c of this.children(p.pid)) if (c.worker) dead.push(c); else if (c.stat.startsWith("Z")) dead.push(c); else c.ppid = 1;
    this.s.procs = this.s.procs.filter(x => !dead.includes(x));
    const alive = new Set(this.s.procs.flatMap(x => x.files ?? []));
    this.s.fs.orphans = this.s.fs.orphans.filter(o => alive.has(o.node));
    for (const d of dead) (this.s.ended ??= {})[d.comm] = sig;
    for (const d of dead) this.s.died.push({ pid: d.pid, unit: d.unit, comm: d.comm, sig, main: d === p, respawn: d.respawn });
  }

  /** A process that simply ended, together with the commands it was waiting for. */
  drop(p) { this.s.procs = this.s.procs.filter(x => x !== p && !(x.ppid === p.pid && x.worker)); }

  /* ---------- logging ---------- */
  log({ id, pid, unit, pri = 6, msg, to = "daemon", t = this.now }) {
    const e = { t, b: this.s.boot, id, pid, unit, pri, msg, to };
    this.s.journal.push(e);
    if (this.s.logging) {
      const f = this.vfs.get(FACILITY[to]);
      if (f && f.t === "f") { f.c += `${dateLog(t)} ${this.host} ${id}${pid ? `[${pid}]` : ""}: ${msg}\n`; f.mt = t; if (f.sz !== undefined) f.sz += msg.length + 40; }
    }
    return e;
  }

  /* ---------- generated files in /proc ---------- */
  memory() {
    const total = this.s.hw.mem, procs = this.s.procs.reduce((a, p) => a + p.rss * 1024, 0) + 240 * M;
    const used = Math.min(total - 90 * M, procs), cache = Math.min(total - used - 60 * M, 1.4 * G), free = total - used - cache;
    const swapTotal = this.s.blk.swaps.reduce((a, d) => a + this.swapSize(d), 0);
    return { total, used, cache, free, avail: free + cache * 0.92, swapTotal, swapUsed: Math.min(swapTotal, Math.max(0, procs - total + 90 * M)) };
  }
  swapSize(dev) { return this.s.blk.fs[dev]?.size ?? this.vfs.size(this.vfs.get(dev) ?? { t: "f", c: "" }); }
  load() { const c = this.s.procs.reduce((a, p) => a + (p.stat.startsWith("T") ? 0 : p.cpu), 0) / 100; return [c + 0.08, c * 0.94 + 0.06, c * 0.7 + 0.05].map(x => x.toFixed(2)); }
  generate(k) {
    if (k.startsWith("sys/")) return (this.s.sysctl[k.slice(4)] ?? "") + "\n";
    const m = k === "meminfo" && this.memory(), kb = x => String(Math.floor(x / 1024)).padStart(8);
    switch (k) {
      case "meminfo": return `MemTotal:       ${kb(m.total)} kB\nMemFree:        ${kb(m.free)} kB\nMemAvailable:   ${kb(m.avail)} kB\nBuffers:        ${kb(4 * M)} kB\nCached:         ${kb(m.cache)} kB\nSwapTotal:      ${kb(m.swapTotal)} kB\nSwapFree:       ${kb(m.swapTotal - m.swapUsed)} kB\n`;
      case "loadavg": return `${this.load().join(" ")} 1/${this.s.procs.length + 98} ${this.s.nextPid}\n`;
      case "uptime": { const u = (this.now - this.s.bootTime) / 1000; return `${u.toFixed(2)} ${(u * this.s.hw.cpus * 0.97).toFixed(2)}\n`; }
      case "version": return `Linux version ${this.s.hw.kernel} (build@polar) (gcc 11.5.0) #1 SMP PREEMPT_DYNAMIC\n`;
      case "cmdline": return `BOOT_IMAGE=(hd0,msdos1)/vmlinuz-${this.s.hw.kernel} root=/dev/mapper/polar-root ro crashkernel=1G rhgb quiet\n`;
      case "cpuinfo": return Array.from({ length: this.s.hw.cpus }, (_, i) => `processor\t: ${i}\nvendor_id\t: GenuineIntel\nmodel name\t: ${this.s.hw.cpu}\ncpu MHz\t\t: 2300.000\ncache size\t: 25344 KB\n`).join("\n");
      case "swaps": return "Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n" + this.s.blk.swaps.map((d, i) => `${d.padEnd(40)}${d.startsWith("/dev") ? "partition" : "file"}\t${Math.floor(this.swapSize(d) / 1024)}\t\t0\t\t${this.s.blk.pri?.[d] ?? -2 - i}\n`).join("");
      case "partitions": return "major minor  #blocks  name\n\n" + devices(this).map(d => { const [a, b] = d.maj.split(":"); return `${a.padStart(4)} ${b.padStart(8)} ${String(Math.floor(d.size / 1024)).padStart(10)} ${d.type === "lvm" ? "dm-" + b : d.name}\n`; }).join("");
      case "mounts": return this.s.fs.mounts.map(x => `${x.dev} ${x.at} ${x.type} ${x.opts.join(",")} 0 0\n`).join("");
      default: return "";
    }
  }
  accept(k, data) { if (k.startsWith("sys/")) this.s.sysctl[k.slice(4)] = data.trim(); }

  /**
   * Fingerprint of everything an admin command can change, ignoring clocks, logs and PIDs.
   * Two commands are "the same answer" when they leave the same fingerprint.
   */
  digest() {
    const s = this.s, files = [];
    const skip = /^\/(proc|sys|run|var\/log|var\/cache|var\/lib\/rpm|dev)(\/|$)|\/\.bash_history$|^\/etc\/(passwd|shadow|group|gshadow)-$/;
    for (const { node: n, path } of this.vfs.tree(s.fs.mounts[0].root, "/")) {
      if (skip.test(path)) continue;
      files.push([path, n.t, n.m, n.u, n.g, n.se, n.attr ?? "", n.t === "l" ? n.to : "", n.t === "f" && !n.dyn ? `${n.sz ?? ""}:${n.c}` : "", n.acl ? JSON.stringify(n.acl) : "", n.bin ? n.bin.entries?.map(e => e.path).join() ?? "bin" : ""].join("|"));
    }
    const blk = { fs: Object.entries(s.blk.fs).map(([d, f]) => [d, f.type, f.size, f.label]), disks: Object.entries(s.blk.disks).map(([d, x]) => [d, x.label, x.parts.map(p => [p.n, p.size, p.type])]), pv: s.blk.pv, vg: s.blk.vg, swaps: s.blk.swaps };
    const pr = s.procs.map(p => [p.cmd, p.user, p.ni, p.stat[0]].join("|")).sort();
    const un = Object.entries(s.sd.rt).map(([k, v]) => [k, v.active]).filter(x => x[1] !== "inactive").sort();
    const nics = Object.entries(s.net.ifaces).map(([k, v]) => [k, v.up, v.addrs, v.conn]);
    return JSON.stringify([files, blk, pr, un, nics, s.net.routes, s.fw, s.se.mode, s.se.bools, s.se.saved, s.se.fcontext, s.se.ports, s.fs.mounts.map(m => [m.dev, m.at, m.opts]), s.sysctl, Object.keys(s.pkgs).sort(), s.hostname, Object.keys(s.timers).sort(), s.target,
      s.at?.map(j => [j.user, j.cmd]) ?? [], s.tz ?? "", s.tuned ?? "", s.keys ?? [], s.mods ?? [], s.shutdown?.kind ?? "", Object.entries(s.remotes ?? {}).map(([k, r]) => [k, new System(r).digest()])]);
  }
}
