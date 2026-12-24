import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL, EGGS, PODS, byId } from "../src/game/missions/index.js";
import { LOOKED } from "../src/game/again.js";
import { CARDS, prize, stepCards } from "../src/game/book.js";
import { FAULTS } from "../src/game/faults.js";
import * as P from "../src/game/progress.js";
import { isKnown, lastAnswer, nextStep, report, topics } from "../src/game/report.js";

const DAY = 864e5, T0 = new Date(2026, 5, 1, 20).getTime(); // 1 June 2026, 20:00 local time
const root = fileURLToPath(new URL("..", import.meta.url));
/** The Huddle saves an answer that needed the first word like this. */
const nudged = (p, id, now) => ({ ...p, birds: { ...p.birds, [id]: { ...p.birds[id], due: now + 2 * DAY, seen: now } } });
const part = (text, title) => { const L = text.split("\n"), i = L.findIndex(l => l.startsWith(`## ${title}`)), j = L.findIndex((l, k) => k > i && l === ""); assert.ok(i >= 0, title); return L.slice(i + 1, j < 0 ? undefined : j); };
const rowOf = (text, topic) => part(text, "Table rows").find(l => l.startsWith(`| ${topic} |`));
const [e1, e2, e3] = byId.a1.eggs.concat(byId.a2.eggs).map(e => EGGS.find(x => x.id === e.id));

test("nothing played yet: everything is at zero and the first mission is next", () => {
  const r = report(null, { now: T0 });
  assert.deepEqual(part(r, "Totals"), [`<b>0 of ${ALL.length} done. 0 of ${PODS.length} bosses beaten. 0 of ${FAULTS.length} night shifts fixed. 0 of ${CARDS.length} commands unlocked. 0 of ${EGGS.length} known from memory.</b>`]);
  assert.deepEqual(part(r, "Next"), ["<b>Next:</b> Lights on, about 5 minutes."]);
  assert.equal(part(r, "Table rows").length, PODS.length); assert.ok(part(r, "Table rows").every(l => l.includes("| Not started | 0 of ")));
  assert.deepEqual([part(r, "Finished tasks"), part(r, "Finished challenges"), part(r, "Check lines")], [["(none)"], ["(none)"], ["(none)"]]); assert.match(r, /has not been played/);
  assert.deepEqual(part(r, "Command counts"), PODS.map(t => `${t.topic}: 0 unlocked, ${CARDS.filter(c => c.pod === t.id).length} locked`));
});

test("finished missions: ticks, counts, hints and the line for the day", () => {
  let p = P.finish(P.fresh(), "a1", { hints: [0, 4, 1], secs: 250, now: T0 }).p; p = P.finish(p, "a2", { hints: [], secs: 300, now: T0 + 6e5 }).p;
  const r = report(p, { now: T0 + DAY }), n = byId.a1.steps.length;
  assert.deepEqual(part(r, "Finished tasks"), [`- [x] Lights on (1 Jun 2026, hints on 2 of ${n} steps)`, "- [x] Walk the corridors (1 Jun 2026, no hints)"]);
  assert.equal(part(r, "Task counts")[0], "Finding your way: 2 of 6"); assert.match(rowOf(r, "Finding your way"), /\| Learning \| 2 of 7 \| - \| 0 of \d+ \| - \|$/, "a first time says nothing about memory"); assert.match(part(r, "Totals")[0], new RegExp(` ${prize(P.fresh(), "a1").length + prize(P.fresh(), "a2").length} of ${CARDS.length} commands unlocked`));
  const open = prize(P.fresh(), "a1").length + prize(P.fresh(), "a2").length; assert.equal(part(r, "Command counts")[0], `Finding your way: ${open} unlocked, ${CARDS.filter(c => c.pod === byId.a1.pod).length - open} locked`);
  assert.deepEqual(part(r, "Check lines"), ['- <date start="2026-06-01" />: finished 2 missions (Lights on, Walk the corridors).']);
  const f = part(r, "Facts").join("\n"); assert.ok(f.includes(`step 2, "${byId.a1.steps[1].goal}": the answer`)); assert.ok(f.includes(`step 3, "${byId.a1.steps[2].goal}": a question`));
  assert.ok(f.includes("every new command is explained")); assert.ok(!report({ ...p, settings: { ...p.settings, teach: false } }, { now: T0 + DAY }).includes("is explained"));
});

