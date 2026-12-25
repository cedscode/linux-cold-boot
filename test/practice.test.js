/** Daily and weekly practice: it aims at the weak spots, it adds up, and Claude can steer it. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { byId, eggById } from "../src/game/missions/index.js";
import { stepCards } from "../src/game/book.js";
import { noCoach, readCoach, tidy } from "../src/game/drills.js";
import * as P from "../src/game/progress.js";
import { SURE, TODAY, TWICE, WEEKLY, doneToday, doneWeekly, missionPlayed, noteDrill, openToday, openWeekly, planned, weak, weekOf } from "../src/game/practice.js";

const DAY = 864e5, T0 = new Date(2026, 5, 1, 20).getTime(), root = fileURLToPath(new URL("..", import.meta.url)); // a Monday
/** A step whose own command can be asked, and a save where that step needed the answer. */
const at = byId.a2.steps.findIndex((_, i) => eggById[stepCards("a2", i)[0]?.id]?.mission === "a2"), HARD = stepCards("a2", at)[0].id;
const played = () => { const p = P.finish(P.fresh(), "a1", { now: T0 }).p; return P.finish(p, "a2", { hints: byId.a2.steps.map((_, i) => i === at ? 4 : 0), now: T0 }).p; };

test("nothing finished: nothing to practise", () => { const p = planned(P.fresh(), noCoach, T0); assert.deepEqual([p.practice.today, p.practice.weekly, p.practice.mission], [[], [], null]); });
test("the command that needed the answer comes first, and so does its mission", () => {
  const p = planned(played(), noCoach, T0), q = p.practice; assert.equal(q.today[0].id, HARD); assert.match(q.today[0].why, /^needed the answer in /); assert.equal(q.weekly[0].id, HARD); assert.equal(q.mission.id, "a2");
  assert.ok(q.today.length <= TODAY && q.weekly.length <= WEEKLY); assert.equal(planned(p, noCoach, T0 + 6e4), p, "nothing happened, nothing changes");
});
test("a lookup weighs more than the first word, and both more than a clean answer", () => {
  let p = played(); const [a, b, c] = weak(p, noCoach, T0).map(x => x.id).filter(id => id !== HARD); p = noteDrill(noteDrill(noteDrill(p, a, "good", T0), b, "helped", T0), c, "miss", T0);
  const order = weak(p, noCoach, T0 + DAY).map(x => x.id); assert.ok(order.indexOf(c) < order.indexOf(b) && order.indexOf(b) < order.indexOf(a));
});
test("a slip can be made good on the same day, but the first try stays on record", () => {
  let p = planned(played(), noCoach, T0); p = noteDrill(p, HARD, "miss", T0); assert.ok(!doneToday(p, HARD, T0)); p = noteDrill(p, HARD, "good", T0); assert.ok(doneToday(p, HARD, T0)); assert.ok(!openToday(p, T0).includes(HARD)); assert.ok(!doneWeekly(p, HARD, T0));
  assert.equal(weak(p, noCoach, T0 + DAY)[0].why, "looked up last time");
  for (let d = 1; d <= TWICE; d++) p = noteDrill(p, HARD, "good", T0 + d * DAY); assert.ok(doneWeekly(p, HARD, T0 + TWICE * DAY)); assert.notEqual(weak(p, noCoach, T0 + TWICE * DAY)[0].id, HARD, "it is not the weakest any more");
  assert.ok(!doneToday(p, HARD, T0 + 5 * DAY)); assert.ok(!doneWeekly(p, HARD, T0 + 7 * DAY), "a new week starts again");
});
test("a new mission changes what is open today and keeps what is done", () => {
  let p = planned(P.finish(P.fresh(), "a1", { now: T0 }).p, noCoach, T0); const first = p.practice.today[0].id; p = noteDrill(p, first, "good", T0); p = P.finish(p, "a2", { hints: byId.a2.steps.map((_, i) => i === at ? 4 : 0), now: T0 }).p; p = planned(p, noCoach, T0);
  assert.equal(p.practice.today[0].id, first); assert.ok(p.practice.today.some(x => x.id === HARD)); assert.ok(p.practice.weekly.length > 0);
});
test("the mission of the week is done when it was played again", () => { let p = planned(played(), noCoach, T0); assert.ok(!missionPlayed(p)); p = P.finish(p, "a2", { now: T0 + DAY }).p; p = planned(p, noCoach, T0 + DAY); assert.ok(missionPlayed(p)); assert.equal(p.practice.mission.id, "a2"); assert.equal(weekOf(T0 + 6 * DAY), "2026-06-01"); assert.equal(weekOf(T0 + 7 * DAY), "2026-06-08"); });
test("Claude picks: in front until it went well on three days, and extra tasks count too", () => {
  const p0 = played(), pick = Object.keys(p0.birds).find(id => id !== HARD), coach = readCoach({ made: 5, note: " Hi ", focus: [pick, "x-one"], tasks: [{ id: "x-one", name: "one", ask: "Do it.", fix: "pwd", card: HARD }, { id: "bad id", name: "n", ask: "a", fix: "f", card: HARD }] });
  assert.equal(coach.note, "Hi"); assert.equal(coach.tasks.length, 1); let p = planned(planned(p0, noCoach, T0), coach, T0); assert.deepEqual(new Set(p.practice.today.slice(0, 2).map(x => x.id)), new Set([pick, "x-one"])); assert.ok(p.practice.weekly.some(x => x.id === "x-one"));
  for (let d = 0; d < SURE; d++) p = noteDrill(noteDrill(p, pick, "good", T0 + d * DAY), "x-one", "good", T0 + d * DAY); p = planned(p, coach, T0 + SURE * DAY); assert.ok(!p.practice.today.slice(0, 1).some(x => [pick, "x-one"].includes(x.id)));
  assert.ok(planned(p, noCoach, T0 + SURE * DAY).practice.today.every(x => eggById[x.id]), "a removed task is gone"); assert.ok(openWeekly(p, T0 + SURE * DAY).length <= WEEKLY);
});
test("the save keeps it, two copies come together, and nonsense is dropped", () => {
  const p = noteDrill(planned(played(), noCoach, T0), HARD, "miss", T0); assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(p))).practice, p.practice);
  const other = noteDrill({ ...p, saved: 9 }, HARD, "good", T0 + DAY); assert.deepEqual(Object.keys(P.merge(p, other).practice.log[HARD]).length, 2);
  for (const bad of [null, 5, [], { today: 3, day: "x", log: { a: 1, b: { "2026-01-01": { r: "?" } } }, mission: 4, week: "2026-06-01" }]) { const q = tidy(bad); assert.deepEqual([q.today, q.mission, q.log], [[], null, {}]); planned({ ...played(), practice: q }, noCoach, T0); }
  assert.equal(readCoach("x"), noCoach); assert.deepEqual(readCoach({ focus: 3, tasks: {} }).focus, []);
});
test("the coach command: a short overview, and only plans that work are saved", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "coach-")), PLAN_FILE = path.join(dir, "plan.json"), PROGRESS_FILE = path.join(dir, "progress.json"), run = (args, input = "") => spawnSync(process.execPath, ["coach.js", ...args], { cwd: root, encoding: "utf8", input, env: { ...process.env, PLAN_FILE, PROGRESS_FILE } });
  const task = { id: "x-tea", name: "read a note", ask: "Print the file tea.txt in your home folder.", fix: "cat tea.txt", card: HARD, files: { "tea.txt": "Two sugars.\n" } }, set = plan => run(["set"], JSON.stringify(plan));
  try {
    assert.match(run([]).stdout, /No mission is finished/); writeFileSync(PROGRESS_FILE, JSON.stringify(played())); const out = run([]).stdout; assert.ok(out.includes(`- ${HARD}: needed the answer`)); assert.ok(out.length < 1800, `${out.length} characters`);
    for (const bad of [{ focus: ["nope"] }, { tasks: [{ ...task, fix: "" }] }, { tasks: [{ ...task, card: "nope" }] }, { tasks: [{ ...task, files: {} }] }]) { const r = set(bad); assert.equal(r.status, 1, JSON.stringify(bad)); assert.ok(!existsSync(PLAN_FILE)); }
    const r = set({ note: "Tea first.", focus: ["x-tea", HARD], tasks: [task] }); assert.equal(r.status, 0, r.stderr); const plan = readCoach(JSON.parse(readFileSync(PLAN_FILE, "utf8"))); assert.equal(plan.tasks[0].name, "read a note"); assert.match(run([]).stdout, /Tea first/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
