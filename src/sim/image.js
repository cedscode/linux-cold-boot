/** Builds the station server from scratch, the way an installer would, then boots it. */
import { System } from "./system.js";
import { BASE, install } from "./pkg.js";
import { boot, elapse, enable } from "./systemd.js";
import { addDisk, addLv, addPart, mkfs, syncDev } from "./storage.js";
import { freshZone } from "./net.js";
import { BOOLEANS } from "./selinux.js";
import { G, M, cryptOf } from "./util.js";
import { HOME, HOST, PASSWORD, PLAYER } from "../game/config.js";

const NOW = Date.UTC(2026, 5, 21, 2, 13, 0), INSTALLED = Date.UTC(2026, 1, 3, 9, 12, 44);
export const CREW = [
  ["mags", 1001, "Mags - kitchen"], ["boz", 1002, "Boz - mechanic"], ["ines", 1003, "Dr. Ines - glaciology"], ["pip", 1004, "Pip - intern"], ["yun", 1005, "Chief Yun - station lead"]
];
const PASSWD = `root:x:0:0:root:/root:/bin/bash
bin:x:1:1:bin:/bin:/sbin/nologin
daemon:x:2:2:daemon:/sbin:/sbin/nologin
adm:x:3:4:adm:/var/adm:/sbin/nologin
lp:x:4:7:lp:/var/spool/lpd:/sbin/nologin
sync:x:5:0:sync:/sbin:/bin/sync
shutdown:x:6:0:shutdown:/sbin:/sbin/shutdown
halt:x:7:0:halt:/sbin:/sbin/halt
mail:x:8:12:mail:/var/spool/mail:/sbin/nologin
operator:x:11:0:operator:/root:/sbin/nologin
games:x:12:100:games:/usr/games:/sbin/nologin
ftp:x:14:50:FTP User:/var/ftp:/sbin/nologin
nobody:x:65534:65534:Kernel Overflow User:/:/sbin/nologin
systemd-coredump:x:999:997:systemd Core Dumper:/:/sbin/nologin
dbus:x:81:81:System message bus:/:/sbin/nologin
polkitd:x:998:996:User for polkitd:/:/sbin/nologin
sshd:x:74:74:Privilege-separated SSH:/usr/share/empty.sshd:/sbin/nologin
chrony:x:997:995:chrony system user:/var/lib/chrony:/sbin/nologin
`;
const GROUP = "root:x:0:\nbin:x:1:\ndaemon:x:2:\nsys:x:3:\nadm:x:4:\ntty:x:5:\ndisk:x:6:\nlp:x:7:\nmem:x:8:\nkmem:x:9:\nwheel:x:10:\ncdrom:x:11:\nmail:x:12:\nman:x:15:\ngames:x:20:\nutmp:x:22:\nvideo:x:39:\nftp:x:50:\naudio:x:63:\nssh_keys:x:101:\nusers:x:100:\nnobody:x:65534:\nsystemd-coredump:x:997:\ndbus:x:81:\npolkitd:x:996:\nsshd:x:74:\nchrony:x:995:\nsystemd-journal:x:190:\n";

/** Create an account with its home, the way useradd does. */
export function addUser(sys, name, { uid, gid, gecos = "", groups = [], shell = "/bin/bash", home = `/home/${name}`, hash = cryptOf(name, name === PLAYER ? PASSWORD : "?" + name), makeHome = true } = {}) {
  uid ??= Math.max(999, ...sys.users().filter(u => u.uid < 60000).map(u => u.uid)) + 1;
  gid ??= uid;
  if (!sys.group(gid)) sys.addDb("/etc/group", `${name}:x:${gid}:`);
  sys.addDb("/etc/passwd", `${name}:x:${uid}:${gid}:${gecos}:${home}:${shell}`);
  sys.addDb("/etc/shadow", `${name}:${hash}:${sys.today}:0:99999:7:::`);
  for (const g of groups) joinGroup(sys, name, g);
  if (makeHome) {
    sys.vfs.dirs(home, { u: uid, g: gid, m: 0o700 }).se = "user_home_dir_t";
    for (const [k, n] of sys.vfs.get("/etc/skel")?.c ?? []) sys.vfs.put(`${home}/${k}`, n.c, { u: uid, g: gid, m: 0o644 });
    sys.vfs.put(`/var/spool/mail/${name}`, "", { u: uid, g: "mail", m: 0o660 });
  }
}
export function joinGroup(sys, name, g) { sys.editDb("/etc/group", g, f => { const m = f[3].split(",").filter(Boolean); if (!m.includes(name)) m.push(name); f[3] = m.join(","); return f; }); }

