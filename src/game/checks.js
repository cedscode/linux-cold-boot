/**
 * Probe: what a mission step can ask about the machine.
 * Steps look at the result, not at the keystrokes, so any command that gets there counts.
 */
import { Bench } from "../sim/headless.js";
import { httpGet } from "../sim/web.js";
import { enabledState, isActive, load } from "../sim/systemd.js";
import { strip } from "../sim/util.js";
import { HOME, PLAYER } from "./config.js";

/** Files where people add one line and must not lose the others. */
const SHARED = ["/etc/fstab", "/etc/hosts", "/etc/motd"];
/** What a machine looked like before the player did anything. */
export const snapshot = sys => ({ boot: sys.s.boot, now: sys.now, was: Object.fromEntries(SHARED.map(f => [f, sys.vfs.cat(f, "")])) });
export const LOST = "Your line is in, but other lines of that file are gone. `tee` needs `-a` to add, without it the file is written over. Rewind brings them back.";

const EMPTY = { line: "", out: "", err: "", code: 0, trace: [] };
const abs = p => p[0] === "/" ? p : `${HOME}/${p}`;

export class Probe {
  constructor(sys, rec, base = {}) { this.sys = sys; this.s = sys.s; this.v = sys.vfs; this.rec = rec ?? EMPTY; this.base = base; }

  /* ---------- the last command ---------- */
  get out() { return strip(this.rec.out); }
  /** How wide the terminal is that the last command was typed in. Some lists look different in another one. */
  get cols() { return this.rec.sh?.con?.io?.cols ?? 100; }
  get err() { return strip(this.rec.err); }
  /** Every pattern shows up in what was printed. */
  saw(...xs) { const t = this.out; return xs.every(x => x instanceof RegExp ? x.test(t) : t.includes(x)); }
  typed(re) { return re.test(this.rec.line); }
  /** A command ran and succeeded. name: string or list. re: tested against its arguments. */
  ran(name, re) { const N = [name].flat(); return this.rec.trace.some(x => N.includes(x.name) && x.code === 0 && (!re || re.test(x.args.join(" ")))); }
  tried(name, re) { const N = [name].flat(); return this.rec.trace.some(x => N.includes(x.name) && (!re || re.test(x.args.join(" ")))); }
  /** A command ran with all of these one-letter options, in any order or grouping. */
  flags(name, letters) { const N = [name].flat(); return this.rec.trace.some(x => { if (!N.includes(x.name)) return false; const f = x.args.filter(a => /^-[A-Za-z0-9]+$/.test(a)).join(""); return [...letters].every(l => f.includes(l)); }); }
  get cwd() { return this.rec.sh?.cwd ?? null; }
  get who() { return this.rec.sh?.user ?? null; }

  /* ---------- files ---------- */
  has(path) { return this.v.has(abs(path)); }
  dir(path) { return this.v.isDir(abs(path)); }
  text(path) { return this.v.cat(abs(path), ""); }
  lines(path) { return this.text(path).split("\n").filter(l => l.trim()); }
  /** Every line this shared file had before is still in it. */
  kept(path) { const L = new Set(this.lines(path).map(l => l.trim())); return (this.base.was?.[path] ?? "").split("\n").every(l => !l.trim() || L.has(l.trim())); }
  mode(path) { const n = this.v.get(abs(path)); return n ? (n.m & 0o7777).toString(8) : null; }
  owner(path) { const n = this.v.get(abs(path)); return n ? `${this.sys.uname(n.u)}:${this.sys.gname(n.g)}` : null; }
  label(path) { return this.v.get(abs(path))?.se ?? null; }
  /** Every path under a folder, as { path, node }. */
  under(path) { const w = this.v.find(abs(path)); return w ? [...this.v.tree(w.node, w.path)] : []; }
  can(user, path, how) { const n = this.v.get(abs(path)); return !!n && this.v.can(n, this.sys.cred(user), how); }

  /* ---------- people ---------- */
  user(name) { return this.sys.user(name); }
  member(user, group) { return !!this.sys.user(user) && this.sys.inGroup(user, group); }

  /* ---------- services, processes, network ---------- */
  active(unit) { return isActive(this.sys, unit); }
  enabled(unit) { return enabledState(this.sys, load(this.sys, unit).name) === "enabled"; }
  procs(comm) { return this.s.procs.filter(p => p.comm === comm || p.cmd.split(" ")[0].split("/").pop() === comm); }
  /** The signal that ended a program: "TERM", "KILL", … or null. */
  ended(comm) { return this.s.ended?.[comm] ?? null; }
  /** The firewall lets one of these in, in the zone that is in use. when: "runtime" is now, "permanent" is after a reload. */
  lets(when, ...names) { const z = this.s.fw[when][this.s.fw.zone]; return names.some(n => z?.services?.includes(n) || z?.ports?.includes(n)); }
  mounted(dir) { return this.s.fs.mounts.find(m => m.at === dir) ?? null; }
  get booted() { return this.s.boot > (this.base.boot ?? Infinity); }
  /** Fetch a page the way a crew member's laptop would. */
  page(url, from = "outside") { const r = httpGet(this.sys, url, from); return r.err ? { status: 0, body: "", why: r.msg } : r; }

  /** Try something on a copy of the machine. The real one does not notice. */
  async try(...feed) { const b = new Bench(this.sys.clone()); b.io.cols = this.cols; let r = null; try { await b.login(); r = await b.run(...feed); } catch { /* nobody can log in there any more */ } return { ...r, out: strip(r?.out ?? ""), err: strip(r?.err ?? ""), sys: b.sys, probe: new Probe(b.sys, r, this.base) }; }
}
export { HOME, PLAYER };
