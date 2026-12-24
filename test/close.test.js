import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, byId } from "../src/game/missions/index.js";
import { MissionRun } from "../src/game/run.js";
import { ROOT, pipelines, words } from "../src/game/close.js";
import { LOST } from "../src/game/checks.js";
import { Bench } from "../src/sim/headless.js";

/** Type one line at the start of a step. Returns what Dash says, true when the step passed, null for silence. */
async function attempt(m, i, line) {
  let said = null, passed = false; const run = new MissionRun(m, { near: t => { said = t; }, pass: () => { passed = true; } }), p = await run.start(i), b = new Bench(p.sys);
  await b.login(); Object.assign(b.sh, p.shell); b.con.jobs = p.jobs; await b.run(line, ""); await run.after(b.log[0], b.sys); return passed || said;
}

test("a shell line is read the way a person reads it", () => {
  assert.deepEqual(words("grep -h 'a b' \"c d\" e\\ f # note").map(x => x.w), ["grep", "-h", "a b", "c d", "e f"]);
  assert.deepEqual(words("ls /srv 2>/dev/null >x&&echo $(date +%F)").map(x => x.w ?? x.op), ["ls", "/srv", "2>", "/dev/null", ">", "x", "&&", "echo", "$(date +%F)"]);
  const [[cut, sort]] = pipelines("sudo -u boz cut -d, -f2 ~/calls.csv | sort -rn > out.txt");
  assert.deepEqual([cut.name, cut.sudo, cut.as, [...cut.opts], cut.args], ["cut", true, "boz", ["d", "f"], [",", "2", "/home/ced/calls.csv"]]); assert.deepEqual([sort.name, [...sort.opts], sort.to], ["sort", ["r", "n"], [[">", "out.txt"]]]);
});