function blank(host) {
  const s = {
    seed: 7, now: INSTALLED, boot: 0, bootTime: INSTALLED, hostname: host, hw: { cpus: 2, mem: 3.8 * G, cpu: "Intel(R) Xeon(R) Silver 4210 CPU @ 2.20GHz", kernel: "5.14.0-570.12.1.el9_6.x86_64" },
    fs: { next: 128, mounts: [], orphans: [] }, blk: { disks: {}, fs: {}, pv: {}, vg: {}, swaps: [] }, procs: [], nextPid: 1, died: [], ended: {}, journal: [], audit: [], logging: false,
    sd: { rt: {}, seen: {} }, timers: {}, at: [], atSeq: 0, target: "multi-user.target", emergency: null, tuned: "virtual-guest",
    net: { ifaces: { lo: { mac: "00:00:00:00:00:00", up: true, addrs: ["127.0.0.1/8"], mtu: 65536 }, ens192: { mac: "00:50:56:8a:1c:07", up: true, addrs: [], mtu: 1500 }, ens224: { mac: "00:50:56:8a:44:e2", up: true, addrs: [], mtu: 1500, lease: "10.40.0.113/24" } }, routes: [], down: [] },
    fw: { zone: "public", runtime: { public: freshZone() }, permanent: { public: freshZone() } },
    se: { mode: "Enforcing", bools: {}, saved: Object.fromEntries(Object.entries(BOOLEANS).map(([k, v]) => [k, v[0]])), fcontext: [], ports: [], serial: 412 },
    sysctl: { "net.ipv4.ip_forward": "0", "net.ipv4.icmp_echo_ignore_all": "0", "net.ipv4.tcp_syncookies": "1", "vm.swappiness": "60", "vm.overcommit_memory": "0", "fs.file-max": "9223372036854775807", "fs.inotify.max_user_watches": "14866", "kernel.hostname": host, "kernel.panic": "0", "kernel.pid_max": "4194304", "net.core.somaxconn": "4096" },
    pkgs: {}, dnf: [{ id: 1, cmd: "", t: INSTALLED, act: "Install", items: [] }], fstypes: ["xfs", "ext4", "ext3", "vfat", "tmpfs"], logins: [], bad: [], remotes: {}, answers: []
  };
  const sys = new System(s);
  const b = s.blk; // sda-style layout: /boot plus an LVM volume group
  b.fs["/dev/mapper/polar-root"] = { type: "xfs", uuid: "8c1f6e0a-52b7-4d0e-9a57-0d4b6d3f1a11", label: "", size: 17 * G, base: 2.6 * G, root: { t: "d", ino: 128, m: 0o555, u: 0, g: 0, mt: INSTALLED, n: 1, se: "root_t", c: new Map() } };
  s.fs.mounts.push({ dev: "/dev/mapper/polar-root", at: "/", type: "xfs", opts: ["rw", "relatime", "seclabel", "attr2", "inode64", "logbufs=8", "logbsize=32k", "noquota"], on: null, root: b.fs["/dev/mapper/polar-root"].root });
  return sys;
}

