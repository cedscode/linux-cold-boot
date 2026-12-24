/** Spaced recall. An answer is right when it does to the machine what the reference answer does, or prints the same, and breaks nothing else. */
import { Bench } from "../sim/headless.js";
import { strip } from "../sim/util.js";
import { Probe, snapshot } from "./checks.js";
import { closeTo } from "./close.js";
import { moved, stock, tell } from "./harm.js";
import { Kit } from "./kit.js";
import { usual } from "./run.js";

const DAY = 864e5;
/** Days until the next look, by how often it was remembered. The first one is the 48-hour test. */
export const GAPS = [2, 5, 12, 30, 75];
/** Questions in one huddle: about a minute. */
export const ROUND = 6;

export async function machineFor(egg) { const b = await Bench.fresh(); await egg.setup?.(new Kit(b)); return b.sys; }
const norm = s => strip(s).replace(/[ \t]+$/gm, "").trim();

/** The order of accounts, groups and members means nothing. */
const sorted = s => s.split("\n").map(l => l.replace(/[^:]*$/, m => m.split(",").sort().join())).sort().join("\n");
/** The state of a machine as a Map, with one entry for each thing that can change by itself. */
function facts(sys) {
  const [files, blk, procs, units, ...rest] = JSON.parse(sys.digest()), M = new Map(), n = {};
  for (const f of files) { const i = f.indexOf("|"), path = f.slice(0, i); M.set(`file ${path}`, /^\/etc\/(?:passwd|shadow|group|gshadow)$/.test(path) ? sorted(f.slice(i)) : f.slice(i)); } for (const p of procs) M.set(`process ${p} ${n[p] = (n[p] ?? 0) + 1}`, "");
  for (const [k, v] of units) M.set(`unit ${k}`, v); for (const [k, v] of Object.entries(blk)) M.set(`disk ${k}`, JSON.stringify(v)); rest.forEach((x, i) => M.set(`more ${i}`, JSON.stringify(x))); return M;
}
const JOB = new WeakMap(), job = egg => JOB.get(egg) ?? JOB.set(egg, { setup: egg.setup, steps: [{ fix: egg.fix }] }).get(egg);

/** One question while it is open. It remembers the way so far, so a wrong try does not spoil the right one after it. */
export class Quiz {
  /** before: the machine as it was when the question was asked. */
  constructor(egg, before) { this.egg = egg; this.start = before; this.past = [before]; this.met = false; this.refs = new Map(); this.had = stock(before); }
  /** Judge the last command. good: that counts. oops: a sentence about something that broke on the way, or null. near: how close a wrong try was, or null. */
  async after(rec, sys) {
    const now = stock(sys), met = this.met || await this.matches(rec, sys), H = moved(this.had, now).length ? (await usual(job(this.egg))).harm(this.had, now, this.egg.free ?? [], met ? 0 : null) : {}, hurt = Object.keys(H).length > 0;
    this.met = met && hurt;   // it counts as soon as the damage is undone
    this.past.push(sys.clone()); if (this.past.length > 4) this.past.splice(1, 1); return { good: met && !hurt, oops: hurt ? tell(H, met, "A fresh machine brings") : null, near: met || hurt ? null : closeTo(this.egg, new Probe(sys, rec, null)) };
  }
  /** The reference answer, given on a copy of this machine, in a terminal of the same width. */
  async ref(from) {
    if (!this.refs.has(from)) { const b = new Bench(from.clone()), was = facts(from); b.io.cols = this.cols; await b.login(); const rec = await b.run(...[this.egg.fix].flat()); this.refs.set(from, { was, rec, goal: facts(b.sys) }); if (this.refs.size > 6) this.refs.delete([...this.refs.keys()][1]); }
    return this.refs.get(from);
  }
  async matches(rec, sys) {
    const { cols } = new Probe(sys, rec, null); if (cols !== this.cols) { this.cols = cols; this.refs.clear(); }
    if (this.egg.same) try { return !!(await this.egg.same(new Probe(sys, rec, snapshot(this.start)))); } catch { return false; }
    const now = facts(sys), prev = this.past.at(-1), changed = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k));
    if (!changed((await this.ref(this.start)).was, (await this.ref(this.start)).goal).length) {   // a question about what is printed
      const { rec: want } = await this.ref(prev), was = facts(prev); return (!rec.err || !!want.err) && norm(rec.out) !== "" && norm(rec.out) === norm(want.out) && [...was].every(([k, v]) => now.get(k) === v);
    }
    for (const from of new Set([this.start, ...this.past])) {   // a question about what is done: seen from the start, or from a later point
      const { was, goal } = await this.ref(from), D = changed(was, goal); if (D.length && D.every(k => now.get(k) === goal.get(k)) && [...goal.keys()].every(k => !k.startsWith("process ") || now.has(k))) return true;
    } return false;
  }
}
/** Play typed answers on a copy. Used by the tests. */
export async function attempt(egg, feed) { const before = await machineFor(egg), b = new Bench(before.clone()); await b.login(); const rec = await b.run(...[feed].flat()); return (await new Quiz(egg, before).after(rec, b.sys)).good; }

/** After an answer: move the bird along, or bring it back sooner. */
export function schedule(bird, good, now = Date.now()) {
  const n = bird?.n ?? 0, stage = good ? Math.min(n + 1, GAPS.length) : 0;
  return { ...bird, n: stage, due: now + (good ? GAPS[Math.min(stage, GAPS.length - 1)] : 1) * DAY, seen: now, miss: (bird?.miss ?? 0) + (good ? 0 : 1), known: bird?.known || (good && now - (bird?.at ?? now) >= 1.8 * DAY) || false };
}
export const hatch = (now = Date.now()) => ({ at: now, n: 0, due: now + GAPS[0] * DAY, miss: 0, known: false });
/** Birds that want to be asked, most overdue first. */
export const due = (birds, now = Date.now()) => Object.entries(birds).filter(([, b]) => b.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);
