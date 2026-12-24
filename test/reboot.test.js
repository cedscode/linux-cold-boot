/** What Dash says when the server restarts in the middle of a step, and when it does not come up again. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { byId } from "../src/game/missions/index.js";
import { MissionRun } from "../src/game/run.js";
import { Bench } from "../src/sim/headless.js";

/** Type lines at a step. Gives the steps that were done, and [sentence, with a Rewind button?] for each one that came. */
async function at(id, n, ...lines) {
  const said = [], done = []; const run = new MissionRun(byId[id], { near: (t, h) => t && said.push([t, !!h]), pass: i => done.push(i + 1), bug: e => assert.fail(e.stack) }), p = await run.start(n - 1), b = new Bench(p.sys, { after: r => run.after(r, b.sys), booted: () => run.after(null, b.sys) });
  await b.login(); Object.assign(b.sh, p.shell); b.con.jobs = p.jobs; for (const l of lines) await b.run(...[l].flat()); await run.busy; return { said, done, last: said.at(-1) };
}
const BAD = "echo 'UUID=1234 /data xfs defaults 0 0' | sudo tee -a /etc/fstab", GOOD = `sed -i "s/^UUID=1234/UUID=$(blkid -s UUID -o value /dev/vdb1)/" /etc/fstab`;

test("a wrong line in fstab stops the start, and Dash says so, with a way back", async () => { const r = await at("g3", 2, BAD, "sudo reboot"); assert.deepEqual(r.done, []); assert.match(r.last[0], /^The start stopped halfway: a line in \/etc\/fstab .* `reboot`\. Or take Rewind\.$/); assert.equal(r.last[1], true); });
test("a repaired line asks for a reboot, and not for thirteen services", async () => { const r = await at("g3", 2, BAD, "sudo reboot", GOOD); assert.deepEqual(r.done, []); assert.match(r.last[0], /^That part is right now\. But the server is only half started\. Type `reboot`/); });
test("after that reboot the step counts", async () => { assert.deepEqual((await at("g3", 2, BAD, "sudo reboot", GOOD, "reboot")).done, [2]); });
test("a rescue target is named as the reason", async () => { const r = await at("j5", 1, "sudo systemctl set-default rescue.target", "sudo reboot"); assert.match(r.last[0], /^It came up in rescue mode/); });
test("a normal reboot gets no comment when nothing is wrong", async () => { assert.deepEqual((await at("a3", 1, "sudo reboot")).said, []); });
test("a reboot that shows what is missing gets its sentence right away", async () => { const r = await at("g-boss", 5, "sudo sed -i '/data/d' /etc/fstab", "sudo reboot"); assert.deepEqual(r.done, []); assert.ok(r.last, "silence"); });
