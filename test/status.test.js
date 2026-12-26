/** status.js: comfort depends on the core topics, and only on what is known. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { EGGS, PODS } from "../src/game/missions/index.js";
import { CORE, status } from "../src/game/status.js";

const DAY = 864e5, T0 = Date.UTC(2026, 11, 1);
/** Finished bosses, and commands that were still right five days after the first time. */
const save = (ids, known) => ({ v: 1, saved: T0, done: Object.fromEntries(PODS.filter(p => ids.includes(p.id)).map(p => [p.boss.id, { at: T0, hints: [], secs: 60 }])), birds: known ? Object.fromEntries(EGGS.filter(e => ids.includes(e.pod)).map(e => [e.id, { at: T0, n: 2, seen: T0 + 5 * DAY, due: T0 + 17 * DAY, known: true }])) : {} });
test("nothing played", () => { const s = status(null); assert.equal(s.comfortable, false); assert.deepEqual(s.core, { known: 0, of: CORE.length }); assert.ok(s.next && !/[<>]/.test(s.next)); });
test("finished is not known yet", () => { const s = status(save(CORE, false)); assert.equal(s.comfortable, false); assert.ok(s.topics.filter(t => t.core).every(t => t.level === "Played through")); });
test("the core topics are enough", () => { const s = status(save(CORE, true)); assert.equal(s.comfortable, true); assert.ok(s.topics.some(t => !t.core && t.level === "Not started")); });
test("one core topic missing is not enough", () => assert.equal(status(save(CORE.slice(1), true)).comfortable, false));
