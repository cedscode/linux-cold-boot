/** Night Shift: a healthy board, every fault lights a lamp, and the pro's path puts it out. */
import test from "node:test";
import assert from "node:assert/strict";
import { Bench } from "../src/sim/headless.js";
import { Kit } from "../src/game/kit.js";
import { FAULTS, ROWS, board, faultById, guard, nightWith, pickFault, station } from "../src/game/faults.js";

const red = L => L.filter(l => l.bad).map(l => `${l.id}: ${l.bad}`);
test("a good night: every lamp is green", async () => { const b = await Bench.fresh(); await station(new Kit(b)); assert.deepEqual(red(await board(b.sys)), []); });
for (const f of FAULTS) test(`night shift ${f.id}: ${f.title}`, async () => {
  const sys = await nightWith(f), before = red(await board(sys)); assert.ok(before.length, "no lamp is red");
  const rest = guard(f, sys), bugs = [], b = new Bench(sys, { bug: (e, c) => bugs.push(`${c.name}: ${e.stack}`) }); await b.login(); await b.run(...f.path);
  assert.deepEqual(bugs, []); assert.deepEqual(red(await board(b.sys, rest)), [], `still red after the path. Before: ${before.join(", ")}\n${b.io.text.slice(-900)}`);
  if (process.env.SHOW) console.log(f.id.padEnd(10), before.join(" | "));
});
/** The board after some lines, typed on a night with this fault. */
async function night(id, ...lines) { const f = faultById[id], sys = await nightWith(f), rest = guard(f, sys), b = new Bench(sys); await b.login(); await b.run(...lines); return red(await board(b.sys, rest)); }
for (const [id, ...L] of [
  ["wall", "sudo firewall-cmd --add-service=http", "sudo firewall-cmd --runtime-to-permanent"], ["wall", "sudo firewall-cmd --permanent --add-port=80/tcp", "sudo firewall-cmd --reload"], ["squatter", "sudo fuser -k 80/tcp", "sudo systemctl start httpd"], ["badge", "sudo restorecon -R /var/www"],
  ["full", "sudo truncate -s 0 /var/log/heater/debug.log"], ["ghost", "sudo pkill heaterd"], ["unplugged", "sudo sed -i 's/xsf/xfs/' /etc/fstab", "sudo mount /data"], ["shelf", "sudo lvextend -L +2G -r /dev/ice/data"], ["dns", "sudo nmcli con mod ens192 ipv4.dns 10.40.0.2", "sudo systemctl restart NetworkManager"],
  ["liar", "sudo sed -i '/mirror/d' /etc/hosts"], ["expired", "sudo usermod -e '' pip"], ["wheel", "sudo gpasswd -a yun wheel"], ["keys", "sudo chmod go-rwx /home/ines/.ssh /home/ines/.ssh/authorized_keys"]
]) test(`night shift ${id}, another way: ${L.join("; ")}`, async () => assert.deepEqual(await night(id, ...L), []));
for (const [id, line, says] of [
  ["wall", "sudo systemctl disable --now firewalld", /^rest: Careful: `firewalld` is off now, and stays off after a reboot, and nobody asked for that\.$/], ["badge", "sudo setenforce 0", /^rest: Careful: SELinux does not stop anything now/], ["closed", "sudo chmod -R 777 /var/www", /^rest: Careful: `\/var\/www` got other rights too/],
  ["shelf", "sudo rm /data/archive/2026-spring.tar", /^rest: Careful: `\/data\/archive\/2026-spring\.tar` is gone, .* Starting the night over brings it back\.$/], ["locked", "sudo passwd -d mags", /^rest: Careful: `mags` needs no password at all now/], ["lazy", "sudo chmod 777 /usr/local/bin/nightly-backup", /^jobs: anybody can change the script$/]
]) test(`night shift ${id} is not over with: ${line}`, async () => { const L = await night(id, line); assert.ok(L.some(l => says.test(l)), L.join("\n")); });
test("the board always has the same lamps", async () => { const ids = ROWS.map(l => l.id), sys = await nightWith(FAULTS[0]); assert.deepEqual((await board(sys)).map(l => l.id), ids); sys.s.emergency = "Dependency failed for /data."; assert.deepEqual((await board(sys)).map(l => l.id), ids); });
test("faults come from pods you know, and do not repeat at once", () => {
  assert.equal(new Set(FAULTS.map(f => f.id)).size, FAULTS.length); for (let i = 0; i < 50; i++) { const f = pickFault(["bunk"], ["shell", "locked"], () => i / 50); assert.ok(f.pods.includes("bunk") && !["shell", "locked"].includes(f.id)); }
  assert.ok(pickFault([], [])); for (const f of FAULTS) for (const t of [f.root, f.clue, f.title]) assert.ok(!t.includes("\u2014"));
});
