/** Plays every mission: each step is open before its answer and done after it, for the model answer and every alternative. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS } from "../src/game/missions/index.js";
import { MissionRun, prepare } from "../src/game/run.js";
import { Bench } from "../src/sim/headless.js";
import { attempt } from "../src/game/huddle.js";

const only = process.env.ONLY?.split(","), COLS = +(process.env.COLS ?? 100);
const pick = id => !only || only.some(o => id === o || id.startsWith(o));

/** Continue from a prepared machine with a session that reports to the runner. */
async function play(m, done) {
  const bugs = [], passed = [], run = new MissionRun(m, { pass: i => passed.push(i), bug: e => bugs.push(e) }), p = await run.start(done);
  const b = new Bench(p.sys, { after: r => run.after(r, b.sys), booted: () => run.after(null, b.sys), bug: (e, c) => bugs.push(new Error(`${c.name}: ${e.stack}`)) });
  await b.login(p.sys.s.emergency ? "root" : undefined); Object.assign(b.sh, p.shell); b.con.jobs = p.jobs; b.con.history = p.history; b.io.cols = COLS; return { b, run, passed, bugs };
}
const tail = b => b.io.text.replace(/\x1b\[[\d;]*m/g, "").slice(-900);

for (const m of ALL.filter(m => pick(m.id))) {
  test(`${m.id} ${m.title}: model answers`, async () => {
    const { b, run, passed, bugs } = await play(m, 0);
    for (const [i, s] of m.steps.entries()) {
      if (s.loose && passed.includes(i)) continue; assert.ok(!passed.includes(i), `step ${i + 1} was already done before its answer: ${s.goal}`); b.io.text = "";
      await b.run(...[s.fix].flat()); assert.deepEqual(bugs.map(e => e.stack), [], "simulator or check error"); assert.ok(passed.includes(i), `step ${i + 1} not accepted: ${s.goal}\n--- terminal ---\n${tail(b)}`);
      if (!m.boss && !m.steps[i + 1]?.loose) assert.equal(run.i, i + 1, `step ${i + 1} also finished later steps`);
    }
    assert.ok(run.won);
  });
  for (const [i, s] of m.steps.entries()) for (const alt of s.alt ?? []) test(`${m.id} step ${i + 1} also accepts: ${[alt].flat().map(x => typeof x === "string" ? x : "(edit)").join(" ; ")}`, async () => {
    const { b, passed, bugs } = await play(m, i); await b.run(...[alt].flat()); assert.deepEqual(bugs.map(e => e.stack), []); assert.ok(passed.includes(i), `not accepted: ${s.goal}\n--- terminal ---\n${tail(b)}`);
  });
}
for (const e of EGGS.filter(e => pick(e.mission))) test(`recall ${e.id}: ${e.ask}`, async () => {
  assert.ok(await attempt(e, e.fix), "model answer refused"); for (const a of e.alt ?? []) assert.ok(await attempt(e, a), `refused: ${[a].flat()[0]}`); assert.ok(!(await attempt(e, "true")), "accepts doing nothing"); assert.ok(!(await attempt(e, "ls")) || /^ls/.test(e.id), "accepts a plain ls");
});

test("content is complete", () => {
  const ids = new Set();
  for (const m of ALL) {
    assert.ok(!ids.has(m.id), `duplicate id ${m.id}`); ids.add(m.id); for (const k of ["title", "mins", "from", "scene", "hook", "auto", "gotcha", "deb"]) assert.ok(m[k], `${m.id} lacks ${k}`); assert.ok(m.steps.length >= 4 && m.steps.length <= 8, `${m.id} has ${m.steps.length} steps`);
    for (const s of m.steps) { assert.equal(s.hints.length, 3, `${m.id}: three hints for "${s.goal}"`); assert.ok(s.why && s.fix, m.id); for (const f of [s.fix].flat()) assert.ok(typeof f === "string" || f.press || f.say, `${m.id}: editor answers need a "say"`); for (const t of [s.goal, s.why, ...s.hints]) { assert.ok(!t.includes("\u2014"), `${m.id}: ${t}`); assert.equal((t.match(/`/g) ?? []).length % 2, 0, `${m.id}: unbalanced backticks in ${t}`); } }
  }
  const eggs = new Set(); for (const e of EGGS) { assert.ok(!eggs.has(e.id), `duplicate egg ${e.id}`); eggs.add(e.id); } assert.ok(PODS.length);
});
