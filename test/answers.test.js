/**
 * Other answers than the model answers: right ones that must count, and wrong ones that must not.
 * answers.json holds them per step, as "mission.step": [answer, …]. An answer is a line, or a list of lines.
 * A line that is asked something back is a list itself: ["passwd kai", "first", "second"]. ONLY=a,b runs some topics.
 * The window here is narrow (COLS=60), so tables that are cut at its edge must not turn a right answer into a wrong one.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { byId } from "../src/game/missions/index.js";
import { MissionRun } from "../src/game/run.js";
import { Bench } from "../src/sim/headless.js";

const ANSWERS = JSON.parse(readFileSync(new URL("./answers.json", import.meta.url), "utf8")), only = process.env.ONLY?.split(","), COLS = +(process.env.COLS ?? 60);

/** Type an answer at the start of a step. Gives the sentences that came back, and whether the step was done. */
async function answer(m, i, lines) {
  const said = [], bugs = []; let passed = false; const run = new MissionRun(m, { near: t => t && said.push(t), pass: k => { passed ||= k === i; }, bug: e => bugs.push(e.stack) }), p = await run.start(i);
  const b = new Bench(p.sys, { bug: (e, c) => bugs.push(`${c.name}: ${e.stack}`) }); await b.login(p.sys.s.emergency ? "root" : undefined); Object.assign(b.sh, p.shell); b.con.jobs = p.jobs; b.io.cols = COLS;
  for (const l of [lines].flat()) { await b.run(...[l].flat()); await run.after(b.log.at(-1), b.sys); if (passed) break; } assert.deepEqual(bugs, []); return { passed, said, text: b.io.text.slice(-500) };
}
for (const [kind, good] of [["right", true], ["wrong", false]]) for (const [k, L] of Object.entries(ANSWERS[kind])) {
  const [id, n] = k.split("."), m = byId[id], i = n - 1; if (only && !only.some(o => id.startsWith(o))) continue;
  test(`${k} ${good ? "counts" : "does not count"}: ${L.length} answers`, async () => {
    assert.ok(m?.steps[i], "no such step"); for (const x of L) { const r = await answer(m, i, x), line = JSON.stringify(x); assert.equal(r.passed, good, `${line}\n${r.said.at(-1) ?? "(no sentence)"}\n--- terminal ---\n${r.text}`); for (const t of r.said) assert.ok(!/undefined|null|NaN|\[object/.test(t), `${line} says: ${t}`); }
  });
}
