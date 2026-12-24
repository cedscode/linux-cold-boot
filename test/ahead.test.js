/**
 * Nobody plays the steps in the order they were written. So every later step is done first here, one after the other.
 * Afterwards the open step can still be finished, or Dash says what stands in the way. Silence is the only wrong answer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL } from "../src/game/missions/index.js";
import { MissionRun } from "../src/game/run.js";
import { Bench } from "../src/sim/headless.js";

const only = process.env.ONLY?.split(","), PICK = ALL.filter(m => !only || only.includes(m.id[0]));
/** Sit down at step i, the steps before it done. type(entries): what Dash says to that, { text, harm }. */
async function sit(m, i) {
  let last = null; const run = new MissionRun(m, { near: (text, harm) => { last = { text, harm }; }, bug: e => { throw e; } }), p = await run.start(i), b = new Bench(p.sys, { after: r => run.after(r, b.sys), booted: () => run.after(null, b.sys) });
  await b.login(); Object.assign(b.sh, p.shell); b.con.jobs = p.jobs; return { run, type: async (...L) => { last = null; await b.run(...L.flat()); await run.busy; return last ?? { text: null, harm: false }; } };
}
/** General remarks about the command. Fine as a nudge, but no explanation when nothing works any more. */
const VAGUE = /^(?:Right (?:command|tool)[.,] (?!but you are standing)|You are ahead of me|That needs root|Good so far|That is one part)/;

for (const m of PICK.filter(m => !m.boss)) test(`${m.id}: a later step first`, async () => {
  for (let i = 0; i < m.steps.length - 1; i++) for (let j = i + 1; j < m.steps.length; j++) {
    const { run, type } = await sit(m, i); await type(m.steps[j].fix);
    for (let k = run.i; !run.won; k = run.i) { const { text } = await type(m.steps[k].fix); if (run.i === k) { assert.ok(text && !VAGUE.test(text), `${m.id}: step ${j + 1} before step ${i + 1}, then stuck at step ${k + 1}. Dash: ${text}`); break; } }
  }
});

for (const m of PICK.filter(m => m.boss)) test(`${m.id}: any order`, async () => {
  for (let j = 0; j < m.steps.length; j++) for (let i = 0; i < m.steps.length; i++) if (i !== j) {
    const { run, type } = await sit(m, 0), count = () => run.done.filter(Boolean).length; let tip = await type(m.steps[j].fix); assert.ok(count() || tip.text, `${m.id}: step ${j + 1} first: silence`);
    if (!run.done[i]) { const n = count(); tip = await type(m.steps[i].fix); assert.ok(count() > n || (tip.text && !VAGUE.test(tip.text)), `${m.id}: step ${i + 1} after step ${j + 1}. Dash: ${tip.text}`); }
    for (const s of m.steps) if (!run.won) await type(s.fix); assert.ok(run.won, `${m.id}: step ${j + 1}, step ${i + 1}, then the rest: ${run.done}`);
  }
});

for (const m of PICK) test(`${m.id}: nothing to say before anything was done`, async () => {
  for (let i = 0; i < m.steps.length; i++) { const { type } = await sit(m, i); for (const l of ["true", "sudo true"]) { const { text } = await type(l); assert.equal(text, null, `${m.id}, step ${i + 1}, after ${l}`); } }
});

/** What Dash says to each line, at a step of a mission. */
const says = async (id, step, ...L) => { const { run, type } = await sit(ALL.find(m => m.id === id), step - 1), out = []; for (const l of L) out.push(await type(l)); return { out, run }; };
const talk = (name, ids, f) => test(name, { skip: !!only && !ids.split("").some(x => only.includes(x)) }, f);

talk("a step that asks to see something counts once a later step took that thing away", "eci", async () => {
  let r = await says("e1", 1, "sudo pkill icemelt"); assert.equal(r.run.i, 3, "three steps at once");
  r = await says("i-boss", 1, "sudo rm /etc/cron.d/0update", "sudo pkill kswapd1"); assert.deepEqual(r.run.done.slice(0, 2), [true, true]);
  r = await says("c-boss", 1, "sudo sed -i '/^svc-snow:/d' /etc/passwd /etc/shadow"); assert.deepEqual(r.run.done, [true, true, false, false, false]);
});
talk("what is gone in some other way is named, once and for all", "eih", async () => {
  let r = await says("e1", 1, "sudo pkill -9 icemelt", "ps aux --sort=-%cpu | head"); assert.equal(r.run.i, 0); assert.match(r.out[1].text, /Rewind/); assert.ok(r.out[1].harm, "with a button for it");
  r = await says("i1", 1, "sudo setenforce 0", "curl http://localhost/aurora.html"); assert.equal(r.run.i, 0); assert.match(r.out[1].text, /gone now\. Rewind brings it back/);
  r = await says("h2", 2, "getent hosts nobody", "getent hosts mirror"); assert.equal(r.run.i, 2, "a wrong command is not the end of it");
});
talk("somebody who is ahead hears it once", "ad", async () => {
  const { out } = await says("d4", 1, "sudo chmod g+s /srv/lab", "ls", "ls"); assert.ok(out.filter(x => /ahead of me/.test(x.text ?? "")).length <= 1);
  const a = await says("a2", 1, "cd /srv/station", "cd generator", "cd"); assert.ok(a.out.every(x => !/ahead of me/.test(x.text ?? "")), "walking around is not being ahead");
  const b = await says("a2", 3, "cd", "cd generator"); assert.equal(b.out[1].text, "Right command, but you are standing in your home folder.");
});
talk("on a boss, Dash talks about the last command", "i", async () => {
  const { out } = await says("i-boss", 1, "sudo pkill kswapd1", "sudo rm -rf /home/pip/.ssh", "ls", "sudo userdel boz");
  assert.match(out[0].text, /every minute/); assert.match(out[1].text, /Pip's own key/); assert.ok(out[1].harm); assert.match(out[2].text, /every minute/); assert.match(out[3].text, /`boz` is gone/); assert.ok(out[3].harm);
});
