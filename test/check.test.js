/** The small updates of the study page: only what changed, and never the whole page. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL, PODS, byId } from "../src/game/missions/index.js";
import * as P from "../src/game/progress.js";
import { pageLines } from "../src/game/report.js";
import { check, seed } from "../src/game/sync.js";

const DAY = 864e5, T0 = new Date(2026, 5, 1, 20).getTime(), root = fileURLToPath(new URL("..", import.meta.url)), start = seed("page-1", "2026-06-01", "Nothing yet.");
/** A page with only the lines that can change. Every edit has to find its text exactly once. */
const paper = s => [...Object.values(s.lines), `<b>Assessment:</b> ${s.assessment}`, `Last checked <date start="${s.day}" />`, s.top].join("\n");
const apply = (text, edits) => edits.reduce((t, e) => { assert.equal(t.split(e.old_str).length, 2, `not exactly once: ${e.old_str}`); return t.replace(e.old_str, () => e.new_str); }, text);

test("nothing played: no edits, also when only the clock moved", () => {
  assert.deepEqual(check(start, null, { now: T0 }).edits, []); assert.deepEqual(check(start, P.fresh(), { now: T0 + 9 * DAY }).edits, []);
  const p = P.finish(P.fresh(), "a1", { now: T0 }).p, one = check(start, p, { now: T0 + 1, assessment: "One." }).next; assert.deepEqual(check(one, p, { now: T0 + 5 * DAY }).edits, []);
});
test("every line that can change is on the page once", () => { const text = paper(start); for (const l of Object.values(start.lines)) assert.equal(text.split(l).length, 2, l); });
test("one mission: a few short edits, and the page ends up right", () => {
  const p = P.finish(P.fresh(), "a1", { hints: [0, 2], secs: 200, now: T0 }).p, r = check(start, p, { now: T0 + 1e6, assessment: "You finished one." }), page = apply(paper(start), r.edits);
  assert.ok(r.edits.length <= 9, `${r.edits.length} edits`); assert.ok(page.includes(`- [x] ${byId.a1.title} (1 Jun 2026`)); assert.ok(page.includes("You finished one.")); assert.ok(page.includes(start.top), "the oldest line stays");
  for (const l of Object.values(pageLines(p, T0 + 1e6))) assert.ok(page.includes(l), l); assert.ok(r.facts.some(f => f.includes(byId.a1.title)));
});
test("many checks in a row, twice on one day and after days off, end like one big one", () => {
  let p = P.fresh(), s = start, page = paper(s), t = T0;
  ALL.forEach((m, i) => { p = P.finish(p, m.id, { hints: i % 3 ? [] : [0, 4], secs: 100, now: t }).p; const r = check(s, p, { now: t + 60, assessment: `Check ${i}.` }); assert.ok(r.edits.length); page = apply(page, r.edits); s = r.next; t += i % 2 ? 2 * DAY : 36e5; });
  for (const l of Object.values(pageLines(p, t - DAY)).filter(l => !l.startsWith("<b>Next"))) assert.ok(page.includes(l), l);
  const days = [...page.matchAll(/^- <date start="([^"]+)"/gm)].map(m => m[1]); assert.deepEqual(days, [...days].sort().reverse()); assert.equal(new Set(days.slice(0, -1)).size, days.length - 1, "one line a day");
});
test("a fresh start unticks nothing", () => {
  const p = P.finish(P.fresh(), "a1", { now: T0 }).p, s = check(start, p, { now: T0 + 1, assessment: "One." }).next, r = check(s, P.fresh(), { now: T0 + DAY, assessment: "You started over." });
  assert.ok(r.restarted); assert.equal(r.edits.length, 2); assert.ok(r.edits.every(e => /^(<b>Assessment|Last checked)/.test(e.old_str))); assert.equal(r.next.lines, s.lines);
  assert.deepEqual(check(r.next, P.fresh(), { now: T0 + 2 * DAY }).edits, [], "said once is enough");
});
test("the command: facts, edits, and it remembers only when told", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "check-")), PAGE_FILE = path.join(dir, "page.json"), PROGRESS_FILE = path.join(dir, "progress.json"), run = (...a) => spawnSync(process.execPath, ["check.js", ...a], { cwd: root, encoding: "utf8", env: { ...process.env, PAGE_FILE, PROGRESS_FILE } });
  try {
    assert.equal(run().status, 1); writeFileSync(PAGE_FILE, JSON.stringify(start)); assert.equal(run().stdout.trim(), "Nothing new."); assert.equal(run("--done").status, 1);
    writeFileSync(PROGRESS_FILE, JSON.stringify(P.finish(P.fresh(), "a1", { now: Date.now() }).p)); assert.ok(run().stdout.includes(byId.a1.title));
    const out = JSON.parse(run("You did", "it.").stdout); assert.equal(out.page_id, "page-1"); assert.ok(out.content_updates.some(e => e.new_str.includes("You did it.")));
    assert.notEqual(run().stdout.trim(), "Nothing new.", "not remembered yet"); assert.equal(run("--done").stdout.trim(), "Remembered."); assert.equal(run().stdout.trim(), "Nothing new."); assert.equal(JSON.parse(readFileSync(PAGE_FILE, "utf8")).assessment, "You did it.");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
