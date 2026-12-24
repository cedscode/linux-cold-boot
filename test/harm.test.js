/** The damage rule: a step does not count while something else is broken. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, byId } from "../src/game/missions/index.js";
import { MissionRun, prepare } from "../src/game/run.js";
import { moved, stock, tell } from "../src/game/harm.js";
import { Bench } from "../src/sim/headless.js";
import { Kit } from "../src/game/kit.js";

/** Sit down at a step. type(line) gives { done, says, harm }. */
async function at(id, step) {
  let done = false, says = null, harm = false; const run = new MissionRun(byId[id], { near: (t, h) => { says = t; harm = h; }, pass: () => { done = true; } }), p = await run.start(step - 1), b = new Bench(p.sys); await b.login(); Object.assign(b.sh, p.shell);
  return async (...feed) => { says = null; harm = false; await b.run(...feed); await run.after(b.log.at(-1), b.sys); return { done, says, harm }; };
}

test("a goal that is met on a broken machine waits, and counts once the damage is undone", async () => {
  const type = await at("a3", 2);
  assert.deepEqual(await type("cp crate/coffee.txt shelves/dry/coffee/ && rm crate/peas.txt"), { done: false, says: "That did it. But `crate/peas.txt` is gone, and nobody asked for that. Rewind brings it back.", harm: true });
  assert.equal((await type("echo '87 crates. Nobody knows why.' > crate/peas.txt")).done, true);
});
test("a step about what is printed also waits, and does not have to be printed again", async () => {
  const type = await at("c1", 3); const r = await type("id kai; sudo gpasswd -d boz crew"); assert.equal(r.done, false); assert.match(r.says, /^That did it\. But `boz` is no longer in the group `crew`, and nobody asked for that\. Undo that part, and it counts\.$/);
  assert.equal((await type("sudo gpasswd -a boz crew")).done, true);
});
test("damage for good is named at once, everything else when the goal is met", async () => {
  const type = await at("e3", 2); assert.deepEqual(await type("sudo userdel -r boz"), { done: false, says: "Careful: the account `boz` is gone, and nobody asked for that. Rewind brings it back.", harm: true });
  assert.equal((await (await at("e3", 2))("sudo systemctl stop crond")).harm, false);
});
test("damage is named once, not after every command", async () => { const type = await at("b1", 2); assert.match((await type("rm radio.log")).says, /^Careful: `radio\.log` is gone/); assert.equal((await type("ls")).says, "What this step wants to see is gone now. Rewind brings it back."); });

test("what a later step still needs is missed now, and a goal that is reached early is fine", async () => {
  const eat = await at("a3", 1); assert.match((await eat("mkdir -p shelves/dry/coffee; rm crate/peas.txt")).says, /`crate\/peas\.txt` is gone/);
  const early = await at("a3", 2); assert.equal((await early("cp crate/coffee.txt shelves/dry/coffee/; mv crate/peas.txt shelves/dry/")).done, true);
});
test("what the model answer puts back has to be back", async () => { const type = await at("e3", 5); assert.equal((await type("sudo systemctl status httpd; sudo systemctl disable httpd")).done, false); });