test("another round: what came from memory, what did not, and the line for that day", () => {
  const n = byId.a1.steps.length, card = stepCards("a1", 1)[0], hints = byId.a1.steps.map((_, i) => i === 1 ? 4 : i === 2 ? 1 : 0), looks = byId.a1.steps.map((_, i) => i === 3), t = T0 + 4 * DAY;
  let p = P.finish(P.fresh(), "a1", { hints: [0, 2], secs: 250, now: T0 }).p; p = P.finish(p, "a1", { hints, looks, secs: 100, now: t }).p; const r = report(p, { now: t, since: "2026-06-05" });
  assert.deepEqual(part(r, "Finished tasks"), [`- [x] Lights on (1 Jun 2026, hints on 1 of ${n} steps; again 5 Jun 2026, ${n - 2} of ${n} steps from memory)`]); assert.ok(rowOf(r, "Finding your way").includes(`| 1 of 7 | ${n - 2} of ${n} steps |`)); assert.ok(rowOf(r, "Finding your way").includes(`<code>${card.name}</code>`));
  assert.deepEqual(part(r, "Check lines"), [`- <date start="2026-06-05" />: played Lights on once more, ${n - 2} of ${n} steps from memory.`]); const f = part(r, "Facts").join("\n"); assert.ok(f.includes("round 2, best time 2 min")); assert.ok(f.includes(`step 2, "${byId.a1.steps[1].goal}": the answer`)); assert.ok(f.includes(`step 4, "${byId.a1.steps[3].goal}": the command book`)); assert.ok(!f.includes("step 3,"), "one question is fine"); assert.ok(!f.includes("Finished Lights on"));
  // The Huddle got the right answer later: no need to look at it again.
  const egg = EGGS.find(e => e.id === card.id); assert.ok(egg); assert.ok(!rowOf(report(P.recall(p, egg.id, true, t + DAY), { now: t + DAY }), "Finding your way").includes(`<code>${egg.name}</code>`)); assert.equal(LOOKED, 5);
  p = P.finish(P.finish(p, "a2", { now: t }).p, "a2", { now: t + 6e5 }).p; assert.equal(part(report(p, { now: t, since: "2026-06-05" }), "Check lines")[0], `- <date start="2026-06-05" />: finished Walk the corridors; played 2 missions (Lights on, Walk the corridors) once more, ${n - 2 + byId.a2.steps.length} of ${n + byId.a2.steps.length} steps from memory.`);
});

test("only a right answer from memory counts as known", () => {
  let p = P.finish(P.finish(P.fresh(), "a1", { now: T0 }).p, "a2", { now: T0 }).p; const later = T0 + 2.1 * DAY; assert.equal(lastAnswer(p.birds[e1.id]), null);
  p = P.recall(p, e1.id, true, later); p = nudged(p, e2.id, later); p = P.recall(p, e3.id, false, later);
  assert.deepEqual([e1, e2, e3].map(e => lastAnswer(p.birds[e.id])), ["right", "first word", "looked up"]); assert.deepEqual([e1, e2, e3].map(e => isKnown(p.birds[e.id])), [true, false, false]);
  const r = report(p, { now: later }); assert.match(rowOf(r, "Finding your way"), /\| 1 of \d+ \|/); for (const e of [e2, e3]) assert.ok(rowOf(r, "Finding your way").includes(`<code>${e.name}</code>`), e.name);
  assert.equal(part(r, "Check lines")[0], '- <date start="2026-06-03" />: remembered 1 of 3 commands.');
  // Known once, then the first word was needed: it no longer counts, until it is right again.
  p = nudged(p, e1.id, later + 5 * DAY); assert.equal(isKnown(p.birds[e1.id]), false); p = P.recall(p, e1.id, true, later + 7 * DAY); assert.equal(isKnown(p.birds[e1.id]), true);
});

