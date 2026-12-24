import { test } from "node:test";
import assert from "node:assert/strict";
import { Bench } from "../src/sim/headless.js";

const plain = s => s.replace(/\x1b\[[\d;]*m/g, "");
/** A machine with one small service, and the lines given added to its [Service] section. */
async function service(...lines) {
  const b = await Bench.fresh();
  await b.run("sudo tee /usr/local/bin/warm > /dev/null << 'END'\n#!/bin/bash\nwhile true; do echo warm; sleep 30; done\nEND"); await b.run("sudo chmod 755 /usr/local/bin/warm");
  await b.run(`sudo tee /etc/systemd/system/warm.service > /dev/null << 'END'\n[Service]\nExecStart=/usr/local/bin/warm\n${lines.join("\n")}\nEND`); await b.run("sudo systemctl daemon-reload"); await b.run("sudo systemctl start warm"); return b;
}
const runsAs = b => b.sys.s.procs.filter(p => /\/warm/.test(p.cmd)).map(p => p.user), log = async b => plain((await b.run("sudo journalctl -u warm --no-pager")).out);

test("a service without User= runs as root", async () => { assert.deepEqual(runsAs(await service()), ["root"]); });
test("DynamicUser=yes makes up a user with the name of the service", async () => { const b = await service("DynamicUser=yes"); assert.deepEqual(runsAs(b), ["warm"]); assert.equal(b.sys.user("warm"), null); });
test("systemd warns about the user nobody and starts the service anyway", async () => { const b = await service("User=nobody"); assert.deepEqual(runsAs(b), ["nobody"]); assert.match(await log(b), /warm\.service:3: Special user nobody configured, this is not safe!/); });
test("a service with a user that does not exist fails with 217/USER", async () => { const b = await service("User=ghost"); assert.deepEqual(runsAs(b), []); assert.match(await log(b), /status=217\/USER/); });

/* logrotate reads only the file it is given. The defaults in /etc/logrotate.conf count when that file is the one. */
async function rotated(conf, args) {
  const b = await Bench.fresh(); await b.run("echo one two three | sudo tee /var/log/kettle.log"); await b.run(`sudo tee /etc/logrotate.d/kettle > /dev/null << 'END'\n/var/log/kettle.log {\n${conf}\n}\nEND`); await b.run(`sudo logrotate ${args}`);
  return [...b.sys.vfs.get("/var/log").c].filter(([k]) => k.startsWith("kettle")).map(([k, n]) => `${k}${b.sys.vfs.size(n) ? "" : " (empty)"}`).sort();
}
test("a single file without create leaves no new log behind", async () => assert.deepEqual(await rotated("daily\nrotate 5", "-f /etc/logrotate.d/kettle"), ["kettle.log.1"]));
test("create makes an empty new log", async () => assert.deepEqual(await rotated("daily\nrotate 5\ncompress\ncreate", "-f /etc/logrotate.d/kettle"), ["kettle.log (empty)", "kettle.log.1.gz"]));
test("copytruncate empties the log in place", async () => assert.deepEqual(await rotated("daily\nrotate 5\ncopytruncate", "-f /etc/logrotate.d/kettle"), ["kettle.log (empty)", "kettle.log.1"]));
test("without rotate and without the main config, the old log is gone", async () => assert.deepEqual(await rotated("daily\ncreate", "-f /etc/logrotate.d/kettle"), ["kettle.log (empty)"]));
test("the main config brings its own defaults: rotate 4 and create", async () => { const L = await rotated("daily", "-f /etc/logrotate.conf"); assert.equal(L.length, 2); assert.equal(L[0], "kettle.log (empty)"); });

/* ---------- a reload opens new ports, or ends the server, like the real httpd ---------- */
const web = async (...lines) => { const b = await Bench.fresh(); await b.login("root"); for (const l of ["dnf install -y -q httpd", "systemctl start httpd", ...lines]) await b.run(l); return b; };
const conf = s => `sed -i '${s}' /etc/httpd/conf/httpd.conf`, ports = async b => plain((await b.run("ss -tln")).out).split("\n").map(l => /(\S+:(?:80|8080|8787)) /.exec(l)?.[1]).filter(Boolean).sort();
test("httpd: a reload picks up another allowed port", async () => { const b = await web(conf("s/^Listen .*/Listen 80\\nListen 8080/"), "systemctl reload httpd"); assert.deepEqual(await ports(b), ["*:80", "*:8080"]); });
test("httpd: a reload from 127.0.0.1:80 to 80 ends the server, a start afterwards works", async () => {
  const b = await web(conf("s/^Listen .*/Listen 127.0.0.1:80/"), "systemctl restart httpd"); assert.deepEqual(await ports(b), ["127.0.0.1:80"]);
  assert.equal((await b.run(conf("s/^Listen .*/Listen 80/") + "; systemctl reload httpd")).code, 0); assert.deepEqual(await ports(b), []);
  const st = plain((await b.run("systemctl status httpd --no-pager")).out); assert.match(st, /Active: failed \(Result: exit-code\)/); assert.match(st, /Address already in use: AH00072/);
  await b.run("systemctl start httpd"); assert.deepEqual(await ports(b), ["*:80"]);
});
test("httpd: a reload to a port that SELinux forbids ends the server and leaves a denial", async () => { const b = await web(conf("s/^Listen .*/Listen 8787/"), "systemctl reload httpd"); assert.equal(plain((await b.run("systemctl is-active httpd")).out), "failed\n"); assert.match((await b.run("ausearch -m avc")).out, /name_bind.*src=8787/); });
test("httpd: a reload with a broken file changes nothing", async () => { const b = await web(conf("s/^Listen .*/Lisen 80/")); assert.equal((await b.run("systemctl reload httpd")).code, 1); assert.deepEqual(await ports(b), ["*:80"]); });

/* ---------- the host in a sudo rule ---------- */
for (const [rule, ok] of [["boz ALL = ALL", true], ["boz kernel-point = ALL", true], ["boz ker* = ALL", true], ["boz 10.40.0.0/24 = ALL", true], ["boz relay = ALL", false], ["boz ALLx = ALL", false], ["boz ALL, !kernel-point = ALL", false], ["boz !relay, kernel-point = ALL", true]])
  test(`sudo rule: ${rule}`, async () => { const b = await Bench.fresh(); await b.login("root"); await b.run(`echo '${rule}' > /etc/sudoers.d/t`); assert.equal((await b.run("visudo -c")).code, 0); assert.equal((await b.run("sudo -l -U boz")).code, ok ? 0 : 1); });