async function build(host) {
  const sys = blank(host), v = sys.vfs, b = sys.s.blk;
  for (const d of ["usr/bin", "usr/sbin", "usr/lib/systemd/system", "usr/lib64", "usr/libexec", "usr/local/bin", "usr/local/sbin", "usr/share/doc", "usr/share/dict", "etc/systemd/system", "etc/skel", "home", "media", "mnt", "opt", "run", "srv", "sys", "proc", "dev", "var/log/audit", "var/log/journal", "var/spool/cron", "var/spool/mail", "var/lib/rpm", "var/lib/chrony", "var/cache/dnf", "var/tmp", "var/adm", "tmp", "root", "boot"]) v.dirs("/" + d);
  for (const [l, t] of [["/bin", "usr/bin"], ["/sbin", "usr/sbin"], ["/lib", "usr/lib"], ["/lib64", "usr/lib64"], ["/var/run", "../run"], ["/var/mail", "spool/mail"]]) v.symlink(t, l);
  v.put("/etc/passwd", PASSWD); v.put("/etc/group", GROUP);
  v.put("/etc/shadow", PASSWD.split("\n").filter(Boolean).map(l => `${l.split(":")[0]}:${l.startsWith("root:") ? "!locked" : "*"}:20122:0:99999:7:::`).join("\n") + "\n", { m: 0 });
  v.put("/etc/gshadow", GROUP.split("\n").filter(Boolean).map(l => l.split(":")[0] + ":::").join("\n") + "\n", { m: 0 });
  v.own(v.get("/tmp"), { m: 0o1777 }); v.own(v.get("/var/tmp"), { m: 0o1777 }); v.own(v.get("/root"), { m: 0o550 }); v.own(v.get("/var/spool/mail"), { g: "mail", m: 0o775 }); v.own(v.get("/var/spool/cron"), { m: 0o700 }); v.own(v.get("/var/log/audit"), { m: 0o700 }); v.own(v.get("/proc"), { m: 0o555 }); v.own(v.get("/sys"), { m: 0o555 });

  v.put("/etc/hostname", host + "\n");
  v.put("/etc/hosts", "127.0.0.1   localhost localhost.localdomain localhost4 localhost4.localdomain4\n::1         localhost localhost.localdomain localhost6 localhost6.localdomain6\n");
  v.put("/etc/resolv.conf", "search kernelpoint.aq\nnameserver 10.40.0.2\n");
  v.put("/etc/nsswitch.conf", "passwd:     sss files systemd\nshadow:     files\ngroup:      sss files systemd\nhosts:      files dns myhostname\nservices:   files sss\n");
  v.put("/etc/os-release", 'NAME="Polar Linux"\nVERSION="9.6 (Emperor)"\nID="polar"\nID_LIKE="rhel centos fedora"\nVERSION_ID="9.6"\nPLATFORM_ID="platform:el9"\nPRETTY_NAME="Polar Linux 9.6 (Emperor)"\nHOME_URL="http://mirror.kernelpoint.aq/"\n');
  v.put("/etc/redhat-release", "Polar Linux release 9.6 (Emperor)\n"); v.put("/etc/issue", "\\S\nKernel \\r on an \\m\n\n");
  v.put("/etc/motd", ""); v.put("/etc/shells", "/bin/sh\n/bin/bash\n/usr/bin/sh\n/usr/bin/bash\n"); v.put("/etc/locale.conf", 'LANG="en_US.UTF-8"\n');
  v.symlink("../usr/share/zoneinfo/UTC", "/etc/localtime"); v.put("/usr/share/zoneinfo/UTC", "TZif2\nUTC0\n");
  v.put("/etc/login.defs", "# Password aging and account defaults for new users.\nMAIL_DIR        /var/spool/mail\nUMASK           022\nHOME_MODE       0700\nPASS_MAX_DAYS   99999\nPASS_MIN_DAYS   0\nPASS_WARN_AGE   7\nUID_MIN         1000\nUID_MAX         60000\nGID_MIN         1000\nGID_MAX         60000\nCREATE_HOME     yes\nUSERGROUPS_ENAB yes\nENCRYPT_METHOD  SHA512\n");
  v.put("/etc/profile", '# System wide environment for login shells\nPATH=/usr/local/bin:/usr/bin:/usr/local/sbin:/usr/sbin\nHISTSIZE=1000\nexport PATH HISTSIZE\nfor i in /etc/profile.d/*.sh; do\n  if [ -r "$i" ]; then . "$i"; fi\ndone\n');
  v.dirs("/etc/profile.d"); v.put("/etc/bashrc", "# System wide functions and aliases\nPS1='[\\u@\\h \\W]\\$ '\numask 022\nalias ll='ls -l --color=auto'\nalias grep='grep --color=auto'\n");
  v.put("/etc/skel/.bash_profile", '# .bash_profile\n\nif [ -f ~/.bashrc ]; then\n    . ~/.bashrc\nfi\n'); v.put("/etc/skel/.bashrc", '# .bashrc\n\nif [ -f /etc/bashrc ]; then\n    . /etc/bashrc\nfi\n\n# User specific aliases and functions\n'); v.put("/etc/skel/.bash_logout", "# ~/.bash_logout\n");
  for (const k of [".bash_profile", ".bashrc"]) v.put("/root/" + k, v.cat("/etc/skel/" + k));
  v.dirs("/etc/selinux"); v.put("/etc/selinux/config", "# This file controls the state of SELinux on the system.\n# SELINUX= can take one of these three values:\n#     enforcing - SELinux security policy is enforced.\n#     permissive - SELinux prints warnings instead of enforcing.\n#     disabled - No SELinux policy is loaded.\nSELINUX=enforcing\nSELINUXTYPE=targeted\n");
  v.put("/etc/sysctl.conf", "# sysctl settings are defined through files in\n# /usr/lib/sysctl.d/, /run/sysctl.d/, and /etc/sysctl.d/.\n"); v.dirs("/etc/sysctl.d");
  for (const d of ["cron.d", "cron.hourly", "cron.daily", "cron.weekly", "cron.monthly", "logrotate.d", "sudoers.d", "ssh/sshd_config.d", "ssh/ssh_config.d", "yum.repos.d", "NetworkManager/system-connections", "security", "pki/rpm-gpg"]) v.dirs("/etc/" + d);
  v.own(v.get("/etc/sudoers.d"), { m: 0o750 });
  v.put("/etc/security/limits.conf", "# <domain> <type> <item> <value>\n#*        soft   nofile  1024\n#*        hard   nofile  524288\n");
  v.put("/etc/services", "ssh              22/tcp\nsmtp             25/tcp\ndomain           53/tcp\ndomain           53/udp\nhttp             80/tcp\nhttps            443/tcp\nntp              123/udp\nmysql            3306/tcp\n");
  const repo = (id, name, path, on = 1) => `[${id}]\nname=Polar Linux 9 - ${name}\nbaseurl=http://mirror.kernelpoint.aq/polar/9/${path}/\ngpgcheck=1\nenabled=${on}\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-polar\n`;
  // Something for du to find on a fresh server.
  for (const [p, mb] of [["/var/lib/rpm/rpmdb.sqlite", 24.3], ["/var/cache/dnf/baseos-4c1e0b7a9f.solv", 31.2], ["/var/cache/dnf/appstream-9d2f61c7ae.solv", 42.6], ["/var/lib/selinux/targeted/active/policy.kern", 3.7]]) v.put(p, { c: "(binary data)", sz: Math.round(mb * M) }, { m: 0o644 });
  v.put("/etc/yum.repos.d/polar.repo", repo("baseos", "BaseOS", "BaseOS") + "\n" + repo("appstream", "AppStream", "AppStream")); v.put("/etc/yum.repos.d/polar-extras.repo", repo("extras", "Extras", "extras"));
  v.put("/etc/pki/rpm-gpg/RPM-GPG-KEY-polar", "-----BEGIN PGP PUBLIC KEY BLOCK-----\n(Polar Linux signing key)\n-----END PGP PUBLIC KEY BLOCK-----\n");
  v.put("/etc/ssh/ssh_host_ed25519_key", "-----BEGIN OPENSSH PRIVATE KEY-----\n(simulated host key)\n-----END OPENSSH PRIVATE KEY-----\n", { m: 0o600 }); v.put("/etc/ssh/ssh_host_ed25519_key.pub", `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIsimulated${host.replace(/\W/g, "")} root@${host}\n`);
  for (const l of ["messages", "secure", "cron", "maillog", "boot.log", "dnf.log"]) v.put("/var/log/" + l, "", { m: l === "boot.log" ? 0o644 : 0o600 });
  v.put("/var/log/wtmp", "", { g: "utmp", m: 0o664 }); v.put("/var/log/btmp", "", { g: "utmp", m: 0o660 }); v.put("/var/log/lastlog", "", { g: "utmp", m: 0o664 }); v.put("/var/log/audit/audit.log", "", { m: 0o600 });
  v.symlink("/usr/lib/systemd/system/multi-user.target", "/etc/systemd/system/default.target");

  for (const p of BASE) install(sys, p, { reason: "installer" });
  for (const u of ["sshd", "crond", "chronyd", "firewalld", "rsyslog", "auditd", "NetworkManager", "tuned", "logrotate.timer", "systemd-tmpfiles-clean.timer"]) enable(sys, u);

  // Disks: vda carries /boot and an LVM volume group called "polar".
  addDisk(sys, "vda", 20 * G, { label: "dos", model: "Virtual disk" }); addPart(sys, "vda", { size: 1 * G }); addPart(sys, "vda", { type: "Linux LVM" });
  const bootFs = mkfs(sys, "/dev/vda1", "xfs"); bootFs.uuid = "41d6a0c5-0b1e-4f4a-8a53-7b6f0a2d9c10"; bootFs.base = 230 * M; bootFs.root.se = "boot_t";
  for (const [f, sz] of [[`vmlinuz-${sys.s.hw.kernel}`, 14.6 * M], [`initramfs-${sys.s.hw.kernel}.img`, 38 * M], [`config-${sys.s.hw.kernel}`, 220 * 1024]]) bootFs.root.c.set(f, v.make("f", { c: "\x1f\x8b(kernel image)", sz: Math.round(sz), m: f.startsWith("vm") ? 0o755 : 0o600, se: "boot_t" }));
  b.pv["/dev/vda2"] = { vg: "polar", size: b.disks.vda.parts[1].size }; b.vg.polar = { lvs: {} };
  addLv(sys, "polar", "root", 17 * G); addLv(sys, "polar", "swap", 2044 * M);
  mkfs(sys, "/dev/mapper/polar-swap", "swap").uuid = "f0b1c9d2-7e43-4a8f-b0de-2c5a9f7710ab"; syncDev(sys);
  v.put("/etc/fstab", `\n#\n# /etc/fstab\n# Created by anaconda on Tue Feb  3 09:12:44 2026\n#\n# After editing this file, run 'systemctl daemon-reload'.\n#\n/dev/mapper/polar-root  /        xfs     defaults        0 0\nUUID=${bootFs.uuid} /boot xfs defaults 0 0\n/dev/mapper/polar-swap  none     swap    defaults        0 0\n`);
  for (const [n, m] of [["null", 0o666], ["zero", 0o666], ["full", 0o666], ["random", 0o666], ["urandom", 0o666], ["tty", 0o666], ["console", 0o600]]) v.dirs("/dev").c.set(n, v.make("c", { m, se: `${n}_device_t` }));
  v.dirs("/dev/shm", { m: 0o1777 });
  for (const k of ["meminfo", "cpuinfo", "loadavg", "uptime", "version", "cmdline", "mounts", "swaps", "partitions"]) { v.put("/proc/" + k, "", { m: 0o444 }).dyn = k; }
  for (const k of Object.keys(sys.s.sysctl)) v.put("/proc/sys/" + k.replace(/\./g, "/"), "", { m: 0o644 }).dyn = "sys/" + k;

  const ip = host === "outpost" ? "10.40.0.20" : "10.40.0.12";
  v.put("/etc/NetworkManager/system-connections/ens192.nmconnection", `[connection]\nid=ens192\nuuid=6b5b1c5e-1f0a-3c1d-9a0e-1c078a565000\ntype=ethernet\ninterface-name=ens192\n\n[ipv4]\nmethod=manual\naddress1=${ip}/24\ngateway=10.40.0.1\ndns=10.40.0.2;\ndns-search=kernelpoint.aq;\n\n[ipv6]\nmethod=disabled\n`, { m: 0o600 });

  sys.addDb("/etc/group", "crew:x:2000:"); sys.addDb("/etc/group", "lab:x:2001:");
  addUser(sys, PLAYER, { uid: 1000, gecos: "Station admin", groups: ["wheel"] });
  v.put(`/etc/sudoers.d/${PLAYER}`, `${PLAYER} ALL=(ALL) NOPASSWD: ALL\n`, { m: 0o440 });
  return sys;
}

