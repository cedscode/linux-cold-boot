/**
 * Runs one mission: prepares the machine, watches every command, decides when a step is done.
 * Knows nothing about the screen, so the tests can play every mission from start to finish.
 */
import { Bench } from "../sim/headless.js";
import { System } from "../sim/system.js";
import { Kit } from "./kit.js";
import { Probe, snapshot } from "./checks.js";
import { ROOT, closeTo } from "./close.js";
import { HOME, PLAYER } from "./config.js";
import { FINAL, Usual, moved, stock, tell } from "./harm.js";

/** A machine with the scene set and the first `done` steps already carried out. watch(sys, step): called at the start, after every command, and at the end of every step. */
export async function prepare(mission, done = 0, watch = null) {
  let on = false, at = 0; const b = await Bench.fresh({ after: () => { if (on) watch(b.sys, at); } }); await mission.setup?.(new Kit(b)); b.con.jobs = []; b.con.history = [];
  if (!b.sys.s.emergency) await b.login(); if (watch) { on = true; watch(b.sys, 0); }
  for (at = 0; at < done; at++) { await b.run(...[mission.steps[at].fix].flat()); watch?.(b.sys, at); }
  const { cwd, old, mask } = b.sh; return { sys: new System(b.sys.s), shell: { cwd, old, mask }, jobs: b.con.jobs, history: b.con.history };
}

const USUAL = new WeakMap();
/** What the model answers of a mission change along the way. Worked out once, and only when something broke. */
export function usual(mission) {
  if (!USUAL.has(mission)) USUAL.set(mission, (async () => { let u = null; await prepare(mission, mission.steps.length, (sys, i) => { const x = stock(sys); if (u) u.see(x, i); else u = new Usual(x); }); return u; })());
  return USUAL.get(mission);
}

/** Tries the known answers of a step on a copy of a machine. "shown": one still works, and it is about what gets printed. "done": it is about what gets changed. null: none works there. */
async function rehearse(step, sys, cwd, base) {
  for (const fix of [step.fix, ...step.alt ?? []]) try {
    const b = new Bench(sys.clone()); await b.login(); if (b.sys.vfs.has(cwd)) b.sh.cwd = cwd; const r = await b.run(...[fix].flat());
    if (await step.check(new Probe(b.sys, r, base))) return await step.check(new Probe(b.sys, { ...r, out: "", err: "" }, base)) ? "done" : "shown";
  } catch { /* not this one, then */ } return null;
}
const quiet = async (step, p) => { try { return !!await step.check(p); } catch { return false; } };   // asked too early, a check may stumble
const REWIND = /\bRewind\b/, NOTHING = { line: "", out: "", err: "", code: 0, trace: [] }, LOOKS = new WeakMap();
/** A fresh login. */
const SEAT = { cwd: HOME, user: PLAYER, con: { jobs: [] } };
/** Is step i about looking at something? Then the folder to look from, otherwise null. Tried once, on the machine that the model answers leave behind. */
function lookout(mission, i) {
  if (!LOOKS.has(mission)) LOOKS.set(mission, []); const L = LOOKS.get(mission);
  return L[i] ??= prepare(mission, mission.boss ? 0 : i).then(async p => await rehearse(mission.steps[i], p.sys, p.shell.cwd, snapshot(p.sys)) === "shown" ? p.shell.cwd : null);
}

