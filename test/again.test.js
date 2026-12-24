/** Another round: finished missions come back, from memory, and with longer and longer breaks. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, PODS, byId } from "../src/game/missions/index.js";
import { BREAKS, LOOKED, SOON, alone, solid } from "../src/game/again.js";
import * as P from "../src/game/progress.js";
import { Play } from "../src/game/play.js";

const DAY = 864e5, T0 = new Date(2026, 5, 21, 12).getTime(), n = byId.a1.steps.length, clean = Array(n).fill(0), hard = Array(n).fill(4), once = () => P.finish(P.fresh(), "a1", { hints: hard, secs: 400, now: T0 }).p, again = (p, now, o = {}) => P.finish(p, "a1", { hints: clean, secs: 120, now, ...o });

test("a finished mission comes back after three days, a boss after seven, and the breaks grow", () => {
  let p = once(); assert.deepEqual(p.reps.a1, { n: 0, due: T0 + 3 * DAY, times: 0 }); assert.deepEqual(P.back(p, T0 + 2.9 * DAY), []); assert.deepEqual(P.back(p, T0 + 3 * DAY), ["a1"]); let t = T0;
  for (const [i, gap] of BREAKS.mission.slice(1).entries()) { t = p.reps.a1.due + DAY; p = again(p, t).p; assert.equal(p.reps.a1.due, t + gap * DAY, `round ${i + 1}`); } t = p.reps.a1.due; p = again(p, t).p; assert.equal(p.reps.a1.due, t + BREAKS.mission.at(-1) * DAY, "the last break repeats"); assert.equal(p.reps.a1.times, BREAKS.mission.length);
  const boss = PODS[0].boss.id; assert.equal(P.finish(P.fresh(), boss, { now: T0 }).p.reps[boss].due, T0 + 7 * DAY);
});
test("the first time stays on record, and the best time counts", () => {
  const p = once(), r = again(p, T0 + 4 * DAY, { secs: 90 }); assert.equal(r.again, true); assert.deepEqual(r.hatched, []); assert.deepEqual(r.p.done, p.done); assert.equal(r.p.reps.a1.best, 90); assert.deepEqual(P.lastHints(r.p, "a1"), clean); const q = again(r.p, T0 + 20 * DAY, { secs: 200 }).p; assert.equal(q.reps.a1.best, 90); assert.equal(q.reps.a1.times, 2);
  const boss = PODS[0].boss.id, b = P.finish(P.finish(P.fresh(), boss, { now: T0 }).p, boss, { now: T0 + DAY, storm: true }).p; assert.equal(b.done[boss].storm, true); assert.equal(b.done[boss].at, T0);
});
test("a round with much help comes back in two days, and looking it up is help", () => {
  assert.equal(alone([0, 1, 2, 3, 4, LOOKED]), 2); assert.equal(solid([0, 0, 0, 4]), true); assert.equal(solid([0, 0, 4]), false); const t = T0 + 3 * DAY; let p = again(once(), t, { hints: hard }).p; assert.deepEqual([p.reps.a1.n, p.reps.a1.due], [0, t + SOON * DAY]);
  p = again(once(), t, { looks: clean.map(() => true) }).p; assert.deepEqual(p.reps.a1.hints, clean.map(() => LOOKED)); assert.equal(p.reps.a1.due, t + SOON * DAY); assert.equal(P.helpWord(p.reps.a1.hints), "the command book"); const far = again(again(again(once(), t).p, t + 8 * DAY).p, t + 29 * DAY, { hints: hard }).p; assert.equal(far.reps.a1.n, 0);
});
test("a round ahead of its time is practice: a good one moves nothing, a hard one brings it back sooner", () => {
  const p = once(), good = again(p, T0 + 3600e3).p; assert.equal(good.reps.a1.due, p.reps.a1.due); assert.equal(good.reps.a1.n, 0); assert.equal(good.reps.a1.times, 1); assert.equal(again(p, T0 + 3600e3, { hints: hard }).p.reps.a1.due, T0 + 3600e3 + SOON * DAY); const late = T0 + 2.5 * DAY; assert.equal(again(p, late, { hints: hard }).p.reps.a1.due, p.reps.a1.due, "never later than planned");
});
test("one round a day gets the big button, and it can be sent away", () => {
  const p = P.finish(once(), "a2", { now: T0 }).p, t = T0 + 5 * DAY; assert.equal(P.warmUp(p, T0 + DAY), null); assert.equal(P.warmUp(p, t).id, "a1"); assert.equal(P.warmUp({ ...p, skip: P.dayOf(t) }, t), null); assert.equal(P.warmUp({ ...p, skip: P.dayOf(t) }, t + DAY).id, "a1");
  const q = again(p, t).p; assert.equal(P.warmUp(q, t + 60e3), null, "not a second one on the same day"); assert.equal(P.nextRound(q, t + 60e3).id, "a2", "but it is there for whoever wants more"); assert.equal(P.warmUp(q, t + DAY).id, "a2");
  const busy = P.mark(p, "a3", { done: byId.a3.steps.map((_, i) => i === 0), hints: [], secs: 9 }); assert.equal(P.warmUp(busy, t), null, "an open mission comes first"); const half = P.mark(p, "a2", { done: byId.a2.steps.map((_, i) => i === 0), hints: [], secs: 9 }); assert.equal(P.openRound(half).id, "a2"); assert.equal(P.nextRound(half, t).id, "a2"); assert.equal(P.nextUp(half).id, "a3");
  // A round that was left open comes first, until it is sent away. Its steps are kept.
  assert.equal(P.roundNow(half, t).id, "a2"); assert.equal(P.roundNow({ ...half, skip: P.dayOf(t) }, t).id, "a2"); const away = P.notToday(half, t); assert.equal(P.roundNow(away, t), null); assert.deepEqual(away.at, half.at); assert.equal(P.nextUp(away).id, "a3"); assert.equal(P.roundNow(P.notToday(p, t), t), null); assert.equal(P.roundNow(P.notToday(p, t), t + DAY).id, "a1"); assert.equal(P.roundNow(P.fresh(), t), null);
  assert.equal(P.best(p, "a1"), 400); assert.equal(P.best(q, "a1"), 120); assert.equal(P.roundMins(q, byId.a1), 2); assert.equal(P.roundMins(p, byId.a1), Math.min(7, byId.a1.mins));
  assert.equal(P.nextRound(P.fresh()), null); assert.equal(P.nextRound(again(p, T0 + 60e3).p, T0 + DAY).id, "a2", "nothing due: the one that was longest ago");
});
test("saved games from before get their rounds, and broken ones do no harm", () => {
  const { reps, ...old } = JSON.parse(JSON.stringify(once())); assert.ok(reps); assert.deepEqual(P.normalize(old).reps.a1, { n: 0, due: T0 + 3 * DAY, times: 0 }); const p = again(once(), T0 + 4 * DAY, { looks: [true] }).p; assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(p))), p);
  for (const bad of [5, [], { a1: 3 }, { a1: { due: "x" } }, { zz: { due: 1 } }]) assert.deepEqual(P.normalize({ ...old, reps: bad }).reps.a1, { n: 0, due: T0 + 3 * DAY, times: 0 }); assert.equal(P.normalize({ ...old, skip: "2026-06-21" }).skip, "2026-06-21"); assert.equal(P.normalize({ ...old, skip: 7 }).skip, null);
  const a = { ...once(), saved: 1 }, b = { ...again(once(), T0 + 4 * DAY).p, saved: 2 }; assert.equal(P.merge(a, b).reps.a1.times, 1); assert.equal(P.merge({ ...b, saved: 1 }, { ...a, saved: 2 }).reps.a1.times, 1, "the copy with the later round wins"); assert.equal(P.normalize(P.mark(b, "a2", { done: byId.a2.steps.map(() => false), hints: [], secs: 1, looks: byId.a2.steps.map((_, i) => i === 1) })).at.a2.looks[1], true);
});
test("looking something up is free the first time, and counted later", () => {
  const seen = [], first = new Play(ALL[0], { onSave: s => seen.push(s) }), later = new Play(ALL[0], { again: true, onSave: s => seen.push(s) }); first.look(); assert.equal(seen.length, 0); later.look(); later.look(); assert.equal(seen.length, 1); assert.deepEqual(seen[0].looks, ALL[0].steps.map((_, i) => i === 0)); assert.deepEqual(new Play(ALL[0], { again: true, saved: seen[0] }).looks, seen[0].looks); assert.notEqual(first.say.text, later.say.text);
});
