/** Kit: helpers a mission uses to set its scene. Anything can also be done as root with kit.sh(). */
import { addDisk, addLv, addPart, mkfs, mount } from "../sim/storage.js";
import { CREW, addUser, joinGroup } from "../sim/image.js";
import { G, M, dateLog } from "../sim/util.js";
import { HOME, PLAYER } from "./config.js";

const abs = p => p[0] === "/" ? p : `${HOME}/${p}`;

export class Kit {
  constructor(bench) { this.b = bench; this.sys = bench.sys; this.s = bench.sys.s; this.v = bench.sys.vfs; this.G = G; this.M = M; }
  /** Write a file. Relative paths live in the player's home and belong to the player. */
  file(path, content = "", o = {}) { const p = abs(path), mine = p.startsWith(HOME + "/"); if (mine) this.dir(p.slice(0, p.lastIndexOf("/"))); return this.v.put(p, content, { ...(mine ? { u: PLAYER } : {}), m: 0o644, ...o }); }
  dir(path, o = {}) {
    const p = abs(path), mine = p.startsWith(HOME); if (!mine) return this.v.dirs(p, o);
    let cur = ""; for (const part of p.split("/").filter(Boolean)) { cur += "/" + part; if (!this.v.has(cur)) this.v.own(this.v.mkdir(cur) ?? this.v.get(cur), { u: PLAYER, m: 0o755 }); } return this.v.dirs(p, o);
  }
  /** A file that only pretends to be this large. */
  big(path, bytes, o = {}) { return this.file(path, { c: "(binary data)", sz: Math.round(bytes) }, o); }
  zap(path) { this.v.zap(abs(path)); }
  /** Run commands as root, quietly. Throws when one fails, so a broken setup is noticed by the tests. */
  async sh(...cmds) { for (const c of cmds) { const sh = await this.b.session.login("root", { quiet: true }); this.b.log = []; await this.b.session.runSrc(sh, c); const r = this.b.log[this.b.log.length - 1]; if (r?.code) throw new Error(`setup failed: ${c}\n${r.out}${r.err}`); } this.b.con.jobs = []; }
  user(name, o) { addUser(this.sys, name, o); }
  join(user, group) { joinGroup(this.sys, user, group); }
  proc(o) { return this.sys.spawn(o); }
  disk(name, gb, parts = []) { addDisk(this.sys, name, gb * G, parts.length ? { label: "dos" } : {}); for (const p of parts) addPart(this.sys, name, typeof p === "object" ? p : { size: p * G }); }
  mkfs(dev, type = "xfs", label = "") { return mkfs(this.sys, dev, type, label); }
  mount(dev, dir, o = {}) { this.v.dirs(dir); const e = mount(this.sys, dev, dir, o); if (e) throw new Error(e); }
  lv(vg, name, gb) { return addLv(this.sys, vg, name, gb * G); }
  days(n) { return this.sys.now - n * 864e5; }
  log(o) { return this.sys.log(o); }
  /** What the journal still has from before the last start: [[who, level, text], …], the evening before. */
  past(L) { const s = this.sys.s, t = s.bootTime - 5 * 36e5; s.journal.unshift(...L.map(([id, pri, msg], i) => ({ t: t + i * 6e4, b: s.boot - 1, id, pid: id === "kernel" ? 0 : 1, unit: id === "kernel" ? null : "init.scope", pri, msg }))); }
  /** Add lines to a classic log file with believable timestamps. rows: [minutes ago, tag, text]. */
  syslog(path, rows) { const n = this.v.get(path); n.c += rows.map(([ago, tag, text]) => `${dateLog(this.sys.now - ago * 6e4)} ${this.sys.host} ${tag}: ${text}`).join("\n") + "\n"; }
}
export { CREW, G, M };
