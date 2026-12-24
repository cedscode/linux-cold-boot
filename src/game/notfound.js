/** A friendly line under "command not found". */
import { MAN, pkgOf } from "../sim/manual.js";
import { PKGS } from "../sim/pkg.js";
import { commandNames } from "../sim/complete.js";
import { distance } from "../sim/util.js";

/** Habits from other systems, and real commands this training machine does not have. */
const HABIT = {
  apt: "This is a RHEL-family server. The package manager here is dnf.", "apt-get": "This is a RHEL-family server. The package manager here is dnf.", dpkg: "dpkg belongs to Debian. Here it is rpm.", ufw: "ufw belongs to Ubuntu. Here it is firewall-cmd.", yum: null,
  ifconfig: "Retired long ago. The modern one is: ip a", netstat: "Retired long ago. The modern one is: ss", route: "Retired long ago. The modern one is: ip route", service: "The modern one is: systemctl", chkconfig: "The modern one is: systemctl enable",
  chsh: "Not on a minimal server. This does the same: sudo usermod -s /path/to/shell USER", dir: "Try ls.", cls: "Try clear, or Ctrl+L.", ipconfig: "Try ip a.", del: "Try rm.", copy: "Try cp.", move: "Try mv.", md: "Try mkdir.", help: "Try man <command>, or type hint.", python: "On RHEL it is python3, and here only the server's own tools use it. For you there is bash.", docker: "No containers down here. The whole station is one container.", podman: "No containers down here. The whole station is one container.", git: "No git down here. The snow keeps its own history.", emacs: "The nearest emacs is 3,000 km away. vim and nano are installed.", gdisk: "Not installed. fdisk makes GPT tables too, with the letter g.", neofetch: "Try hostnamectl, or cat /etc/os-release.", htop: "Not installed. top does the job, and it is on every server you will ever meet.", exa: "Try ls.", bat: "Try cat, or less.", code: "The nearest VS Code is on the other side of the ice. vim and nano are installed.", windows: "Not even once.", make: "Nothing to compile tonight.", telnet: "Try nc -zv host port, or curl.", "sudo-i": "Mind the space: sudo -i"
};
/** Real tools this training machine does not have: what they do, and what does the job here. Several names may share a line. */
const REAL = {
  "alternatives update-alternatives": "It picks the default when two versions of a program are installed. Nothing here needs it.",
  anacron: "It catches up on daily jobs after a machine was off. Here, a timer with Persistent=true does that.",
  arp: "Retired long ago. The modern one is: ip neigh",
  "audit2allow audit2why": "It turns SELinux denials into a policy. Not here: read ausearch -m avc, then look at the label or a boolean.",
  "auditctl augenrules": "It writes audit rules. This training server only has the reading side: ausearch.",
  aureport: "It sums up the audit log. This training server has ausearch, which shows the single entries.",
  authselect: "It chooses how logins are checked. Nothing here needs it.",
  batch: "It belongs to at, and waits until the machine is quiet. This training server has at, atq and atrm.",
  bc: "It calculates. For whole numbers, bash can do that too: echo $((6 * 7))",
  "capsh getcap setcap": "It hands out root's powers in small pieces. Real and useful, but not on this training server.",
  chfn: "This does the same: sudo usermod -c 'Full Name' USER", finger: "It told you about people, long ago. Try id, or getent passwd USER.",
  "md5sum sha1sum sha224sum sha384sum sha512sum cksum sum b2sum": "Here it is sha256sum. Same idea: one number for one content.",
  "cryptsetup veritysetup": "It encrypts whole disks. Not on this training server.",
  "dmidecode lshw lspci lsusb hwinfo": "It lists the hardware. This machine is virtual: lscpu, lsblk and free show what it has.",
  "dracut lsinitrd mkinitrd": "It builds the small system that starts before the real one. Not on this training server.",
  "tune2fs dumpe2fs e2label resize4fs xfs_admin xfs_db": "It looks inside a filesystem and changes its settings. Here, lsblk -f and blkid show type, label and UUID.",
  "ethtool mii-tool": "It asks the network card about speed and cable. Here, ip link shows whether the link is up.",
  factor: "It splits a number into its primes. The station runs fine without it.", getconf: "It prints limits of the system, such as the size of a memory page. Nothing here needs it.",
  "fail2ban-client fail2ban": "It locks out addresses that guess passwords. Here you do that by hand, with firewall-cmd.",
  faillock: "It counts failed logins and unlocks accounts again. Here nobody gets locked out that way: lastb shows the failures.",
  fixfiles: "It puts the labels of the whole system right. For one folder, that is restorecon -Rv FOLDER.",
  "flatpak snap": "That is for desktops. A server gets its software from dnf.",
  "fstrim hdparm smartctl": "It talks to a real disk. The disks of this machine are virtual.",
  "gcc cc g++ cmake": "Nothing to compile tonight.",
  "gpg gpg2": "It signs and encrypts files. For packages, rpm checks the signature by itself: rpm -K FILE",
  "grub2-mkconfig grub2-editenv grub2-set-default grub2-install grub2-reboot grubby grub-mkconfig update-grub": "It changes how the machine starts. The boot menu is not part of this training server.",
  kexec: "It starts a new kernel without a full reboot. Here, reboot goes the long way round.",
  info: "The long manuals. The short ones are here: man COMMAND",
  "iostat mpstat pidstat sar": "It belongs to sysstat. Here, vmstat 1 has the short version: wa is the time spent waiting for disks.",
  "iotop atop glances nmon dstat btop": "Not on this training server. top and vmstat 1 do the job, and they are everywhere.",
  "iptables iptables-save iptables-restore ip6tables nft ebtables": "That is the layer under firewalld. Here the firewall is set with firewall-cmd.",
  "jq yq": "It takes JSON or YAML apart. Not on this training server: grep and less have to do.",
  localectl: "It sets language and keyboard. Not on this training server: cat /etc/locale.conf shows the language.",
  "locate mlocate plocate updatedb": "It searches a list made last night. find looks right now: find / -name NAME",
  loginctl: "It lists who is logged in. Here: who, or w.",
  losetup: "It makes a disk out of a file. Not on this training server.",
  lsb_release: "Here: cat /etc/os-release",
  "lvchange vgchange": "It switches volumes on and off. Here they are always on.",
  "vgrename vgsplit vgmerge vgcfgbackup vgcfgrestore vgexport vgimport": "It works on a whole volume group. This training server has vgcreate, vgextend, vgreduce and vgremove.",
  lvm: "It is the parent of them all. Type the tools directly: pvs, vgs, lvs, lvcreate.",
  matchpathcon: "It says which label a path should have. restorecon -nv PATH says the same, and changes nothing.",
  mdadm: "It ties disks together as RAID. The disks of this training server stand alone.",
  "write talk mesg": "It sends a line to one person's terminal. wall is here, and tells everybody.",
  modinfo: "It describes a kernel module. Here, lsmod lists what is loaded.",
  mtr: "It is ping and traceroute in one. Here: ping, and traceroute from the package traceroute.",
  ncdu: "A du you can walk around in. Here: du -h --max-depth=1 | sort -h",
  newgrp: "It changes your main group for one shell. Here: log out and in again, and the new group is there.",
  "nmap masscan": "It knocks on every door of a machine. For one door: nc -zv HOST PORT, from the package nmap-ncat.",
  nmtui: "It is nmcli with menus. This training server has nmcli itself.",
  "node npm perl php ruby java go pip pip3 cargo": "Not on this server. bash, sed and awk are here, as on every other one.",
  patch: "It puts into a file what diff wrote. Not on this training server: edit the file by hand.",
  "exportfs showmount nfsstat rpcinfo smbclient": "It shares folders over the network. Not part of this training server: scp and rsync carry files.",
  pvmove: "It moves data to another disk while everything runs. Not on this training server.",
  pvresize: "It takes in a disk that has grown. Not on this training server.",
  "quota repquota xfs_quota edquota setquota quotaon": "It limits how much each person may store. Not here: du -sh /home/* shows who uses how much.",
  "reset tset": "It repairs a garbled screen. Here: clear, or Ctrl+L.",
  "resolvectl systemd-resolve": "It belongs to systemd-resolved, which does not run here. The name servers stand in /etc/resolv.conf.",
  "rpm2cpio cpio": "It unpacks a package without installing it. Here, rpm -qpl FILE lists what is inside.",
  screen: "It keeps your work alive when the line drops. Its follower is called tmux. This training server has neither.",
  tmux: "It keeps your work alive when the line drops. Learn it one day. This training server does not have it.",
  "script asciinema": "It records what happens in a terminal. Not on this training server.",
  sealert: "It explains SELinux denials in whole sentences. Here, ausearch -m avc has the raw line.",
  "seinfo sesearch semodule sepolicy": "It reads the SELinux policy itself. Here, semanage and getsebool are enough.",
  sftp: "It copies files over ssh, with a prompt of its own. Here: scp or rsync.", ftp: "Retired: it sends passwords in the clear. Here: scp or rsync.",
  "sgdisk gparted": "One more tool for partitions. Here: fdisk, parted or sfdisk.",
  "ssh-add ssh-agent": "It remembers your passphrase for a while. On this training server you type it each time.",
  "ssh-keyscan": "It fetches a server's key before the first visit. Here, ssh asks you on the first visit.",
  "strace ltrace gdb": "It watches a program from the inside. Not here: journalctl -u NAME tells you most of it.",
  "stratis vdo zfs zpool btrfs": "Another way to run storage. This training server has LVM.",
  "stty tput setterm": "It adjusts the terminal itself. Nothing here needs it.",
  "subscription-manager insights-client": "It signs a machine up with Red Hat. This server gets its packages from the station's own mirror.",
  suspend: "It puts the shell itself to sleep. For a running program, that is Ctrl+Z.",
  "systemd-cgls": "It shows services with their processes. For one of them: systemctl status NAME", "systemd-cgtop": "It shows what each service uses. Here: top, or systemctl status NAME.",
  "systemd-delta": "It lists changed unit files. For one of them: systemctl cat NAME", "systemd-run": "It runs one command as a service. Here: at, or a unit of your own.",
  "systemd-tmpfiles": "It cleans /tmp by rules. Here you clean up yourself, with find.", "systemd-cat": "It writes to the journal. Here: COMMAND | logger -t NAME",
  "busctl coredumpctl machinectl networkctl portablectl": "A real part of systemd, but not on this training server.",
  "tcpdump tshark wireshark": "It shows every packet on the wire. Not here: ss shows who talks to whom.",
  "zip unzip 7z rar unrar": "Not on this training server. Linux packs with tar: tar -czf FILE.tar.gz FOLDER",
  "update-crypto-policies": "It decides which ciphers the whole machine accepts. Not on this training server.",
  "ntpdate ntpq ntpstat": "Retired. The time comes from chronyd now: chronyc tracking", hwclock: "It sets the clock on the board. Here: timedatectl",
  "init telinit": "The old way. Here: systemctl isolate, reboot and poweroff.", runlevel: "The old way. Here: systemctl get-default",
  "deluser delgroup addgroup": "That is Debian. Here: userdel, groupdel and groupadd.",
  "aptitude apt-cache pacman zypper brew apk emerge": "This is a RHEL-family server. The package manager here is dnf.",
  "ionice taskset chrt cgexec": "It decides which programs come first. Here: nice and renice.",
  "chroot unshare nsenter lsns": "It gives a program a world of its own. Not on this training server.",
  "whois lynx links w3m": "The internet ends at the station wall. Here: dig NAME and curl URL.",
  "xfsdump xfsrestore dump restore borg restic rsnapshot": "Backups here are made with tar and rsync.",
  "kubectl helm k9s minikube oc": "No cluster down here. One server, and you.",
  "terraform tofu ansible ansible-playbook puppet chef": "It does all this from a description. Tonight you learn what it does for you.",
  "aws az gcloud doctl": "The cloud is 3,000 km north, and the satellite is slow.",
  "quit logout bye": "Try exit.", ":q :q! :wq :x": "You are out of vim already.",
};
for (const [names, line] of Object.entries(REAL)) for (const n of names.split(" ")) HABIT[n] ??= line;
/** Tie-break between names that are equally close: the ones people type all day come first. */
const DAILY = "ls cd cat cp mv rm mkdir pwd less grep find head tail sudo vim nano man echo touch chmod chown ps top kill df du free ss ip ping ssh systemctl journalctl dnf rpm tar mount id su useradd usermod passwd history clear exit sort uniq cut wc sed awk crontab curl".split(" ");
export function suggest(name, sh) {
  const low = name.toLowerCase(); if (HABIT[low]) return HABIT[low];
  const here = name.includes("/") ? null : sh.sys.vfs.get(name, sh.fo);
  if (here) return here.t === "d" ? `${name} is a folder. cd ${name} takes you in.` : here.m & 0o111 || /\.sh$/.test(name) || sh.sys.vfs.text(here).startsWith("#!") ? `${name} is right here, but the shell only looks in the folders of $PATH. Say ./${name}, and it looks here.` : `${name} is a file, not a command. cat ${name} shows what is in it.`;
  const pkg = pkgOf(name); if (pkg && PKGS[pkg] && !sh.sys.s.pkgs[pkg]) return `Not installed. It comes with the package ${pkg}.`;
  if (name !== low && (MAN[low] || sh.which(low))) return `Linux cares about case. Did you mean ${low}?`; if (/^-|^\$$/.test(name)) return name === "$" ? "The $ is the prompt. Type only what comes after it." : null;
  const glued = /^([a-z]+)(-[a-zA-Z]{1,4}|\.\.|~)$/.exec(name); if (glued && (MAN[glued[1]] || sh.which(glued[1]))) return `Mind the space: ${glued[1]} ${glued[2]}`;
  const best = commandNames(sh).map(n => [distance(name, n), n]).filter(([d, n]) => d <= (name.length < 4 ? 1 : 2) && n.length > 1).sort((a, b) => a[0] - b[0] || DAILY.includes(b[1]) - DAILY.includes(a[1]) || Math.abs(a[1].length - name.length) - Math.abs(b[1].length - name.length))[0]; return !best ? null : best[1] === name ? `${name} is only a file, and the file is gone. Commands are files too.` : `Did you mean ${best[1]}?`;
}