export class MissionRun {
  /** hooks: pass(index, step, gone), near(text, harm), win(). Boss objectives can fall in any order. gone: nothing was left to look at, so the step counts. */
  constructor(mission, hooks = {}) { this.m = mission; this.hooks = hooks; this.done = mission.steps.map(() => false); this.i = 0; this.tries = 0; this.near = null; this.busy = Promise.resolve(); }
  get step() { return this.m.steps[this.i] ?? null; }
  get won() { return this.done.every(Boolean); }
  async start(done = 0) {
    const L = Array.isArray(done) ? done : Array.from({ length: this.m.steps.length }, (_, i) => i < done), n = L.lastIndexOf(true) + 1, inOrder = L.slice(0, n).every(Boolean);
    const p = await prepare(inOrder ? this.m : { ...this.m, steps: this.m.steps.filter((_, i) => L[i]) }, inOrder ? n : L.filter(Boolean).length);
    this.done = L.slice(); this.i = this.next(); this.sys = p.sys; await this.begin({ ...SEAT, cwd: p.shell.cwd, con: { jobs: p.jobs } }); return p;
  }
  next() { const i = this.done.indexOf(false); return i < 0 ? this.done.length : i; }
  /** A step begins. sh: the shell that the player sits in. What is true already, nobody has to be told. */
  async begin(sh = SEAT) { this.base = snapshot(this.sys); this.tries = 0; this.near = null; this.had = stock(this.sys); this.hurt = new Set(); this.met = {}; this.told = false; this.cwd = sh.cwd; this.nears = await this.remarks(new Probe(this.sys, { ...NOTHING, sh }, this.base)); this.before = await this.later(sh); }
  /** What broke since this step began, as { kind: [name, …] }. A mission or a step can name what may go as well: free. i: the step, or null when they can fall in any order. */
  async harm(p, i) {
    try {
      const now = stock(this.sys); if (!moved(this.had, now).length) return {}; const u = await usual(this.m), met = [];
      if (i !== null) for (const j of u.ahead(this.had, now, i)) try { if (await this.m.steps[j].check(p)) met.push(j); } catch { /* not reached, then */ }
      return u.harm(this.had, now, [this.m, ...this.m.steps].flatMap(x => x.free ?? []), i, met);
    }
    catch (e) { this.hooks.bug?.(e, this.step); return {}; }   // a mistake in here must never hold a player back
  }
  /** Is the goal met? Also by an earlier command that only had to wait until the damage was undone. */
  /** gone: the number of a later step that takes away what this one asks about. Whoever got that far has found it. */
  async moot(i, p) { const n = this.m.steps[i].gone; return !!n && (this.m.boss ? this.done[n - 1] : await quiet(this.m.steps[n - 1], p)); }
  /** Later steps whose goal is reached by now, no matter which folder you are in. */
  async later(sh = {}) {
    const S = new Set(), p = new Probe(this.sys, { ...NOTHING, sh: Object.create(sh, { cwd: { value: this.cwd } }) }, this.base); if (!this.m.boss) for (let j = this.i + 1; j < this.m.steps.length; j++) if (await quiet(this.m.steps[j], p)) S.add(j); return S;
  }
  /** Nobody should look for something that is not there any more. True if an open step asks for just that. */
  async lost() {
    if (this.sys.s.emergency) return false;
    for (const [i, s] of this.m.steps.entries()) if (this.m.boss ? !this.done[i] && !s.gone : i === this.i) { const cwd = await lookout(this.m, i); if (cwd !== null && !await rehearse(s, this.sys, cwd, this.base)) return true; } return false;
  }
  async meets(i, p) { const s = this.m.steps[i], r = this.met[i]; return await this.ok(s, p) || (!!r && r !== p.rec && await this.ok(s, new Probe(this.sys, r, this.base))); }
  /** Called after every command, and after every reboot. One at a time, in order. */
  async after(rec, sys) { this.busy = this.busy.then(() => this.look(rec, sys)); return this.busy; }
  async look(rec, sys) {
    if (this.won) return; if (sys) this.sys = sys; let p = new Probe(this.sys, rec, this.base), hit = false, held = false; const H = await this.harm(p, this.m.boss ? null : this.i), hurt = Object.keys(H).length > 0;
    if (this.m.boss) {
      for (const [i, s] of this.m.steps.entries()) if (!this.done[i] && await this.meets(i, p)) { if (hurt) { held = true; this.met[i] ??= p.rec; continue; } this.done[i] = hit = true; this.hooks.pass?.(i, s); }
      for (const [i, s] of this.m.steps.entries()) if (!this.done[i] && await this.moot(i, p)) { this.done[i] = hit = true; this.hooks.pass?.(i, s, true); }
      this.i = this.next();
    } else for (let gone = false; this.step && (await this.meets(this.i, p) || (gone = await this.moot(this.i, p))); gone = false) {
      const s = this.step, i = this.i; if (hurt) { held = true; this.met[i] ??= p.rec; break; } this.done[i] = hit = true; this.i = this.next(); this.hooks.pass?.(i, s, gone);
      // One command may finish several steps, but a step about what is printed needs its own command.
      p = new Probe(this.sys, { ...NOTHING, sh: rec?.sh }, this.base);
    }
    if (hit) { if (this.won) this.hooks.win?.(); else await this.begin(rec?.sh); return; }
    const last = this.hurt; this.hurt = new Set(FINAL.flatMap(k => (H[k] ?? []).map(x => `${k} ${x}`))); if (held) { this.tries++; this.near = this.sys.s.emergency ? "That part is right now. But the server is only half started. Type `reboot`, and everything else comes up too." : tell(H, true); this.hooks.near?.(this.near, true); return; }
    const boot = !rec && !!this.sys.s.boot; if (boot ? !p.booted : !rec?.line?.trim() || !(rec.trace.length || rec.err)) return; this.tries++;   // an error without a command: the shell could not open a file
    // On a boss, several steps may have something to say. The one that says something new is talking about this command.
    const was = this.nears, now = this.nears = await this.remarks(p), fresh = [...now].find(([i, t]) => was.get(i) !== t)?.[1] ?? null; let own = fresh ?? [...now.values()][0] ?? null;
    if (boot) { const why = this.sys.s.emergency; this.near = why ? stopped(why) : own; if (this.near) this.hooks.near?.(this.near, !!why); return; }
    const any = !this.m.boss && this.step ? closeTo(this.step, p, this.cwd) : null; if (any === ROOT && !/root|sudo/i.test(own ?? "")) own = any;
    const harm = !fresh && own !== ROOT && [...this.hurt].some(x => !last.has(x)), blind = !harm && !REWIND.test(own ?? "") && own !== ROOT && !(own && this.told) && await this.lost(); if (blind && this.m.boss) this.told = true;
    const early = !harm && !blind && !own ? [...await this.later(rec.sh)].find(j => !this.before.has(j)) : undefined; if (early !== undefined) this.before.add(early);   // told once is enough
    this.near = harm ? tell(H, false) : early !== undefined ? `You are ahead of me. That was step ${early + 1}, and step ${this.i + 1} is still open.` : blind ? this.m.boss ? "Something that you still have to show is gone now. Rewind brings it back." : "What this step wants to see is gone now. Rewind brings it back." : own ?? any; this.hooks.near?.(this.near, harm || REWIND.test(this.near ?? ""));
  }
  /** What the open steps say about this moment: step number -> sentence. Without p: before anything was typed. */
  async remarks(p = new Probe(this.sys, null, this.base)) {
    const M = new Map(); for (const [i, s] of this.m.steps.entries()) if (s.near && (this.m.boss ? !this.done[i] : i === this.i)) { const t = await Promise.resolve(p).then(s.near).catch(() => null); if (t) M.set(i, t); } return M;
  }
  async ok(step, p) { try { return !!(await step.check(p)); } catch (e) { this.hooks.bug?.(e, step); return false; } }
}

/** What to say when the server did not come up all the way. */
const stopped = why => !why ? null : /^Dependency/.test(why) ? "The start stopped halfway: a line in /etc/fstab asks for something that is not there. You are root here. Fix that line, then type `reboot`. Or take Rewind." : `It came up in ${why.split(".")[0]} mode, the smallest one, because that is its default target now. Set it back to multi-user.target, then type \`reboot\`. Or take Rewind.`;

/** Build a step. hints: [question, which tool, which option]. fix: what a pro would type. */
export const step = (goal, hints, fix, why, check, o = {}) => ({ goal, hints, fix, why, check, ...o });
