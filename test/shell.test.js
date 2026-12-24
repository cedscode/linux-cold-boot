import { test } from "node:test";
import assert from "node:assert/strict";
import { bang } from "../src/sim/shell/repl.js";
import { Bench } from "../src/sim/headless.js";
import { Desk } from "../src/game/desk.js";

const H = ["ls /srv", "cat a.txt b.txt", "systemctl status sshd"];
const BECOMES = [["sudo !!", "sudo systemctl status sshd"], ["echo !$", "echo sshd"], ["echo !^", "echo status"], ["echo !*", "echo status sshd"], ["!cat", "cat a.txt b.txt"], ["!1", "ls /srv"], ["!-2", "cat a.txt b.txt"], ["^status^restart", "systemctl restart sshd"], ["echo \"it's !!\"", "echo \"it's systemctl status sshd\""], ["echo 'no !!' !$", "echo 'no !!' sshd"], ["cat << E\n!!\nE\necho !$", "cat << E\n!!\nE\necho sshd"]];
for (const [line, want] of BECOMES) test(`history: ${JSON.stringify(line)}`, () => assert.deepEqual(bang(line, H), { line: want, hit: true }));
for (const line of ["echo 'wow !!'", "ls [!a]*", "echo ${!HOME}", "kill $!", "# wow !!", "echo hi # !!", "echo \\!!", "echo \"wow!\"", "test ! -f x", "if ! grep -q x y; then echo no; fi", "cat > a.sh << 'END'\n#!/bin/bash\necho hi!!\nEND"]) test(`no history: ${JSON.stringify(line)}`, () => assert.deepEqual(bang(line, H), { line, hit: false }));
test("an event that is not there", () => { assert.deepEqual(bang("!nope", H), { bad: "!nope" }); assert.deepEqual(bang("echo \"#!/bin/bash\"", H), { bad: "!/bin/bash" }); });

test("a script written through a heredoc arrives complete and runs", async () => {
  const b = await Bench.fresh(); await b.run("cat > hi.sh << 'END'\n#!/bin/bash\necho \"hi $1!\"\nEND"); assert.equal(b.sys.vfs.cat("/home/ced/hi.sh"), "#!/bin/bash\necho \"hi $1!\"\n"); await b.run("chmod +x hi.sh"); assert.equal((await b.run("./hi.sh Pip")).out, "hi Pip!\n");
});
test("the terminal explains the ! in double quotes", async t => {
  const d = new Desk({}, { calm: true }); t.after(() => d.close()); await d.open(); const wait = ms => new Promise(r => setTimeout(r, ms)), text = () => JSON.stringify(d.tty.v ?? "") + JSON.stringify(d.tty.lines ?? d.tty.rows ?? "");
  for (let i = 0; i < 100 && !d.tty.input; i++) await wait(2); d.tty.paste("echo \"#!/bin/bash\" > a.sh"); d.tty.key("Enter"); for (let i = 0; i < 100 && !/Single quotes/.test(text()); i++) await wait(2);
  assert.match(text(), /event not found/); assert.match(text(), /Single quotes leave it alone/);
});

/* A job is called what its own command is called, not what the whole line was. */
const JOBS = [
  ["sleep 100 & jobs", "sleep 100"], ["sleep 80 & sleep 90 & jobs", "sleep 80", "sleep 90"], ["cd /tmp; sleep 90 > /dev/null 2>&1 & jobs", "sleep 90 > /dev/null 2>&1"],
  ["sleep 90 | cat & jobs", "sleep 90 | cat"], ["sleep 90 && echo hi & jobs", "sleep 90 && echo hi"], ["(sleep 90; echo hi) & jobs", "(sleep 90; echo hi)"],
  ["sleep 90 & # a nap", "sleep 90"], ["eval 'sleep 90 &'; echo hi", "sleep 90"], ["sleep \\\n  90 &", "sleep 90"], ["for i in 1 2; do sleep 9$i & done", "sleep 9$i", "sleep 9$i"],
];
for (const [line, ...want] of JOBS) test(`the name of a job: ${JSON.stringify(line)}`, async () => { const b = await Bench.fresh(); await b.run(line); assert.deepEqual(b.con.jobs.map(j => j.src), want); });
test("jobs prints them like bash", async () => { const b = await Bench.fresh(); assert.equal((await b.run("sleep 80 & sleep 90 & jobs")).out, `[1]-  ${"Running".padEnd(24)}sleep 80 &\n[2]+  ${"Running".padEnd(24)}sleep 90 &\n`); });
