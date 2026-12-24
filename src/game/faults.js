/**
 * Night Shift: a healthy station server, a board of lamps, and one thing that is broken.
 * Nobody says what. The shift ends when every lamp is green, also after a reboot.
 */
import { Bench } from "../sim/headless.js";
import { lookup } from "../sim/net.js";
import { cronLine } from "../sim/schedule.js";
import { maySudo } from "../sim/sudoers.js";
import { isActive } from "../sim/systemd.js";
import { System } from "../sim/system.js";
import { httpGet } from "../sim/web.js";
import { Kit } from "./kit.js";
import { moved, stock, tell } from "./harm.js";
import { usual } from "./run.js";
import { web } from "./missions/05-engine-room.js";

const PAGE = "<h1>KERNEL POINT</h1>\npower: on\npeople: 6\npenguins: many\n";
const CREW = { mags: "Mags", boz: "Boz", ines: "Ines", pip: "Pip", yun: "Yun" };
const NIGHTLY = '#!/bin/bash\n# copies the station folder to the archive disk\nset -euo pipefail\nmkdir -p /data/backup\ntar -czf /data/backup/station-$(date +%F).tar.gz -C /srv station\n';

/** The server as it looks on a good night. */
export async function station(k) {
  await web(k, PAGE, true); await k.sh("firewall-cmd -q --permanent --add-service=http", "firewall-cmd -q --reload");
  k.disk("vdb", 10); await k.sh("pvcreate /dev/vdb", "vgcreate ice /dev/vdb", "lvcreate -L 4G -n data ice", "mkfs.xfs /dev/ice/data", "mkdir -p /data", "echo '/dev/mapper/ice-data /data xfs defaults,nofail 0 0' >> /etc/fstab", "systemctl daemon-reload", "mount -a", "usermod -aG wheel yun");
  k.big("/data/archive/2025.tar", 1.2 * k.G); k.file("/data/archive/README", "Everything in here is wanted. Nothing in here is urgent.\n");
  k.v.put("/usr/local/bin/nightly-backup", NIGHTLY, { m: 0o755 }); k.file("/etc/cron.d/nightly", "# back up the station folder every night\n15 2 * * * root /usr/local/bin/nightly-backup\n");
  k.v.dirs("/home/ines/.ssh", { u: "ines", g: "ines", m: 0o700 }); k.v.own(k.v.get("/home/ines/.ssh"), { u: "ines", g: "ines", m: 0o700 });
  k.file("/home/ines/.ssh/authorized_keys", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIInesInes1ce0Core0Lab0Laptop0Key0314159 ines@lab\n", { u: "ines", g: "ines", m: 0o600 });
}

/* ---------- the board ---------- */
const root = sys => sys.s.fs.mounts[0], used = (sys, m) => sys.usedSpace(m.dev) / (sys.s.blk.fs[m.dev]?.size ?? 1), pct = x => `${Math.round(x * 100)}%`;
/** Can this person log in? "" or what they say about it. */
function trouble(sys, name) {
  const u = sys.user(name), e = sys.shadowOf(name)?.expire, home = u && sys.vfs.get(u.home), ssh = u && sys.vfs.get(`${u.home}/.ssh`), keys = ssh?.t === "d" ? ssh.c.get("authorized_keys") : null;
  if (!u) return "has no account"; if (!/\/(bash|sh|zsh)$/.test(u.shell) || sys.isLocked(name) || (e && e !== "-1" && +e <= sys.today)) return "cannot log in";
  if (!home || home.u !== u.uid || (keys && [home, ssh, keys].some(n => n.m & 0o022 || ![0, u.uid].includes(n.u)))) return "cannot log in with a key"; return "";
}
/** Each lamp: what it watches, a first question to ask, and a check that returns "" or what is wrong. */
export const LAMPS = [
  { id: "web", name: "Station page", ask: "Work outward. Does the service run? Does the page open on the server itself? And from outside?", check: sys => { const r = httpGet(sys, "http://10.40.0.12/", "outside"); return r.err ? "no answer" : r.status !== 200 ? `error ${r.status}` : r.body.includes("KERNEL POINT") ? "" : "wrong page"; } },
  { id: "disk", name: "System disk", ask: "`df` shows which disk. Then find what is so large. And if you cannot find it, who still holds it open?", check: sys => { const u = used(sys, root(sys)); return u > 0.85 ? `${pct(u)} full` : ""; } },
  { id: "data", name: "Archive disk", ask: "Is it there at all? If it is: how full, and is there room to grow?", check: sys => { const m = sys.s.fs.mounts.find(x => x.at === "/data"); if (!m) return "not there"; const u = used(sys, m); return u > 0.9 ? `${pct(u)} full` : sys.vfs.has("/data/archive/2025.tar") ? "" : "archive is missing"; } },
  { id: "cpu", name: "Processor", ask: "Who is busy? Sort the processes.", check: sys => { const c = sys.s.procs.reduce((a, p) => a + (p.stat.startsWith("T") ? 0 : p.cpu), 0); return c > 80 ? `${Math.min(100, Math.round(c))}%, usually 3%` : ""; } },
  { id: "mem", name: "Memory", ask: "How much is left, and who has the rest?", check: sys => { const m = sys.memory(); return m.avail / m.total < 0.15 ? `${pct(1 - m.avail / m.total)} used` : ""; } },
  { id: "names", name: "Names", ask: "Ask the name server directly, then ask the way programs do. Same answer?", check: sys => lookup(sys, "mirror.kernelpoint.aq") === "10.40.0.5" && lookup(sys, "relay") === "198.51.100.7" ? "" : lookup(sys, "mirror.kernelpoint.aq") === "10.40.0.5" ? "short names get no answer" : lookup(sys, "mirror.kernelpoint.aq") ? "wrong answer" : "no answer" },
  { id: "line", name: "Outside line", ask: "Ping from near to far: gateway, then the relay at 198.51.100.7. Where does it stop?", check: sys => httpGet(sys, "http://198.51.100.7/health").status === 200 ? "" : "no way out" },
  { id: "crew", name: "Crew logins", ask: "What does the system know about this account? Shell, lock, expiry, groups, and the .ssh folder.", check: sys => { for (const [n, name] of Object.entries(CREW)) { const t = trouble(sys, n); if (t) return `${name} ${t}`; } return maySudo(sys, "yun", "/usr/bin/systemctl", ["restart", "httpd"], "root").ok ? "" : "Yun cannot use sudo"; } },
  { id: "jobs", name: "Night jobs", ask: "Three things must be right: the cron service, the line in /etc/cron.d, and the script itself.", check: sys => { if (!isActive(sys, "crond")) return "nothing runs"; const L = sys.vfs.cat("/etc/cron.d/nightly", "").split("\n").map(l => { try { return cronLine(l, true); } catch { return null; } }).filter(e => e && !e.env), n = sys.vfs.get("/usr/local/bin/nightly-backup"); return L.some(e => sys.user(e.user) && /nightly-backup/.test(e.cmd)) && n && n.m & 0o111 && sys.vfs.text(n).startsWith("#!") ? n.m & 2 ? "anybody can change the script" : "" : "no backup last night"; } },
  { id: "clock", name: "Clock", ask: "Which service keeps the time?", check: sys => isActive(sys, "chronyd") ? "" : "drifting" }
];
/** Two lamps that watch the whole machine. */
const REST = { id: "rest", name: "The rest", ask: "Something that was fine at midnight is not fine now. Which of your commands did that?" }, BOOT = { id: "boot", name: "After reboot", ask: "It works now. Is it also saved? Enabled services, fstab, `--permanent`, network profile." };
export const ROWS = [...LAMPS, REST, BOOT];
/** Reboot a copy and look at its board. "" or the name of what would be broken. */
async function afterBoot(sys, now) {
  const b = new Bench(sys.clone()); await b.session.coldBoot(); if (b.sys.s.emergency) return "would not start";
  const x = LAMPS.find(l => !now.some(n => n.id === l.id && n.bad) && l.check(b.sys)); return x ? `then broken: ${x.name}` : "";
}
/** Read the whole board. Returns [{ id, name, ask, bad }], where bad is "" when all is well. rest: from guard(). */
export async function board(sys, rest) {
  if (sys.s.emergency) return [...LAMPS.map(l => ({ id: l.id, name: l.name, ask: l.ask, bad: l.id === "data" ? "" : "no signal" })), { ...REST, bad: "" }, { ...BOOT, ask: "It stopped while starting. The message names the line in /etc/fstab.", bad: "does not start" }];
  const L = LAMPS.map(l => ({ id: l.id, name: l.name, ask: l.ask, bad: l.check(sys) })); return [...L, { ...REST, bad: (await rest?.(sys)) ?? "" }, { ...BOOT, bad: await afterBoot(sys, L) }];
}
const JOB = new WeakMap(), job = f => JOB.get(f) ?? JOB.set(f, { setup: async k => { await station(k); await f.setup(k); }, steps: [{ fix: f.path }] }).get(f);
/** Watches for damage that no other lamp shows. start: the server at the beginning of the night. Gives "" or a sentence. */
export function guard(fault, start) {
  const had = stock(start); return async sys => { const now = stock(sys); return moved(had, now).length ? tell((await usual(job(fault))).harm(had, now, fault.free ?? [], 0), false, "Starting the night over brings") ?? "" : ""; };
}

/* ---------- what can go wrong ---------- */
const cut = (k, path, from, to) => { const n = k.v.get(path); if (!n.c.includes(from)) throw new Error(`${path}: ${from} not found`); n.c = n.c.replace(from, to); };
const CONF = "/etc/httpd/conf/httpd.conf", NIC = "/etc/NetworkManager/system-connections/ens192.nmconnection";
/** pods: where this was learned. clue: second hint. root: the cause, in one sentence. path: what a pro would type. */
const F = (id, title, pods, clue, root, path, setup) => ({ id, title, pods, clue, root, path, setup });
export const FAULTS = [
  F("typo", "One letter", ["engine"], "`httpd -t` names the file and the line.", "A typo in httpd.conf. httpd does not start with a config it cannot read.", ["systemctl status httpd", "sudo httpd -t", "sudo sed -i 's/^Lisen/Listen/' /etc/httpd/conf/httpd.conf", "sudo systemctl start httpd"], async k => { cut(k, CONF, "\nListen 80", "\nLisen 80"); await k.sh("systemctl restart httpd; true"); }),
  F("asleep", "Nobody switched it on", ["engine"], "Look at two words in `systemctl status`: inactive, and disabled.", "httpd was stopped and disabled. It would not have come back after a reboot either.", ["systemctl status httpd", "sudo systemctl enable --now httpd"], k => k.sh("systemctl disable --now httpd")),
  F("masked", "The mask", ["engine"], "The status says masked. That is stronger than disabled.", "Somebody masked httpd. A masked service cannot be started, not even by hand.", ["systemctl status httpd", "sudo systemctl unmask httpd", "sudo systemctl enable --now httpd"], k => k.sh("systemctl disable --now httpd", "systemctl mask httpd")),
  F("squatter", "Somebody sits on the port", ["engine", "mast"], "The journal says: address already in use. `sudo ss -tlnp` says by whom.", "A forgotten test server held port 80, so httpd could not have it.", ["sudo journalctl -u httpd -n 5", "sudo ss -tlnp", "sudo pkill python3", "sudo systemctl start httpd"], async k => { await k.sh("systemctl stop httpd"); k.proc({ cmd: "python3 -m http.server 80", comm: "python3", user: "root", listen: [{ proto: "tcp", addr: "0.0.0.0", port: 80 }], web: "Directory listing for /\n" }); await k.sh("systemctl start httpd; true"); }),
  F("wall", "The wall", ["mast"], "It opens on the server and not from outside. What stands in between?", "The firewall no longer let http through, neither now nor after a reload.", ["curl -I localhost", "sudo firewall-cmd --list-all", "sudo firewall-cmd --permanent --add-service=http", "sudo firewall-cmd --reload"], k => k.sh("firewall-cmd -q --permanent --remove-service=http", "firewall-cmd -q --reload")),
  F("closed", "The locked cupboard", ["lockers"], "403 means no permission. Look at the folder itself: `ls -ld /var/www/html`", "The folder /var/www/html had mode 700. The web server runs as the user apache and could not enter.", ["curl -I localhost", "ls -ld /var/www/html", "sudo chmod 755 /var/www/html"], k => k.sh("chmod 700 /var/www/html")),
  F("badge", "The wrong badge", ["guard"], "403, although the permissions are fine. `ls -Z` shows a second kind of permission.", "The page was moved from a home folder and kept its SELinux label. httpd may not read those.", ["curl -I localhost", "ls -Z /var/www/html", "sudo restorecon -Rv /var/www/html"], async k => { k.file("index.html", PAGE); await k.sh("mv -f /home/ced/index.html /var/www/html/index.html", "chown root:root /var/www/html/index.html"); }),
  F("indoor", "Talking to itself", ["mast"], "`sudo ss -tlnp` shows port 80. Look at the address in front of it.", "httpd listened only on 127.0.0.1. From outside there was nobody at the door.", ["curl -I localhost", "sudo ss -tlnp", "sudo sed -i 's/^Listen .*/Listen 80/' /etc/httpd/conf/httpd.conf", "sudo systemctl restart httpd"], async k => { cut(k, CONF, "\nListen 80", "\nListen 127.0.0.1:80"); await k.sh("systemctl restart httpd"); }),
  F("full", "No room", ["cargo"], "`sudo find / -xdev -type f -size +1G`", "A debug log had grown to more than 13 GB, because nobody rotates it.", ["df -h /", "sudo du -h --max-depth=1 /var/log | sort -h", "sudo rm /var/log/heater/debug.log"], k => { k.big("/var/log/heater/debug.log", 13.4 * k.G); k.file("/var/log/heater/heater.log", "warm\nwarm\nless warm\n"); }),
  F("ghost", "The file that is not there", ["cargo"], "`df` says full, `du` finds nothing. `sudo lsof +L1` lists files that are deleted and still open.", "Somebody deleted a huge log while heaterd still had it open. The space comes back when the program lets go.", ["df -h /", "sudo du -sh /var", "sudo lsof +L1", "sudo systemctl restart heaterd"], async k => { k.v.put("/usr/local/bin/heaterd", "#!/bin/bash\n# keeps the server room warm\nwhile true; do sleep 60; done\n", { m: 0o755 }); k.file("/etc/systemd/system/heaterd.service", "[Unit]\nDescription=Server room heater\n\n[Service]\nExecStart=/usr/local/bin/heaterd\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n"); await k.sh("systemctl daemon-reload", "systemctl enable --now heaterd"); const n = k.big("/var/log/heaterd.log", 12.8 * k.G); k.s.procs.find(p => p.comm === "heaterd").files = [n]; await k.sh("rm -f /var/log/heaterd.log"); }),
  F("unplugged", "The empty folder", ["cargo"], "`sudo mount -a` tells you what is wrong with the line.", "A typo in the /data line of /etc/fstab. nofail let the server start without the disk, and nobody noticed.", ["findmnt /data", "sudo mount -a", "sudo sed -i 's/ xsf / xfs /' /etc/fstab", "sudo mount -a"], async k => { await k.sh("umount /data"); cut(k, "/etc/fstab", "/data xfs", "/data xsf"); await k.sh("systemctl daemon-reload"); }),
  F("shelf", "The full shelf", ["cargo"], "Nothing in the archive may go. Look at `sudo vgs`: is there free space in the pool?", "The archive volume was full, while its volume group still had 6 GB to give.", ["df -h /data", "sudo vgs", "sudo lvextend -r -l +100%FREE /dev/ice/data"], k => { k.big("/data/archive/2026-spring.tar", 2.66 * k.G); }),
  F("hog", "The busy guest", ["engine"], "`ps aux --sort=-%cpu | head` puts the culprit on top.", "Pip was looking for the largest prime number. In a loop. On this server.", ["ps aux --sort=-%cpu | head -5", "sudo pkill primes"], k => { k.proc({ cmd: "primes --until forever", comm: "primes", user: "pip", cpu: 97.8, stat: "R", time: 7300 }); }),
  F("stubborn", "Deaf to requests", ["engine"], "It ignores a polite `kill`. There is a signal nobody can ignore.", "A render job ran wild and ignored SIGTERM. SIGKILL cannot be ignored.", ["ps aux --sort=-%cpu | head -5", "sudo pkill -9 auroracam"], k => { k.proc({ cmd: "auroracam --render 8k", comm: "auroracam", user: "ines", cpu: 96.1, stat: "R", time: 5100, ignore: ["TERM", "INT", "HUP"] }); }),
  F("leak", "The hungry camera", ["engine"], "`ps aux --sort=-%mem | head` puts the culprit on top.", "A camera program leaked memory for days, until almost nothing was left.", ["free -h", "ps aux --sort=-%mem | head -5", "sudo pkill soupcam"], k => { const t = k.sys.memory().total; k.proc({ cmd: "soupcam --watch pot3", comm: "soupcam", user: "mags", cpu: 1.2, rss: Math.round(t * 0.841 / 1024), stat: "S" }); }),
  F("dns", "Nobody by that name", ["mast"], "`cat /etc/resolv.conf` shows the name server in use. The right one is 10.40.0.2, and the network profile decides.", "The network profile pointed to a name server that does not exist.", ["dig +short mirror.kernelpoint.aq", "cat /etc/resolv.conf", "sudo nmcli con mod ens192 ipv4.dns 10.40.0.2", "sudo nmcli con up ens192"], k => k.sh("nmcli con mod ens192 ipv4.dns 10.40.0.22", "nmcli con up ens192")),
  F("liar", "A local lie", ["mast"], "`dig` and `getent hosts` disagree. Which file is asked before DNS?", "An old line in /etc/hosts pointed mirror to an address nobody uses any more.", ["dig +short mirror.kernelpoint.aq", "getent hosts mirror.kernelpoint.aq", "sudo sed -i '/10.40.0.50/d' /etc/hosts"], k => { k.v.get("/etc/hosts").c += "10.40.0.50  mirror.kernelpoint.aq mirror\n"; }),
  F("frozen", "Frozen solid", ["lockers", "mast"], "The profile is right, /etc/resolv.conf is wrong, and nobody can change it. `lsattr` shows why.", "/etc/resolv.conf was made immutable with chattr +i, with an old name server in it.", ["cat /etc/resolv.conf", "lsattr /etc/resolv.conf", "sudo chattr -i /etc/resolv.conf", "sudo nmcli con up ens192"], async k => { k.v.put("/etc/resolv.conf", "# do not touch - pip\nnameserver 10.40.0.9\n"); await k.sh("chattr +i /etc/resolv.conf"); }),
  F("route", "No way out", ["mast"], "`ip route` should have a line that starts with default.", "The network profile had lost its gateway, 10.40.0.1.", ["ping -c 1 198.51.100.7", "ip route", "sudo nmcli con mod ens192 ipv4.gateway 10.40.0.1", "sudo nmcli con up ens192"], k => k.sh("nmcli con mod ens192 ipv4.gateway ''", "nmcli con up ens192")),
  F("shell", "The polite refusal", ["bunk"], "`getent passwd boz`, last column.", "Boz's login shell was /sbin/nologin. It says no and hangs up.", ["getent passwd boz", "sudo usermod -s /bin/bash boz"], k => k.sh("usermod -s /sbin/nologin boz")),
  F("locked", "Locked out", ["bunk"], "`sudo passwd -S mags`", "Mags's account was locked.", ["sudo passwd -S mags", "sudo usermod -U mags"], k => k.sh("usermod -L mags")),
  F("expired", "Out of date", ["bunk"], "`sudo chage -l pip` shows when an account ends.", "Pip's account had an expiry date, and that date has passed.", ["sudo chage -l pip", "sudo chage -E -1 pip"], k => k.sh("chage -E 2026-06-01 pip")),
  F("keys", "Too open", ["lockers", "guard"], "`sudo tail /var/log/secure` says what sshd does not like. It wants 700 for the folder and 600 for the file.", "Everybody could write to Ines's .ssh folder. sshd does not trust keys that others could have changed.", ["sudo tail -3 /var/log/secure", "sudo ls -la /home/ines/.ssh", "sudo chmod 700 /home/ines/.ssh", "sudo chmod 600 /home/ines/.ssh/authorized_keys"], async k => { await k.sh("chmod 777 /home/ines/.ssh", "chmod 666 /home/ines/.ssh/authorized_keys"); k.syslog("/var/log/secure", [[9, "sshd[4711]", "Authentication refused: bad ownership or modes for directory /home/ines/.ssh"], [9, "sshd[4711]", "Connection closed by authenticating user ines 10.40.0.37 port 51022 [preauth]"]]); }),
  F("wheel", "The missing group", ["bunk"], "`id yun`. Which group may use sudo here?", "Yun was no longer in the group wheel. Probably somebody ran usermod -G without the -a.", ["id yun", "sudo usermod -aG wheel yun"], k => k.sh("gpasswd -d yun wheel")),
  F("lazy", "Not allowed to run", ["desk"], "Look at the mode of /usr/local/bin/nightly-backup.", "The backup script had lost its x bit. Cron tried, failed, and wrote a mail nobody reads.", ["cat /etc/cron.d/nightly", "ls -l /usr/local/bin/nightly-backup", "sudo chmod +x /usr/local/bin/nightly-backup"], k => k.sh("chmod 644 /usr/local/bin/nightly-backup")),
  F("silent", "The clock stopped", ["desk"], "`systemctl status crond`", "crond was stopped and disabled. Without it no cron job runs at all.", ["systemctl status crond", "sudo systemctl enable --now crond"], k => k.sh("systemctl disable --now crond")),
  F("column", "The missing column", ["desk"], "Compare /etc/cron.d/nightly with its neighbours, column by column.", "The line in /etc/cron.d had no user column. Cron took the command for a user name.", ["cat /etc/cron.d/nightly", "sudo sed -i 's#\\* /usr#* root /usr#' /etc/cron.d/nightly"], k => { cut(k, "/etc/cron.d/nightly", "* root /usr", "* /usr"); }),
  F("drift", "Out of time", ["engine"], "The service is called chronyd.", "chronyd was stopped and disabled. The clock drifts, and one day no certificate is valid any more.", ["systemctl status chronyd", "sudo systemctl enable --now chronyd"], k => k.sh("systemctl disable --now chronyd"))
];
export const faultById = Object.fromEntries(FAULTS.map(f => [f.id, f]));

/** A machine with this fault in it, ready for the night. */
export async function nightWith(fault) { const b = await Bench.fresh(), k = new Kit(b); await station(k); await fault.setup(k); return new System(b.sys.s); }
/** Pick a fault: from pods you have worked in if there are any, and not one of the last few. */
export function pickFault(podsSeen, recent = [], rnd = Math.random) {
  const fresh = L => { const a = L.filter(f => !recent.includes(f.id)); return a.length ? a : L; }, known = FAULTS.filter(f => f.pods.some(p => podsSeen.includes(p)));
  const L = fresh(known.length ? known : FAULTS.filter(f => ["asleep", "hog", "locked", "full", "typo"].includes(f.id))); return L[Math.floor(rnd() * L.length)];
}
