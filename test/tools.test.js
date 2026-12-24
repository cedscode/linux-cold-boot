/** Commands that the missions do not teach, but that people reach for. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Bench } from "../src/sim/headless.js";
import { addDisk } from "../src/sim/storage.js";

const GB = 2 ** 30;
/** Run lines on a fresh machine with a second disk. Gives the last record, and the machine. */
async function run(...lines) { const b = await Bench.fresh(); addDisk(b.sys, "vdb", 10 * GB); let r; for (const l of lines) r = await b.run(...[l].flat()); return { out: r.out.replace(/\x1b\[[\d;]*m/g, ""), err: r.err, code: r.code, sys: b.sys, b }; }
const cat = (sys, f) => sys.vfs.cat(f, null);

/* ---------- archives through pipes ---------- */
test("gzip -c writes a new file and leaves the old one alone", async () => { const { sys, out } = await run("cp welcome.txt a.txt", "gzip -c a.txt > a.gz", "zcat a.gz"); assert.equal(cat(sys, "/home/ced/a.txt"), cat(sys, "/home/ced/welcome.txt")); assert.equal(out, cat(sys, "/home/ced/welcome.txt")); });
test("gzip packs in place, and unpacks again", async () => { const { sys } = await run("cp welcome.txt a.txt", "gzip a.txt", "gunzip a.txt.gz"); assert.equal(cat(sys, "/home/ced/a.txt"), cat(sys, "/home/ced/welcome.txt")); assert.ok(!sys.vfs.has("/home/ced/a.txt.gz")); });
for (const [name, line] of [["gzip from stdin", "cat welcome.txt | gzip | gunzip > b.txt"], ["gzip from a file on stdin", "gzip < welcome.txt > c.gz; gunzip < c.gz > b.txt"], ["tar through a pipe", "tar -cf - welcome.txt | (mkdir -p out && tar -xf - -C out); cp out/welcome.txt b.txt"], ["tar and gzip through a pipe", "tar -cf - welcome.txt | gzip > x.tar.gz; mkdir -p o2; tar -xzf x.tar.gz -C o2; cp o2/welcome.txt b.txt"]])
  test(`${name} keeps the content`, async () => { const { sys } = await run(line); assert.equal(cat(sys, "/home/ced/b.txt"), cat(sys, "/home/ced/welcome.txt")); });
test("tar -t lists what a pipe brings", async () => { assert.match((await run("tar -czf - welcome.txt | tar -tzf -")).out, /^welcome\.txt$/m); });
test("a text file is no archive", async () => { const r = await run("gunzip < welcome.txt"); assert.match(r.err, /not in gzip format/); assert.notEqual(r.code, 0); });

/* ---------- what tools say when a file cannot be read ---------- */
for (const [line, says] of [["tail nope", "tail: cannot open 'nope' for reading: No such file or directory\n"], ["head /var/log/messages", "head: cannot open '/var/log/messages' for reading: Permission denied\n"], ["tac nope", "tac: failed to open 'nope' for reading: No such file or directory\n"], ["sort nope", "sort: cannot read: nope: No such file or directory\n"], ["cat nope", "cat: nope: No such file or directory\n"], ["head /tmp", "head: error reading '/tmp': Is a directory\n"]])
  test(`${line} says why`, async () => { const r = await run(line); assert.equal(r.err, says); assert.equal(r.code, 1); });
test("tail -f gives up when there is nothing it can follow", async () => { const r = await run("tail -f /var/log/messages"); assert.equal(r.code, 1); assert.match(r.err, /Permission denied\ntail: no files remaining\n$/); assert.equal((await run("sudo tail -f /var/log/messages")).code, 130); assert.equal((await run("tail -F nope")).code, 130); });

/* ---------- small options people know ---------- */
test("cat -n numbers every line of a long file", async () => { const { out } = await run("seq 1 40 | cat -n | tail -1"); assert.equal(out.trim(), "40\t40"); assert.match((await run("seq 1 40 > n.txt", "cat -n n.txt | tail -1")).out, /^\s+40\t40$/m); });
test("ls sorts by a word too", async () => { const r = await run("ls -l --sort=time /var/log | head -3"); assert.equal(r.err, ""); assert.match(r.out, /^total/); assert.match((await run("ls --sort=colour")).err, /invalid argument/); });
test("ip -o prints one line each", async () => { const L = (await run("ip -o addr show")).out.trim().split("\n"); assert.ok(L.length >= 2 && L.every(l => /^\d+: \w+ +inet6? /.test(l)), L.join("\n")); });
test("%MEM is RSS as a share of all memory, in ps and in both sort orders", async () => {
  const { out, sys } = await run("ps aux --sort=-%mem"), rows = out.trim().split("\n").slice(1).map(l => l.trim().split(/\s+/)); assert.ok(rows.length > 10);
  for (const r of rows) { const [mem, vsz, rss] = [r[3], +r[4], +r[5]]; assert.equal(mem, (Math.floor(rss * 1024 * 1000 / sys.s.hw.mem) / 10).toFixed(1), r.join(" ")); assert.ok(vsz >= rss, `more in memory than asked for: ${r.join(" ")}`); }
  const ids = async line => (await run(line)).out.trim().split("\n").slice(1).map(l => l.trim().split(/\s+/)[0]); assert.deepEqual((await ids("ps -eo rss,comm --sort=-%mem")).map(Number), (await ids("ps -eo rss,comm --sort=-rss")).map(Number));
});
test("ps r shows only what runs", async () => { const { out } = await run("ps auxr"); assert.ok(out.trim().split("\n").slice(1).every(l => /^R/.test(l.split(/\s+/)[7])), out); });
test("findmnt -D looks like df", async () => { assert.match((await run("findmnt -D /")).out, /^SOURCE +FSTYPE +SIZE +USED +AVAIL +USE% TARGET\n\/dev\/mapper\/polar-root +xfs .* \/\s*$/); });
test("bash can knock on a port by itself", async () => { assert.equal((await run("(</dev/tcp/mirror/80) 2>/dev/null && echo open")).out, "open\n"); assert.notEqual((await run("(</dev/tcp/mirror/81) 2>/dev/null && echo open")).out, "open\n"); });
test("sfdisk reads its orders from a pipe", async () => { const { sys, out } = await run("echo ',5G,L' | sudo sfdisk -q /dev/vdb", "lsblk /dev/vdb"); assert.match(out, /vdb1 .* 5G .* part/); assert.equal(sys.s.blk.disks.vdb?.parts?.length ?? Object.values(sys.s.blk.disks).at(-1).parts.length, 1); });
test("semanage can say: like that other folder", async () => { const { sys } = await run("sudo mkdir -p /srv/web", "sudo touch /srv/web/a.html", "sudo semanage fcontext -a -e /var/www/html /srv/web", "sudo restorecon -R /srv/web"); assert.equal(sys.vfs.get("/srv/web/a.html").se, "httpd_sys_content_t"); });
test("a restart of NetworkManager applies the saved profile", async () => { const { sys } = await run("sudo nmcli con mod ens192 ipv4.dns 10.40.0.9", "sudo systemctl restart NetworkManager"); assert.match(cat(sys, "/etc/resolv.conf"), /^nameserver 10\.40\.0\.9$/m); });
test("a settings file loads when systemd-sysctl restarts", async () => { assert.equal((await run("echo vm.swappiness=10 | sudo tee /etc/sysctl.d/90-swap.conf", "sudo systemctl restart systemd-sysctl", "sysctl -n vm.swappiness")).out, "10\n"); });
test("setsid starts something of its own", async () => { const { b } = await run("printf '#!/bin/bash\\nsleep 3600\\n' > s.sh; chmod +x s.sh", "setsid ./s.sh &"); assert.ok(b.sys.s.procs.some(p => /s\.sh/.test(p.cmd))); });