async function stationExtras(sys) {
  const v = sys.vfs;
  for (const [n, uid, gecos] of CREW) addUser(sys, n, { uid, gecos, groups: ["crew"] });
  joinGroup(sys, "ines", "lab"); joinGroup(sys, "pip", "lab");
  v.put(HOME + "/welcome.txt", "Welcome to Kernel Point Station, 78 degrees south.\n\nThe last plane left this morning. The next one lands in eight months.\nYou are the only admin until then. No pressure. (That was a barometer joke.)\n\nThe breaker code is in a hidden file in this folder.\n  -- the admin before you\n", { u: PLAYER });
  v.put(HOME + "/.breaker", "MAIN BREAKER CODE: 4-0-4\n(yes, someone thought that was funny)\n", { u: PLAYER, m: 0o600 });
  const S = "/srv/station/";
  v.put(S + "README.txt", "generator/   power and fuel\nradio/       messages and call logs\nkitchen/     Mags's kingdom, knock first\nlab/         ice cores, do not lick\ndocs/        manuals nobody reads\n");
  v.put(S + "generator/status.txt", "Generator 1: running, 71% load\nGenerator 2: standby\nFuel: 412 litres in the day tank\n");
  v.put(S + "generator/fuel.csv", "day,litres,temp\n165,431,-41\n166,428,-43\n167,425,-38\n168,421,-44\n169,419,-47\n170,415,-52\n171,412,-49\n");
  v.put(S + "docs/generator-manual.txt", "GENERATOR MANUAL, PAGE 1 OF 412\n\n1. Do not touch the red lever.\n2. If you touched the red lever, see page 2.\n");
  v.put(S + "docs/evacuation-plan.txt", "There is no evacuation plan. The plan was not to need one.\n");
  v.put(S + "docs/radio-codes.txt", "alpha    all fine\nbravo    send coffee\ncharlie  the penguins are inside again\ndelta    generator\n");
  v.put(S + "kitchen/menu.txt", "Mon  pasta\nTue  pasta\nWed  pasta (festive)\nThu  whatever Pip caught\nFri  pasta\n");
  v.put(S + "kitchen/inventory.csv", "item,crates\npasta,212\nrice,40\ncoffee,9\nchocolate,3\npeas,87\n");
  v.put(S + "lab/ice-cores.csv", "core,depth_m,age_years\nKP-01,12,240\nKP-02,88,2100\nKP-03,310,11800\nKP-04,702,41000\n", { g: "lab" });
  v.put(S + "radio/.do-not-open", "We told you not to. It was a mixtape.\n");
  // A past the logs can talk about.
  const day = 864e5, L = sys.s.logins, t0 = NOW;
  L.push({ user: "yun", tty: "pts/1", from: "10.40.0.33", t: t0 - day * 0.4, dur: 42 }, { user: "boz", tty: "pts/1", from: "10.40.0.35", t: t0 - day * 1.1, dur: 8 }, { user: "pip", tty: "pts/2", from: "10.40.0.36", t: t0 - day * 2.2, dur: 131 });
}
/** The admin's own session, so ps, w and who have something to show. */
export function openSession(sys, t = sys.now) {
  sys.s.logins.push({ user: PLAYER, tty: "pts/0", from: "10.40.0.31", t });
  const sshd = sys.s.procs.find(p => p.comm === "sshd");
  const a = sys.spawn({ cmd: `sshd: ${PLAYER} [priv]`, comm: "sshd", ppid: sshd?.pid ?? 1, rss: 11200 }), b = sys.spawn({ cmd: `sshd: ${PLAYER}@pts/0`, comm: "sshd", user: PLAYER, ppid: a.pid, stat: "S", rss: 7100 });
  return sys.spawn({ cmd: "-bash", comm: "bash", user: PLAYER, ppid: b.pid, tty: "pts/0", rss: 5400, shell: true, cwd: HOME }).pid;
}