test("every right answer in a row is still read as right", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p, t = T0; for (let i = 0; i < 8; i++) { t = p.birds[e1.id].due + 1; p = P.recall(p, e1.id, true, t); assert.equal(lastAnswer(p.birds[e1.id]), "right", `answer ${i + 1}`); assert.ok(isKnown(p.birds[e1.id])); }
  p = P.recall(p, e1.id, false, t + DAY); assert.equal(lastAnswer(p.birds[e1.id]), "looked up");
});

test("the Huddle still saves an answer with help the way the report reads it", () => {
  assert.match(readFileSync(path.join(root, "src/views/Huddle.jsx"), "utf8"), /r === "helped" \? \{ \.\.\.q, birds: \{ \.\.\.q\.birds, \[id\]: \{ \.\.\.q\.birds\[id\], due: Date\.now\(\) \+ 2 \* DAY, seen: Date\.now\(\) \} \} \}/);
});

test("a beaten boss ticks the missions before it, but says that they were skipped", () => {
  const r = report(P.finish(P.fresh(), "a-boss", { hints: [0], secs: 700, now: T0 }).p, { now: T0 });
  assert.deepEqual(part(r, "Finished challenges"), ["- [x] The Clutter Yeti (1 Jun 2026, no hints)"]); const tasks = part(r, "Finished tasks"); assert.equal(tasks.length, 6); assert.ok(tasks.every(l => l.endsWith("(skipped, boss beaten)")));
  assert.match(rowOf(r, "Finding your way"), /\| Played through \| 7 of 7 \|/); assert.equal(part(r, "Task counts")[0], "Finding your way: 6 of 6"); assert.match(part(r, "Command counts")[0], /^Finding your way: \d+ unlocked, 0 locked$/, "a beaten boss unlocks its whole pod"); assert.match(part(r, "Check lines")[0], /: beat The Clutter Yeti\.$/);
});

test("a topic is known at 80% of its commands, and Everything when all the others are", () => {
  let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; assert.ok(topics(p).every(t => t.level === "Played through"));
  const eggs = EGGS.filter(e => e.pod === PODS[0].id), need = Math.ceil(0.8 * eggs.length), later = T0 + 3 * DAY;
  for (const e of eggs.slice(0, need - 1)) p = P.recall(p, e.id, true, later); assert.equal(topics(p)[0].level, "Played through"); p = P.recall(p, eggs[need - 1].id, true, later); assert.equal(topics(p)[0].level, "Known"); assert.equal(topics(p).at(-1).level, "Played through");
  for (const e of EGGS) p = P.recall(p, e.id, true, later); assert.ok(topics(p).every(t => t.level === "Known")); assert.match(nextStep(p, later), /^<b>Next:<\/b> .* once more, from memory, about \d+ minutes?\.$/); assert.equal(nextStep({ ...p, skip: P.dayOf(later) }, later), "<b>Next:</b> a night shift, about 5 minutes. Every mission is done.");
});

test("the next step: a waiting Huddle first, and a started mission goes on where it stopped", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p; assert.equal(nextStep(p, T0), "<b>Next:</b> Walk the corridors, about 5 minutes.");
  assert.equal(nextStep(p, T0 + 2.5 * DAY), `<b>Next:</b> the Huddle, about 1 minute: ${byId.a1.eggs.length} commands want to know if you remember. After that: Walk the corridors, about 5 minutes.`);
  // A finished mission that is back stands between the two, as on the big button of the game.
  assert.equal(nextStep(p, T0 + 3 * DAY), `<b>Next:</b> the Huddle, about 1 minute: ${byId.a1.eggs.length} commands want to know if you remember. After that: Lights on once more, from memory, about 1 minute. Then: Walk the corridors, about 5 minutes.`);
  const open = P.mark(p, "a1", { done: byId.a1.steps.map((_, i) => i < 2), hints: [], secs: 9 }); assert.equal(nextStep(open, T0), `<b>Next:</b> Lights on once more from step 3 of ${byId.a1.steps.length}, from memory, about 1 minute. After that: Walk the corridors, about 5 minutes.`);
  let q = p; for (const id of ["a2", "a3", "a4", "a5", "a6"]) q = P.finish(q, id, { now: T0 }).p; assert.ok(P.waiting(q, T0 + 3 * DAY).length > 6); assert.match(nextStep(q, T0 + 3 * DAY), /^<b>Next:<\/b> one round in the Huddle, about 1 minute: 6 commands want to know if you remember\. After that: Lights on once more, from memory, about 1 minute\. Then: The Clutter Yeti, about 12 minutes\.$/); // never the whole pile
  const n = byId.a2.steps.length; p = P.mark(p, "a2", { done: byId.a2.steps.map((_, i) => i < n - 1), hints: [], secs: 9 }); assert.match(nextStep(p, T0), new RegExp(`Walk the corridors from step ${n} of ${n}, about \\d minutes?\\.$`));
});

