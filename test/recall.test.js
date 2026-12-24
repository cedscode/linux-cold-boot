/** Recall questions: the right answer counts, whatever was typed before it, and breaking something does not. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { EGGS, eggById } from "../src/game/missions/index.js";
import { Quiz, machineFor } from "../src/game/huddle.js";
import { Bench } from "../src/sim/headless.js";
import { readFileSync } from "node:fs";

/** Sit down at a question. type(line, …answers) gives { good, oops }, and type.near is what was said about a wrong try. */
async function ask(id) { const before = await machineFor(eggById[id]), b = new Bench(before.clone()), q = new Quiz(eggById[id], before); b.io.cols = COLS; await b.login(); const type = async (...feed) => { await b.run(...feed); const { near, ...v } = await q.after(b.log.at(-1), b.sys); type.near = near; return v; }; return type; }
const only = process.env.ONLY?.split(","), COLS = +(process.env.COLS ?? 72);   // not the width of the reference runs in the other tests

for (const e of EGGS) if (!only || only.some(o => e.mission.startsWith(o))) test(`recall ${e.id}: other commands first do no harm`, async () => {
  const type = await ask(e.id); for (const x of ["touch zzz", "sudo touch /srv/zzz", "date", "cat nope"]) assert.deepEqual(await type(x), { good: false, oops: null }, x);
  const L = [e.fix].flat(), apart = L.every(x => typeof x === "string" && x) && !/^(?:sudo )?(?:passwd|crontab -e|visudo|vim|ssh)\b/.test(L[0]); let r; for (const x of apart ? L.map(x => [x]) : [L]) { r = await type(...x); if (r.good) break; } assert.deepEqual(r, { good: true, oops: null });
});
test("a wrong try does not spoil the right one after it", async () => {
  const chmod = await ask("chmod-640"), fix = eggById["chmod-640"].fix; assert.equal((await chmod(fix.replace("640", "604"))).good, false); assert.equal((await chmod(fix)).good, true);
  const mk = await ask("mkdir-p"), dirs = eggById["mkdir-p"].fix; await mk(dirs.replace(" -p", "")); assert.equal((await mk(`${dirs} extra`)).good, true);
});
test("breaking something on the way is named, and a fresh machine helps", async () => {
  const type = await ask("usermod-aG"), fix = eggById["usermod-aG"].fix; for (const l of [fix.replace("-aG", "-G"), fix]) assert.deepEqual(await type(l), { good: false, oops: "Careful: `boz` is no longer in the group `crew`, and nobody asked for that." });
  assert.deepEqual(await type("sudo usermod -aG crew boz"), { good: true, oops: null });
  const rm = await ask("tail"); assert.match((await rm("rm -rf ~/*")).oops, /A fresh machine brings (it|them) back\.$/);
});
test("a wrong try is told how close it was, and looking around is not", async () => {
  const key = await ask("ssh-keygen"); await key("ls"); assert.equal(key.near, null); await key("ssh-keygen -t rsa -N '' -f ~/.ssh/id_rsa"); assert.match(key.near, /^Right command\./);
  const chmod = await ask("chmod-640"), fix = eggById["chmod-640"].fix; await chmod(fix.replace("640", "604")); assert.equal(chmod.near, "Right command. Check the words after it."); await chmod(fix); assert.equal(chmod.near, null);
  const label = await ask("restorecon-r"); await label([eggById["restorecon-r"].fix].flat()[0].replace(/ -\w+/, "")); assert.equal(label.near, "Right command, one option short.");   // -v is a matter of taste
  const crew = await ask("usermod-aG"), add = eggById["usermod-aG"].fix; await crew(add.replace("sudo ", "")); assert.equal(crew.near, "Right command, but only root may do this here."); assert.ok((await crew(add.replace("-aG", "-G"))).oops); assert.equal(crew.near, null);   // the damage is said first
});
test("a question about what is printed does not count when the answer changes the file", async () => {
  const id = "sed-n", type = await ask(id), file = [eggById[id].fix].flat()[0].split(" ").at(-1); await type("ls"); const r = await type(`${[eggById[id].fix].flat()[0]}; > ${file}`); assert.equal(r.good, false);
});

/* ---------- answers.json, "recall": what must not count, and what else must ---------- */
const SHEET = JSON.parse(readFileSync(new URL("./answers.json", import.meta.url), "utf8")).recall;
for (const [kind, want] of [["wrong", false], ["right", true]]) for (const [id, L] of Object.entries(SHEET[kind])) if (!only || only.some(o => eggById[id].mission.startsWith(o)))
  test(`recall ${id}: ${want ? "other ways to say it count" : "wrong answers do not count"}`, async () => { for (const x of L) { const type = await ask(id); let good = false; for (const line of [x].flat(1)) good ||= (await type(...[line].flat())).good; assert.equal(good, want, JSON.stringify(x)); } });
