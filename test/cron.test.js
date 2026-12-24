import { test } from "node:test";
import assert from "node:assert/strict";
import { Bench } from "../src/sim/headless.js";
import { cronLine, sameCron } from "../src/sim/schedule.js";

/** What a real cron answers to the usual slips. The clue has to name the right field. */
const SLIPS = [
  ["30 2 * * /usr/local/bin/backup-notes", "bad day-of-week"],   // one star missing
  ["* * * * * * date", "bad command"],                          // one star too many
  ["30 2 * * *", "bad command"],
  ["61 2 * * * date", "bad minute"],
  ["30 24 * * * date", "bad hour"],
  ["30 2 32 * * date", "bad day-of-month"],
  ["30 2 * 13 * date", "bad month"],
  ["30 2 * * 8 date", "bad day-of-week"],
  ["@dayly date", "bad time specifier"],
  ["date", "bad minute"]
];
for (const [line, msg] of SLIPS) test(`crontab refuses "${line}": ${msg}`, async () => {
  const b = await Bench.fresh(); await b.login(); await b.run(`cat > c.txt << 'END'\n${line}\nEND`);
  const r = await b.run("crontab c.txt");
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(`^"c.txt":0: ${msg}\\nerrors in crontab file, can't install\\.`));
  assert.match((await b.run("crontab -l")).err, /no crontab for/, "nothing may be saved");
});

test("good lines are taken, and % and * in the command are left alone", async () => {
  const b = await Bench.fresh(); await b.login(); const text = "MAILTO=ced\n*/5 8-18 * * mon-fri echo hi\n@daily ls *\n30 2 1,15 * 0 date +\\%F\n";
  await b.run(`cat > c.txt << 'END'\n${text}END`);
  assert.equal((await b.run("crontab c.txt")).code, 0); assert.equal((await b.run("crontab -l")).out, text);
  assert.equal(cronLine("30 2 * * * tar czf a.tgz *").cmd, "tar czf a.tgz *");
});

test("different ways to write the same time are the same", () => {
  assert.ok(sameCron("0 0 * * *", "@daily")); assert.ok(sameCron("*/10 * * * *", "0,10,20,30,40,50 * * * *")); assert.ok(sameCron("0 6 * * 7", "0 6 * * sun"));
  assert.ok(!sameCron("30 2 * * *", "2 30 * * *".replace("30", "3")));
});
