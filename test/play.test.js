/** Sits down at the terminal and types every mission from start to finish, key by key. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL } from "../src/game/missions/index.js";
import { Play } from "../src/game/play.js";

const ONLY = process.env.ONLY?.split(","), wait = ms => new Promise(r => setTimeout(r, ms));
/** Wait until the terminal wants something: a prompt, a full-screen program, or a running command. */
async function ready(play, { running = false } = {}) { for (let i = 0; i < 2000; i++) { const t = play.desk?.tty; if (t && play.ready && (t.input || t.screen || (running && t.busy))) return t; await wait(i < 40 ? 0 : 3); } throw new Error("the terminal never came back"); }
async function enter(play, x) {
  const t = await ready(play, { running: !!x?.press }); if (x?.press) { t.key(x.press === "TSTP" ? "Ctrl+z" : "Ctrl+c"); await wait(0); return; }
  if (typeof x === "object") { for (let i = 0; i < 400 && !t.screen?.ed; i++) await wait(1); const ed = t.screen.ed, next = typeof x.edit === "function" ? x.edit(ed.text, play.desk.sys) : x.edit; if (next === null) { for (const k of [":", "q", "!", "Enter"]) t.key(k); return; } ed.L = next.replace(/\n$/, "").split("\n"); ed.r = ed.c = 0; ed.dirty = true; ed.touch?.(); for (const k of t.screen.kind === "nano" ? ["Ctrl+o", "Enter", "Ctrl+x"] : [":", "w", "q", ...(x.force ? ["!"] : []), "Enter"]) t.key(k); return; }
  for (const ch of x) t.key(ch === "\n" ? "Enter" : ch); t.key("Enter"); await wait(0);
}
/** Close whatever a model answer leaves open: a pager, top, tail -f. */
async function tidy(play) { for (let i = 0; i < 900; i++) { const t = await ready(play, { running: true }); if (t.screen && !t.screen.ed) t.key("q"); else if (t.busy && !t.input) { if (!Number.isFinite(t.busy.ms)) t.key("Ctrl+c"); } else return; await wait(1); } }

for (const m of ALL) if (!ONLY || ONLY.some(x => m.id.startsWith(x))) test(`${m.id} ${m.title}: typed on the real terminal`, { timeout: 20000 }, async t => {
  const saves = []; let won = null; const p = new Play(m, { calm: true, onSave: s => saves.push(s), onWin: r => { won = r; } }); t.after(() => p.close()); await p.open(); p.desk.tty.pace = 0;
  for (const [i, s] of m.steps.entries()) { if (p.done[i]) continue; if (m.boss) p.pick(i); for (const x of [s.fix].flat()) { await enter(p, x); p.desk.tty.pace = 0; } await tidy(p); for (let k = 0; k < 60 && !p.done[i]; k++) { await wait(2); await tidy(p); } assert.ok(p.done[i], `step ${i + 1} (${s.goal}) did not pass:\n${p.desk.tty.lines.slice(-12).map(l => l.parts.map(x => x.t).join("")).join("\n")}`); }
  assert.ok(won, "won"); assert.ok(saves.at(-1).done.every(Boolean)); assert.deepEqual(p.desk.bugs, []);
});
test("hints open one at a time and end with the answer; rewind comes back to the same step", { timeout: 20000 }, async t => {
  const m = ALL[0], p = new Play(m, { calm: true }); t.after(() => p.close()); await p.open(); await enter(p, "ls"); for (let i = 0; i < 100 && !p.done[0]; i++) await wait(2); assert.equal(p.i, 1); assert.equal(p.say.kind, "why"); for (let i = 0; i < 9; i++) p.hint(); assert.equal(p.hints[1], m.steps[1].hints.length + 1); await p.rewind(); assert.equal(p.i, 1); assert.equal(p.hints[1], 4); assert.deepEqual(p.done.slice(0, 2), [true, false]); assert.ok(p.desk.tty.input);
});
test("a broken machine is noticed, and rewind repairs it", { timeout: 20000 }, async t => { const p = new Play(ALL[1], { calm: true }); t.after(() => p.close()); await p.open(); await enter(p, "sudo rm -rf / --no-preserve-root"); for (let i = 0; i < 200 && !p.lost; i++) await wait(5); assert.ok(p.lost); assert.equal(p.say.kind, "lost"); await p.rewind(); assert.ok(!p.lost); await enter(p, "ls /"); await ready(p); assert.match(p.desk.tty.lines.map(l => l.parts.map(x => x.t).join("")).join("\n"), /\betc\b/); });
