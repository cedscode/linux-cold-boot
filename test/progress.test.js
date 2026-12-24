import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS, byId } from "../src/game/missions/index.js";
import * as P from "../src/game/progress.js";

const DAY = 864e5, T0 = Date.UTC(2026, 5, 21, 12);
test("a new player starts at the first mission, in the cold", () => { const p = P.fresh(); assert.equal(P.nextUp(p).id, "a1"); assert.equal(P.degrees(p), -30); assert.equal(P.nextWake(p), null); assert.deepEqual(P.waiting(p), []); });
test("finishing a mission lights a window, hatches its eggs and moves on", () => {
  const r = P.finish(P.mark(P.fresh(), "a1", { done: [true], hints: [], secs: 3 }), "a1", { hints: [0, 1], secs: 200, now: T0 }); assert.deepEqual(r.hatched, byId.a1.eggs.map(e => e.id)); assert.equal(r.p.at.a1, undefined); assert.equal(r.p.stop, null); assert.equal(P.nextUp(r.p).id, "a2"); assert.ok(P.degrees(r.p) > -30); assert.deepEqual(P.windows(r.p, PODS[0]).slice(0, 2), [true, false]);
  assert.deepEqual(P.waiting(r.p, T0 + DAY), []); assert.equal(P.waiting(r.p, T0 + 2 * DAY + 1).length, r.hatched.length); assert.equal(P.finish(r.p, "a1", { now: T0 + 5 }).again, true); assert.deepEqual(P.finish(r.p, "a1", { now: T0 + 5 }).hatched, []);
});
test("a bird is known when it is remembered after 48 hours, and comes back sooner after a miss", () => {
  let { p } = P.finish(P.fresh(), "a1", { now: T0 }); const id = byId.a1.eggs[0].id; p = P.recall(p, id, true, T0 + 2 * DAY); assert.equal(P.known(p), 1); assert.equal(P.waiting(p, T0 + 3 * DAY).includes(id), false); p = P.recall(p, id, false, T0 + 9 * DAY); assert.equal(p.birds[id].known, true); assert.ok(P.waiting(p, T0 + 10 * DAY + 1).includes(id)); assert.equal(p.birds[id].miss, 1);
});
test("testing out: the boss alone clears the pod and wakes all its eggs", () => { const r = P.finish(P.fresh(), PODS[1].boss.id, { now: T0 }); assert.equal(r.skipped, PODS[1].missions.length); assert.equal(r.hatched.length, PODS[1].missions.flatMap(m => m.eggs).length); assert.deepEqual(r.p.tested, ["radio"]); assert.equal(P.nextUp(r.p).id, "c1"); });
test("an open mission is picked up again", () => { const p = P.mark(P.finish(P.fresh(), "a1", { now: T0 }).p, "g2", { done: byId.g2.steps.map((_, i) => i === 0), hints: [], secs: 60 }); assert.equal(P.nextUp(p).id, "g2"); assert.equal(P.nextUp(P.forget(p, "g2")).id, "a2"); });
test("everything done and known is +21 degrees", () => { let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; assert.equal(Object.keys(p.birds).length, EGGS.length); for (const e of EGGS) p = P.recall(p, e.id, true, T0 + 3 * DAY); assert.equal(P.degrees(p), 21); assert.equal(P.nextUp(p), null); });
test("damaged save files never break the game", () => { for (const bad of [null, 5, "x", [], { done: 7, birds: [1], at: { a1: { done: [1] } }, settings: { volume: "loud" }, days: [3], nights: [null] }]) { const p = P.normalize(bad); assert.equal(P.nextUp(p).id, "a1"); assert.equal(p.settings.volume, P.SETTINGS.volume); } const good = P.finish(P.fresh(), "a1", { hints: [2], now: T0 }).p; assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(good))), good); });
test("two copies are joined without losing anything", () => { const a = { ...P.finish(P.fresh(), "a1", { now: T0 }).p, saved: 1, days: ["2026-06-21"] }, b = { ...P.finish(P.fresh(), "b1", { now: T0 }).p, saved: 2, days: ["2026-06-22"] }, m = P.merge(a, b); assert.ok(m.done.a1 && m.done.b1); assert.equal(m.days.length, 2); assert.deepEqual(Object.keys(P.merge(b, a).done).sort(), ["a1", "b1"]); });
test("days only count up", () => { let p = P.visit(P.fresh(), T0); p = P.visit(p, T0 + 1000); assert.equal(p.days.length, 1); p = P.visit(p, T0 + 9 * DAY); assert.equal(p.days.length, 2); });
test("field notes are five lines", () => { const p = P.finish(P.fresh(), "a1", { hints: [0, 3], now: T0 }).p; const n = P.note(p, byId.a1); assert.equal(n.length, 5); assert.equal(n[3][1], "the option"); assert.match(P.notesMarkdown(p), /## Airlock/); assert.equal(P.span(20), "20 s"); assert.equal(P.span(400), "7 min"); });