test("night shifts: each broken machine counts once", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p; for (const [i, id] of ["masked", "masked", "full"].entries()) p = P.addNight(p, { id, at: T0 + DAY + i * 6e5, secs: 300, hints: i });
  const r = report(p, { now: T0 + 2 * DAY, since: "2026-06-02" }); assert.match(part(r, "Totals")[0], / 2 of 28 night shifts fixed\. /); assert.deepEqual(part(r, "Check lines"), ['- <date start="2026-06-02" />: fixed 3 night shifts.']);
  assert.ok(part(r, "Facts").includes('- Fixed the night shift "No room" in 5 min: a clue.'));
});

test("with a day, the details start on that day and the page lines stay complete", () => {
  let p = P.finish(P.fresh(), "a1", { now: T0 }).p; p = P.finish(p, "a2", { now: T0 + 2 * DAY }).p; const r = report(p, { now: T0 + 3 * DAY, since: "2026-06-03" });
  assert.deepEqual(part(r, "Check lines"), ['- <date start="2026-06-03" />: finished Walk the corridors.']); assert.equal(part(r, "Finished tasks").length, 2); assert.ok(!part(r, "Facts").some(l => l.includes("Lights on")));
});

test("every table row keeps its six cells, whatever the commands are called", () => {
  let p = P.fresh(); for (const m of ALL) p = P.finish(p, m.id, { now: T0 }).p; const ids = Object.fromEntries(PODS.map(x => [x.id, EGGS.filter(e => e.pod === x.id)]));
  for (let shift = 0; shift < 17; shift++) { let q = p; for (const L of Object.values(ids)) for (const e of L.slice(shift, shift + 4)) q = P.recall(q, e.id, false, T0 + 3 * DAY); for (const l of part(report(q, { now: T0 + 3 * DAY }), "Table rows")) assert.equal(l.replaceAll("\\|", "").split("|").length, 8, l); }
  const pipe = EGGS.find(e => e.name.includes("|")); assert.ok(rowOf(report(P.recall(p, pipe.id, false, T0 + 3 * DAY), { now: T0 + 3 * DAY }), byId[pipe.mission] && PODS.find(x => x.id === pipe.pod).topic).includes("sort \\| uniq -c"));
});

test("the command reads and never writes, and stops on a save file it cannot read", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cold-boot-report-")), file = path.join(dir, "progress.json"), run = (...args) => spawnSync(process.execPath, [path.join(root, "report.js"), ...args], { env: { ...process.env, PROGRESS_FILE: file }, encoding: "utf8" });
  try {
    assert.match(run().stdout, /0 of 65 done/); const text = JSON.stringify(P.finish(P.fresh(), "a1", { now: T0 }).p); writeFileSync(file, text); const was = statSync(file).mtimeMs, r = run("2026-06-01");
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /1 of 65 done/); assert.equal(readFileSync(file, "utf8"), text); assert.equal(statSync(file).mtimeMs, was);
    for (const bad of [text.slice(0, 90), "", "[]", "null"]) { writeFileSync(file, bad); const x = run(); assert.equal(x.status, 1, bad); assert.equal(x.stdout, ""); assert.match(x.stderr, /save file is there/); }
    writeFileSync(file, text); for (const day of ["yesterday", "2026-13-45"]) { const x = run(day); assert.equal(x.status, 1); assert.equal(x.stdout, ""); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