const SAYS = [
  ["a1", 5, "ls -a", "Right command, two options short."],
  ["a1", 5, "ls -la", "All there. But the sizes are plain bytes, and a human wants K or M."],
  ["a1", 4, "cat breaker", "Right command. Check the words after it."],
  ["b2", 3, "cut -d, -f2 calls.csv", "Good so far. One more command belongs behind a pipe."],
  ["b3", 1, "ls /srv/station", "That is the right text. It went to the screen, and not into a file."],
  ["c1", 4, "usermod -c 'Kai - pilot' kai", ROOT],
  ["c1", 5, "su - kai", "`su` asks for Kai's password. If root asks for you, it does not."],
  ["d3", 5, "sudo cat /srv/pantry/cold/cheese.txt", "Right command, wrong person. Who should run it?"],
  ["e3", 2, "systemctl start httpd", ROOT],
  ["e3", 4, "sudo systemctl start httpd", "Right tool, other job. What should `systemctl` do here?"],
  ["e5", 3, "pkill -9 heatbeat", ROOT],
  ["g2", 2, "fdisk /dev/vdb", ROOT],
  ["g4", 2, "sudo vgcreate", "Right command. Now tell it what to work on."],
  ["g4", 4, "sudo mkfs.xfs /dev/ice/cores", "That is one part of it. There is a little more to do."],
  ["h5", 3, "firewall-cmd --permanent --add-service=http", ROOT],
  // answers that would wreck a real server must not pass, and must be explained
  ["b3", 5, "echo 'door: sealed' | sudo tee /etc/motd", LOST],
  ["b3", 5, "sudo echo 'door: sealed' >> /etc/motd", "`sudo` covered the command. The file was opened by your own shell, without root. `tee` solves this."],
  ["g3", 2, 'echo "UUID=$(sudo blkid -s UUID -o value /dev/vdb1) /data xfs defaults 0 0" | sudo tee /etc/fstab', LOST],
  ["g6", 4, "echo '/swapfile none swap defaults 0 0' | sudo tee /etc/fstab", LOST],
  ["h2", 6, "echo '10.40.0.77 coffee' | sudo tee /etc/hosts", LOST],
  ["c2", 4, "sudo groupdel lab", "The whole group is gone now, for everybody in it. Only pip had to leave. Rewind brings it back."],
  ["c3", 2, "echo 'boz ALL=(root) /usr/bin/systemctl restart chronyd' | sudo tee /etc/sudoers", "That went over the main file, /etc/sudoers. Your own rule is gone too. Rewind, and use /etc/sudoers.d/boz."],
  ["c4", 4, "sudo userdel kai", "The account is gone already. It should close on that day, not now. Rewind brings it back."],
  ["i5", 6, "sudo userdel -r pip", "That did not lock the account, it removed it. Rewind brings it back."],
  ["j1", 1, "printf '#!/bin/bash\\necho REPORT\\ndat\\n' > ~/report.sh", "Bash says: line 3: dat: command not found"],
  ["j1", 2, "./report.sh", "That file has no x bit yet. `ls -l` shows it."],
  ["j1", 3, "printf '#!/bin/bash\\necho \"Good evening $1\"\\n' > ~/greet.sh", "Not yet. For Boz it prints \"Good evening Boz\"."],
  ["j2", 2, "printf '#!/bin/bash\\nif systemctl is-active --quiet $1; then\\n  echo \"$1 up\"\\n' > ~/check.sh", "Bash says: line 4: syntax error: unexpected end of file"],
  ["j2", 2, "printf '#!/bin/bash\\nif [ systemctl is-active $1 ]; then echo \"$1 up\"; else echo \"$1 DOWN\"; fi\\n' > ~/check.sh", "No brackets here. `if` can run the command itself."],
  ["j2", 2, "printf '#!/bin/bash\\nif systemctl is-active $1; then echo \"$1 up\"; else echo \"$1 DOWN\"; fi\\n' > ~/check.sh", "`systemctl` prints its own word as well. One option keeps it quiet."],
  ["j1", 2, "bash report.sh", "That works without the x bit, because bash opens the file. This time run the file itself."],
  ["a2", 6, "cd ~ && cd -", "The dash took you to where you were before, and that was home as well. Go to /srv/station, go home, then try the dash again."],
  ["a3", 2, "cp crate/* shelves/dry/coffee/", "The coffee is there, and so is half of the crate. Only the coffee belongs on that shelf. Rewind, or clear it out."],
  ["a3", 3, "mv crate/* shelves/dry/", "That did it. But `crate/cod.old`, `crate/coffee.txt` and 3 more are gone, and nobody asked for that. Rewind brings them back."],
  ["a4", 3, "tail door.log", "Right end, too many lines."],
  ["a5", 2, "ls -ltr /var/log", "Sorted, but the newest is at the bottom. The r turns it around, so leave it out."],
  ["c1", 2, "sudo passwd -d kai", "That did it. But `kai` needs no password at all now, and nobody asked for that. Undo that part, and it counts."],
  ["d1", 4, "cat lockers/open.sh", "That is what the script says inside. Now let it run."],
  ["d3", 4, "sudo chmod -R a+rX /srv/pantry", "Now everybody on the station may look in. The crew was enough: take it away from others again."],
  ["d4", 4, "sudo chmod 1777 /srv/lab", "Now the whole station may write in there. /tmp wants that, the lab does not."],
  ["d5", 4, "sudo setfacl -m u:yun:r /srv/lab", "That is a rule for the folder itself. For what comes later, it has to be a default."],
  ["e1", 3, "sudo pkill -9 icemelt", "It is gone, but nobody asked it. KILL lets a program finish nothing, so keep it for the stubborn ones. Rewind, and try without the 9."],
  ["e4", 2, "sudo journalctl", "The reason is in there, between everything else. One option shows the log of one service only."],
  ["g2", 5, "findmnt /data", "That is the type. How big is it?"],
  ["i2", 4, "cat /var/www/html/index.html", "That is the file itself. The question is whether the web server hands it out, so ask the web server."],
  ["j3", 4, "tail /var/log/cron", "That needs root. One word in front changes it."],
  ["h5", 3, "sudo firewall-cmd --add-service=http", "Right command, one option short."],
  ["h5", 3, "sudo firewall-cmd --reload", "The reload threw it away, because it was never saved. Once more, with `--permanent`."],
  ["i3", 4, "sudo systemctl status httpd", "Right tool, other job. What should `systemctl` do here?"],
  ["j-boss", 1, "sudo sed -i 's/^\\* \\* \\* \\* \\*/4 0 * * */' /etc/cron.d/cuckoo", "That is four minutes past midnight. The minute comes first, then the hour."],
  ["j-boss", 2, "sudo sed -i 's#\\* /usr#* mags /usr#' /etc/cron.d/report", "Now it has a user. But `mags` may not write into /var/log. Who may?"],
  ["j-boss", 2, "sudo sed -i 's#^0 5 \\* \\* \\* /usr#0 6 * * * root /usr#' /etc/cron.d/report", "It has a user now. But the time was right before: 05:00, every day."],
  ["j-boss", 3, "sudo systemctl start wake-cook.timer", "It cannot start with that time. Read `OnCalendar` again: how many hours does a day have?"],
  ["j-boss", 3, "sudo sed -i 's/25:30/05:30/' /etc/systemd/system/wake-cook.timer", "The file is right. systemd has to read it again, and the timer has to be started."],
  ["j-boss", 4, "sudo sed -i '2a set -u' /usr/local/bin/nest-clean", "Without a word it refuses now. With an empty one, `nest-clean ''`, it still runs `rm -rf /*`."],
  ["j-boss", 4, "sudo sed -i 's#rm -rf .*#echo no#' /usr/local/bin/nest-clean", "It refuses now. But it no longer empties a real folder."],
  ["j-boss", 4, "sudo sed -i 's#$NEST/#\"$NEST\"/#' /usr/local/bin/nest-clean", "Called without a folder, it still runs `rm -rf /*`. I tried it on a copy."],
  ["j5", 3, "sudo sysctl -w vm.swappiness=10", "That changed it already. First look, then change."],
  ["z-boss", 1, "sudo pkill panic", "It came back. Something restarts it. Who restarts things here?"],
  ["z-boss", 1, "sudo rm /usr/local/sbin/panic", "The file is gone. The process does not care, it is in memory already. Stop that too."],
  ["z-boss", 1, "sudo systemctl mask panic", "Its unit file is in the way, so `mask` cannot close it off. Stopping and disabling is enough."],
  ["a4", 5, "sudo tail -f /var/log/messages", "That follows something else. The door writes into door.log."],
  ["b1", 6, "sudo grep -rl . /etc/ssh", "Other files are in that list as well. Only those with the word PasswordAuthentication in them."],
  ["b2", 5, "cut -d, -f2 calls.csv | uniq -c | sort -rn", "Some names appear several times. The names have to stand together before `uniq` counts them, so there are two sorts in this line."],
  ["b4", 4, "find hangar -type f -mtime +3", "The old ones are in there, with younger ones. The number counts days, and a plus in front means more than."],
  ["c1", 1, "sudo useradd -m -s /bin/sh kai", "The account is there, with a home folder. Its shell is `/bin/sh`, and it should be bash."],
  ["c2", 5, "getent group", "It is in that list, with every other group. Name the one you want."],
  ["c4", 1, "sudo chage -l boz", "That is somebody else's password. The question was Pip."],
  ["c-boss", 1, "cat /etc/passwd", "It is in that list, with everybody else. Only the accounts with user ID 0, please."],
  ["d3", 4, "sudo chmod -R 050 /srv/pantry", "The crew may read it now, and Mags may not any more. The first digit is the owner. Rewind brings that back."],
  ["e4", 1, "systemctl", "It is in that list, with everything that runs fine. One option leaves only what failed."],
  ["e4", 5, "journalctl -p err", "One of these is from yesterday, before the last start. `-b` leaves out what came before."],
  ["e4", 5, "journalctl -u melt-pump -p err", "That is one service only. Leave its name out, and you see them all."],
  ["f4", 4, "diff /srv/station /tmp/check/srv/station", "That was the first level only. One letter lets it go down into the folders."],
  ["f4", 4, "diff -r /srv/station /tmp/check", "Those two are not the same folder on both sides. Look with `ls /tmp/check` how deep the copy sits."],
  ["g5", 4, "sudo lvextend -r -L +1G /dev/ice/cores", "Bigger, but not everything. `sudo vgs` shows what is still left."],
  ["h3", 5, "curl -s -o /dev/null -w '%{http_code}\\n' http://relay/", "That is the code of another page. Monitoring asks for /health."],
  ["h5", 3, "sudo firewall-cmd --permanent --add-service=http", "Saved. Now the reload: what is still open after it was really saved."],
  ["i1", 2, "ls -Z /var/www/html", "The labels are there. Now with the permissions next to them: one more option."],
  ["i1", 2, "ls -l /var/www/html", "The permissions are there. The label is missing, and it has a letter of its own."],
  ["i5", 3, "sudo grep 'Failed password' /var/log/secure | awk '{print $(NF-3)}' | sort | uniq -c", "Counted. Now the loudest one belongs on top: turn the order around."],
  ["i5", 4, "sudo grep sshd /var/log/secure", "The hit is in there, between all the misses. Only the accepted ones, please."],
  ["i5", 5, "sudo firewall-cmd --permanent --add-rich-rule='rule family=\"ipv4\" source address=\"203.0.113.9\" service name=\"ssh\" reject'; sudo firewall-cmd --reload", "That closes one door for it. It should not get in anywhere."],
  ["j1", 4, "sudo install -m 777 ~/report.sh /usr/local/bin/report", "Mags can run it. Anybody can rewrite it now, too. Only you and root should."],
  ["j2", 2, "printf '#!/bin/bash\\nif systemctl is-enabled --quiet \"$1\"; then echo \"$1 up\"; else echo \"$1 DOWN\"; fi\\n' > check.sh", "Then somebody stops crond, and your script still says it is up. Ask whether it is active now, not whether it starts at boot."],
  ["j6", 4, "echo SystemMaxUse=200M | sudo tee /etc/systemd/journald.conf && sudo systemctl restart systemd-journald", "The line lost its header. Without [Journal] above it, systemd ignores the line."],
  ["a4", 5, "tail -N 3 -f door.log", "Right command. Look at the options again."],
  ["c3", 2, "echo 'boz relay = NOPASSWD: /usr/bin/systemctl restart chronyd' | sudo tee /etc/sudoers.d/boz", "That rule is for another machine. The word in front of the = is the host. ALL fits everywhere."],
  ["g3", 1, "ls /dev/disk/by-uuid", "The ID is in that list, but nothing says which disk it belongs to."],
  ["h3", 5, "curl -o /dev/null -w '%{http_code}\\n' http://relay/health", "That is the code, with a progress meter around it. One more letter keeps curl quiet."],
  ["j1", 4, "sudo install -m 75 ~/report.sh /usr/local/bin/report", "Mags can run it, but not everybody can. Owner, group and others each need r and x."],
  ["h-boss", 3, "sudo sed -i 's/^Listen .*/Listen 80/' /etc/httpd/conf/httpd.conf; sudo systemctl reload httpd", "The file is right, but httpd ended over it: on a reload it cannot open a port that it still holds. Start it again."],
  ["h-boss", 3, "sudo sed -i 's/^Listen .*/Listen 80/' /etc/httpd/conf/httpd.conf; sudo systemctl stop httpd", "The file is right. Now httpd itself is down. Start it."]
];
for (const [id, n, line, says] of SAYS) test(`${id} step ${n}: "${line}"`, async () => assert.equal(await attempt(byId[id], n - 1, line), says));