const cache = {};
/** A freshly booted machine. Built once, then copied. `con` supplies the command table. */
export async function freshMachine(con, host = HOST) {
  if (!cache[host]) {
    const sys = await build(host);
    if (host === HOST) await stationExtras(sys); else { addUser(sys, "yun", { uid: 1005, gecos: "Chief Yun" }); sys.vfs.put("/backup/README", "Backups from kernel-point land here.\n"); sys.vfs.own(sys.vfs.get("/backup"), { u: PLAYER, m: 0o755 }); sys.vfs.put("/etc/motd", "OUTPOST. Population: one server and some snow.\n"); }
    const now = NOW - 37 * 6e4; for (const { node } of sys.vfs.tree(sys.vfs.rootMount().root, "/")) node.mt = INSTALLED + (node.ino % 97) * 6e4 * 60;
    sys.s.now = now; await boot(sys, con); await elapse(sys, con, NOW - sys.now); sys.s.now = NOW;
    for (const p of [HOME, "/srv/station", "/srv/station/generator", "/srv/station/kitchen"]) if (sys.vfs.has(p)) sys.vfs.get(p).mt = NOW - 5 * 36e5;
    openSession(sys, NOW - 5 * 6e4); cache[host] = sys.s;
  }
  return new System(structuredClone(cache[host]));
}