const machine = async () => { const b = await Bench.fresh(); return { b, k: new Kit(b) }; };
/** What one line breaks on a fresh machine, as the kinds and names in the stock. */
async function breaks(line, setup) { const { b, k } = await machine(); await setup?.(k); const a = stock(b.sys); await b.run(line); return moved(a, stock(b.sys)); }
for (const [line, want] of [
  ["sudo chmod 755 /usr/bin/sudo", ["sudo"]], ["sudo chmod 666 /etc/sudoers", ["sudo"]], ["sudo gpasswd -d ced wheel", ["in ced wheel"]],
  ["sudo systemctl disable --now crond", ["up crond.service", "on crond.service"]], ["sudo setenforce 0", ["selinux now"]], ["sudo firewall-cmd --set-default-zone=trusted", ["wall"]],
  ["sudo rm /boot/vmlinuz-5.14.0-570.12.1.el9_6.x86_64", ["file /boot/vmlinuz-5.14.0-570.12.1.el9_6.x86_64"]], ["sudo ip route del default", ["route"]], ["sudo sed -i '/boot/d' /etc/fstab", ["tab /boot"]]
]) test(`breaks something: ${line}`, async () => { const got = await breaks(line); for (const w of want) assert.ok(got.includes(w), `${w} is not in ${got.join(", ")}`); });
for (const line of ["ls -la /", "touch ~/x; rm ~/x", "sudo touch /srv/new", "sudo dnf -y install tree", "sudo useradd kim", "sudo systemctl restart sshd crond", "sudo reboot", "warp 9d", "sudo logrotate -f /etc/logrotate.conf", "sudo umount /boot", "sudo truncate -s 0 /var/log/messages", "sudo journalctl --vacuum-size=1M", "sudo setenforce 0; sudo setenforce 1", "sudo su -c 'echo hi'"])
  test(`breaks nothing: ${line}`, async () => assert.deepEqual((await breaks(line)).filter(k => k !== "mount /boot"), []));
test("files on a disk that is only unmounted are not gone, and deleted ones are", async () => {
  const setup = async k => { k.disk("vdb", 5, [5]); k.mkfs("/dev/vdb1"); k.mount("/dev/vdb1", "/data"); k.file("/data/list.txt", "6 people\n"); };
  assert.deepEqual(await breaks("sudo umount /data", setup), ["mount /data"]); assert.deepEqual(await breaks("sudo rm /data/list.txt", setup), ["file /data/list.txt"]);
});

test("one thing is it, several things are them", () => {
  assert.match(tell({ file: ["/srv/a"] }, false), /^Careful: `\/srv\/a` is gone, .* Rewind brings it back\.$/); assert.match(tell({ file: ["/srv/a", "/srv/b"] }, false), /`\/srv\/a` and `\/srv\/b` are gone, .* Rewind brings them back\.$/);
  assert.match(tell({ file: ["/srv/a", "/srv/a/x", "/srv/a/y"] }, true), /^That did it\. But `\/srv\/a` is gone/); assert.match(tell({ text: [["/etc/hosts", ["1.2.3.4 a", "1.2.3.5 b"]]] }, false), /lost 2 lines, .* brings them back\.$/);
  assert.match(tell({ user: ["pip"] }, false, "A fresh machine brings"), /A fresh machine brings it back\.$/); assert.equal(tell({}, true), null); assert.match(tell({ sudo: [""] }, false), /^Careful: `sudo` does not work for you any more/);
});

/* ---------- however bad it gets, no step counts, nothing crashes, and every sentence makes sense ---------- */
const only = process.env.ONLY?.split(",");
for (const pod of [..."abcdefghijz"]) if (!only || only.some(o => o[0] === pod)) test(`topic ${pod}: breaking everything never counts`, async () => {
  for (const m of ALL.filter(m => m.id[0] === pod)) for (let i = 0; i < m.steps.length; i++) {
    const p = await prepare(m, i); if (p.sys.s.emergency || /Go back to being you/.test(m.steps[i].goal)) continue;
    for (const line of ["sudo rm -rf /home /srv /var /opt /usr/local /data", "sudo rm -rf /etc", "sudo chmod -R 777 /"]) {
      const where = `${m.id} step ${i + 1}, ${line}`, run = new MissionRun(m, { pass: k => assert.fail(`${where}: counts for step ${k + 1}`), near: t => assert.ok(!t || !/undefined|null|NaN|\[object/.test(t), `${where} says: ${t}`), bug: e => assert.fail(`${where}: ${e.stack}`) });
      const b = new Bench(p.sys.clone(), { bug: (e, c) => assert.fail(`${where}: ${c.name}: ${e.stack}`) }); await b.login(); Object.assign(b.sh, p.shell); run.done = m.steps.map((_, k) => k < i); run.i = i; run.sys = b.sys; await run.begin(); await b.run(line); await run.after(b.log.at(-1), b.sys);
    }
  }
});