test("something unrelated gets no comment", async () => { assert.equal(await attempt(byId.a1, 4, "date"), null); assert.equal(await attempt(byId.e3, 1, "cat welcome.txt"), null); });

/* ---------- a sensible slip never meets silence ---------- */
const q = w => /^[\w@%+=:,./~*{}\[\]-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`, join = L => L.map(x => x.op ?? q(x.w)).join(" ");
/** The right answer without its sudo, its last option, its last word or its last pipe. */
function slips(fix) {
  if (/\$|<</.test(fix)) return []; const L = words(fix), root = L[0]?.w === "sudo", out = [], last = f => L.reduce((r, x, i) => f(x, i) ? i : r, -1), cut = i => { if (i > 0) out.push(join(L.filter((_, k) => k !== i))); }; if (root && /^-/.test(L[1]?.w ?? "")) return [];
  if (root) out.push(join(L.slice(1))); cut(last((x, i) => x.w && /^-./.test(x.w) && i)); if (!/^(bash|ssh|sudo su)\b/.test(fix)) cut(last((x, i) => x.w && !/^-./.test(x.w) && i > (root ? 1 : 0) && !L[i - 1]?.op)); const pipe = last(x => x.op === "|"); if (pipe > 0) out.push(join(L.slice(0, pipe))); return out;
}
const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
for (const m of ALL) if (!m.boss && (!only.length || only.some(o => m.id.startsWith(o)))) test(`${m.id} answers every near miss`, async () => {
  const quiet = []; for (const [i, s] of m.steps.entries()) { const fix = [s.fix].flat()[0]; if (typeof fix === "string") for (const line of slips(fix)) if (!await attempt(m, i, line)) quiet.push(`step ${i + 1}: ${line}`); } assert.deepEqual(quiet, []);
});
