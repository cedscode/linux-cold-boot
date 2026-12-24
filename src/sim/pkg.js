/** RPM packages: what each one installs, which repo carries it, and how install, remove and verify work. */
import { MAN, ORDER } from "./manual.js";
import { basename, bytes, dirname } from "./vfs.js";
import { K, M, hash } from "./util.js";
import { disable, stop, daemonReload } from "./systemd.js";

const unit = (desc, exec, o = {}) => `[Unit]\nDescription=${desc}\nAfter=${o.after ?? "network.target"}\n${o.docs ? `Documentation=${o.docs}\n` : ""}\n[Service]\nType=${o.type ?? "notify"}\nExecStart=${exec}\n${o.reload ? "ExecReload=/bin/kill -HUP $MAINPID\n" : ""}${o.extra ?? ""}${o.restart ? `Restart=${o.restart}\n` : ""}${o.install === false ? "" : `\n[Install]\nWantedBy=${o.wants ?? "multi-user.target"}\n`}`;
const HTTPD_CONF = `# This is the main Apache HTTP server configuration file.
ServerRoot "/etc/httpd"

# Listen: the port Apache answers on.
Listen 80

Include conf.modules.d/*.conf

User apache
Group apache

ServerAdmin root@localhost
ServerName kernel-point.kernelpoint.aq:80

# Deny access to the whole filesystem, then open what you need.
<Directory />
    AllowOverride none
    Require all denied
</Directory>

DocumentRoot "/var/www/html"

<Directory "/var/www">
    AllowOverride None
    Require all granted
</Directory>

<IfModule dir_module>
    DirectoryIndex index.html
</IfModule>

ErrorLog "logs/error_log"
LogLevel warn
CustomLog "logs/access_log" combined

IncludeOptional conf.d/*.conf
`;
const SSHD_CONF = `# This is the sshd server system-wide configuration file.
# The commented-out lines show the default values.

Include /etc/ssh/sshd_config.d/*.conf

#Port 22
#AddressFamily any
#ListenAddress 0.0.0.0

HostKey /etc/ssh/ssh_host_ed25519_key

#LoginGraceTime 2m
PermitRootLogin yes
#StrictModes yes
#MaxAuthTries 6

#PubkeyAuthentication yes
AuthorizedKeysFile .ssh/authorized_keys

PasswordAuthentication yes
#PermitEmptyPasswords no

UsePAM yes
X11Forwarding yes
Subsystem sftp /usr/libexec/openssh/sftp-server
`;
const SUDOERS = `## Sudoers allows particular users to run various commands as
## the root user, without needing the root password.
##
## This file must be edited with the 'visudo' command.

Defaults   !visiblepw
Defaults    env_reset
Defaults    secure_path = /usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin

## Allow root to run any commands anywhere
root    ALL=(ALL)       ALL

## Allows people in group wheel to run all commands
%wheel  ALL=(ALL)       ALL

## Read drop-in files from /etc/sudoers.d
#includedir /etc/sudoers.d
`;
const f = (c, o = {}) => ({ c, ...o }), conf = (c, o = {}) => ({ c, conf: true, ...o });

/** name: [version, release, repo, summary, installed size, extras] */
const DEF = {
  setup: ["2.13.7", "10.el9", "baseos", "A set of system configuration and setup files", 0.7],
  bash: ["5.1.8", "9.el9", "baseos", "The GNU Bourne Again shell", 7.4], coreutils: ["8.32", "39.el9", "baseos", "A set of basic GNU tools commonly used in shell scripts", 5.6],
  "util-linux": ["2.37.4", "21.el9", "baseos", "Collection of basic system utilities", 13, { files: { "/usr/sbin/nologin": { x: "nologin", sz: 16 * K } } }], "procps-ng": ["3.3.17", "14.el9", "baseos", "System and process monitoring utilities", 1],
  psmisc: ["23.4", "3.el9", "baseos", "Utilities for managing processes on your system", 0.5], findutils: ["4.8.0", "7.el9", "baseos", "The GNU versions of find utilities (find and xargs)", 1.7],
  grep: ["3.6", "5.el9", "baseos", "Pattern matching utilities", 0.8], sed: ["4.8", "9.el9", "baseos", "A GNU stream text editor", 0.8], gawk: ["5.1.0", "6.el9", "baseos", "The GNU version of the AWK text processing utility", 1.6],
  tar: ["1.34", "7.el9", "baseos", "GNU file archiving program", 3], gzip: ["1.12", "1.el9", "baseos", "GNU data compression program", 0.4], bzip2: ["1.0.8", "10.el9_5", "baseos", "A file compression utility", 0.1], xz: ["5.2.5", "8.el9_0", "baseos", "LZMA compression utilities", 1.1], "vim-common": ["8.2.2637", "22.el9_6", "appstream", "The common files needed by any version of the VIM editor", 31], file: ["5.39", "16.el9", "baseos", "Utility for determining file types", 0.1], which: ["2.21", "29.el9", "baseos", "Displays where a particular program in your path is located", 0.1],
  less: ["590", "5.el9", "baseos", "A text file browser similar to more, but better", 0.4], "man-db": ["2.9.3", "7.el9", "baseos", "Tools for searching and reading man pages", 3], "shadow-utils": ["4.9", "12.el9", "baseos", "Utilities for managing accounts and shadow password files", 4],
  passwd: ["0.80", "12.el9", "baseos", "An utility for setting or changing passwords using PAM", 0.4],
  sudo: ["1.9.5p2", "10.el9", "baseos", "Allows restricted root access for specified users", 4, { files: { "/etc/sudoers": conf(SUDOERS, { m: 0o440 }) } }],
  systemd: ["252", "51.el9", "baseos", "System and Service Manager", 16, { files: {
    "/etc/systemd/journald.conf": conf("[Journal]\n#Storage=auto\n#SystemMaxUse=\n#MaxRetentionSec=\n"),
    "/usr/lib/systemd/systemd-journald": { x: "systemd-journald", sz: 180 * K }, "/usr/lib/systemd/systemd-udevd": { x: "systemd-udevd", sz: 90 * K }, "/usr/lib/systemd/systemd-logind": { x: "systemd-logind", sz: 280 * K }, "/usr/bin/dbus-broker-launch": { x: "dbus-broker-launch", sz: 130 * K }, "/usr/sbin/agetty": { x: "agetty", sz: 60 * K }, "/usr/lib/systemd/systemd-sysctl": { x: "systemd-sysctl", sz: 28 * K }
  }, units: {
    "systemd-journald.service": unit("Journal Service", "/usr/lib/systemd/systemd-journald", { install: false }), "systemd-udevd.service": unit("Rule-based Manager for Device Events and Files", "/usr/lib/systemd/systemd-udevd", { install: false }),
    "systemd-logind.service": unit("User Login Management", "/usr/lib/systemd/systemd-logind", { install: false }), "dbus-broker.service": unit("D-Bus System Message Bus", "/usr/bin/dbus-broker-launch --scope system --audit", { install: false }),
    "systemd-sysctl.service": "[Unit]\nDescription=Apply Kernel Variables\nDocumentation=man:systemd-sysctl.service(8) man:sysctl.d(5)\n\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/lib/systemd/systemd-sysctl\n",
    "getty@.service": unit("Getty on %i", "/usr/sbin/agetty -o '-p -- \\\\u' --noclear - $TERM", { type: "idle", install: false }),
    "multi-user.target": "[Unit]\nDescription=Multi-User System\nRequires=basic.target\nAfter=basic.target\nAllowIsolate=yes\n", "graphical.target": "[Unit]\nDescription=Graphical Interface\nRequires=multi-user.target\nAllowIsolate=yes\n",
    "rescue.target": "[Unit]\nDescription=Rescue Mode\nAllowIsolate=yes\n", "emergency.target": "[Unit]\nDescription=Emergency Mode\nAllowIsolate=yes\n", "basic.target": "[Unit]\nDescription=Basic System\n", "sysinit.target": "[Unit]\nDescription=System Initialization\n", "timers.target": "[Unit]\nDescription=Timer Units\n", "sockets.target": "[Unit]\nDescription=Socket Units\n", "local-fs.target": "[Unit]\nDescription=Local File Systems\n", "network.target": "[Unit]\nDescription=Network\n", "network-online.target": "[Unit]\nDescription=Network is Online\n", "reboot.target": "[Unit]\nDescription=System Reboot\n", "poweroff.target": "[Unit]\nDescription=System Power Off\n",
    "systemd-tmpfiles-clean.service": "[Unit]\nDescription=Cleanup of Temporary Directories\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n", "systemd-tmpfiles-clean.timer": "[Unit]\nDescription=Daily Cleanup of Temporary Directories\n\n[Timer]\nOnBootSec=15min\nOnUnitActiveSec=1d\n\n[Install]\nWantedBy=timers.target\n"
  } }],
  dnf: ["4.14.0", "25.el9", "baseos", "Package manager", 2.4, { files: { "/etc/dnf/dnf.conf": conf("[main]\ngpgcheck=1\ninstallonly_limit=3\nclean_requirements_on_remove=True\nbest=True\nskip_if_unavailable=False\n") } }], rpm: ["4.16.1.3", "37.el9", "baseos", "The RPM package management system", 2.7],
  lvm2: ["2.03.28", "6.el9", "baseos", "Userland logical volume management tools", 4.2], xfsprogs: ["6.4.0", "5.el9", "baseos", "Utilities for managing the XFS filesystem", 3.6], e2fsprogs: ["1.46.5", "7.el9", "baseos", "Utilities for managing ext2, ext3, and ext4 file systems", 3.7], parted: ["3.5", "3.el9", "baseos", "The GNU disk partition manipulation program", 2.1],
  iproute: ["6.11.0", "1.el9", "baseos", "Advanced IP routing and network device configuration tools", 2.2], iputils: ["20210202", "11.el9", "baseos", "Network monitoring tools including ping", 0.5], "bind-utils": ["9.16.23", "29.el9_6", "appstream", "Utilities for querying DNS name servers", 0.6], hostname: ["3.23", "6.el9", "baseos", "Utility to set/show the host name or domain name", 0.1],
  curl: ["7.76.1", "31.el9", "baseos", "A utility for getting files from remote servers", 0.7, { upd: "35.el9_6" }],
  NetworkManager: ["1.52.0", "3.el9_6", "baseos", "Network connection manager and user applications", 6, { files: { "/usr/sbin/NetworkManager": { x: "NetworkManager", sz: 3.6 * M }, "/etc/NetworkManager/NetworkManager.conf": conf("[main]\n#plugins=keyfile,ifcfg-rh\n") }, units: { "NetworkManager.service": unit("Network Manager", "/usr/sbin/NetworkManager --no-daemon", { reload: true, extra: "Restart=on-failure\n" }) } }],
  firewalld: ["1.3.4", "9.el9_5", "baseos", "A firewall daemon with D-Bus interface", 2, { files: { "/usr/sbin/firewalld": { x: "firewalld", sz: 7 * K }, "/etc/firewalld/firewalld.conf": conf("# firewalld config file\nDefaultZone=public\nCleanupOnExit=yes\nLockdown=no\nLogDenied=off\n") }, units: { "firewalld.service": unit("firewalld - dynamic firewall daemon", "/usr/sbin/firewalld --nofork --nopid", { type: "dbus", reload: true, docs: "man:firewalld(1)" }) } }],
  openssh: ["8.7p1", "45.el9", "baseos", "An open source implementation of SSH protocol version 2", 1.9, { upd: "46.el9_6" }], "openssh-clients": ["8.7p1", "45.el9", "baseos", "An open source SSH client applications", 2.5, { files: { "/etc/ssh/ssh_config": conf("# This is the ssh client system-wide configuration file.\nInclude /etc/ssh/ssh_config.d/*.conf\n") } }],
  "openssh-server": ["8.7p1", "45.el9", "baseos", "An open source SSH server daemon", 1, { files: { "/etc/ssh/sshd_config": conf(SSHD_CONF, { m: 0o600 }) }, units: { "sshd.service": unit("OpenSSH server daemon", "/usr/sbin/sshd -D", { reload: true, docs: "man:sshd(8)\nDocumentation=man:sshd_config(5)", extra: "KillMode=process\nRestart=on-failure\nRestartSec=42s\n" }) } }],
  chrony: ["4.6.1", "1.el9", "baseos", "An NTP client/server", 0.7, { files: { "/usr/sbin/chronyd": { x: "chronyd", sz: 390 * K }, "/etc/chrony.conf": conf("# Use the station time server.\nserver ns1.kernelpoint.aq iburst\n\ndriftfile /var/lib/chrony/drift\nmakestep 1.0 3\nrtcsync\nlogdir /var/log/chrony\n") }, units: { "chronyd.service": unit("NTP client/server", "/usr/sbin/chronyd -F 2", { type: "forking" }) } }],
  cronie: ["1.5.7", "14.el9", "baseos", "Cron daemon for executing programs at set times", 0.3, { files: { "/usr/sbin/crond": { x: "crond", sz: 76 * K }, "/etc/crontab": conf("SHELL=/bin/bash\nPATH=/sbin:/bin:/usr/sbin:/usr/bin\nMAILTO=root\n\n# .---------------- minute (0 - 59)\n# |  .------------- hour (0 - 23)\n# |  |  .---------- day of month (1 - 31)\n# |  |  |  .------- month (1 - 12) OR jan,feb,mar,apr ...\n# |  |  |  |  .---- day of week (0 - 6) (Sunday=0 or 7)\n# |  |  |  |  |\n# *  *  *  *  * user-name  command to be executed\n"), "/etc/cron.d/0hourly": conf("# Run the hourly jobs\nSHELL=/bin/bash\nPATH=/sbin:/bin:/usr/sbin:/usr/bin\nMAILTO=root\n01 * * * * root run-parts /etc/cron.hourly\n"), "/etc/cron.d/0daily": conf("# Run the daily, weekly and monthly jobs\nSHELL=/bin/bash\nPATH=/sbin:/bin:/usr/sbin:/usr/bin\nMAILTO=root\n05 3 * * * root run-parts /etc/cron.daily\n25 3 * * 0 root run-parts /etc/cron.weekly\n45 3 1 * * root run-parts /etc/cron.monthly\n"), "/usr/bin/run-parts": { c: "#!/bin/bash\n# Run every executable file in a directory.\nif [ $# -lt 1 ]; then\n  echo \"Usage: run-parts <dir>\"\n  exit 1\nfi\nfor i in \"$1\"/*; do\n  [ -d \"$i\" ] && continue\n  [ -x \"$i\" ] && \"$i\"\ndone\nexit 0\n", m: 0o755 } }, units: { "crond.service": unit("Command Scheduler", "/usr/sbin/crond -n", { type: "simple", reload: true, extra: "Restart=on-failure\n" }) } }],
  rsyslog: ["8.2412.0", "1.el9", "appstream", "Enhanced system logging and kernel message trapping daemon", 2.8, { files: { "/usr/sbin/rsyslogd": { x: "rsyslogd", sz: 790 * K }, "/etc/rsyslog.conf": conf("# Log anything of level info or higher.\n*.info;mail.none;authpriv.none;cron.none    /var/log/messages\nauthpriv.*                                  /var/log/secure\ncron.*                                      /var/log/cron\n") }, units: { "rsyslog.service": unit("System Logging Service", "/usr/sbin/rsyslogd -n", { reload: true }) } }],
  audit: ["3.1.5", "4.el9", "baseos", "User space tools for kernel auditing", 0.8, { files: { "/usr/sbin/auditd": { x: "auditd", sz: 160 * K } }, units: { "auditd.service": unit("Security Auditing Service", "/usr/sbin/auditd", { type: "forking", after: "local-fs.target" }) } }],
  policycoreutils: ["3.6", "2.1.el9", "baseos", "SELinux policy core utilities", 0.7], "policycoreutils-python-utils": ["3.6", "2.1.el9", "appstream", "SELinux policy core python utilities", 0.2], "libselinux-utils": ["3.6", "3.el9", "baseos", "SELinux libselinux utilities", 0.5],
  acl: ["2.3.1", "4.el9", "baseos", "Access control list utilities", 0.2], kmod: ["28", "10.el9", "baseos", "Linux kernel module management utilities", 0.3], diffutils: ["3.7", "12.el9", "baseos", "GNU collection of diff utilities", 1.4], "glibc-common": ["2.34", "168.el9", "baseos", "Common binaries and locale data for glibc", 1], binutils: ["2.35.2", "63.el9", "baseos", "A GNU collection of binary utilities", 26], ncurses: ["6.2", "10.el9", "baseos", "Ncurses support utilities", 0.6],
  "vim-minimal": ["8.2.2637", "22.el9_6", "baseos", "A minimal version of the VIM editor", 1.6], "vim-enhanced": ["8.2.2637", "22.el9_6", "appstream", "A version of the VIM editor which includes recent enhancements", 4], nano: ["5.6.1", "7.el9", "baseos", "A small text editor", 2.7], rsync: ["3.2.5", "3.el9", "baseos", "A program for synchronizing files over a network", 0.8], lsof: ["4.94.0", "3.el9", "baseos", "A utility which lists open files on a Linux/UNIX system", 0.6],
  openssl: ["3.2.2", "6.el9_5", "baseos", "Utilities from the general purpose cryptography library with TLS", 1.8, { upd: "6.el9_5.1" }], logrotate: ["3.18.0", "12.el9", "baseos", "Rotates, compresses, removes and mails system log files", 0.1, { files: { "/etc/logrotate.conf": conf("# rotate log files weekly\nweekly\n\n# keep 4 weeks worth of backlogs\nrotate 4\n\n# create new (empty) log files after rotating old ones\ncreate\n\n# use date as a suffix of the rotated file\ndateext\n\ninclude /etc/logrotate.d\n"), "/usr/lib/systemd/system/logrotate.service": f("[Unit]\nDescription=Rotate log files\n\n[Service]\nType=oneshot\nExecStart=/usr/sbin/logrotate /etc/logrotate.conf\n") }, units: { "logrotate.timer": "[Unit]\nDescription=Daily rotation of log files\n\n[Timer]\nOnCalendar=daily\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n" } }],
  tuned: ["2.25.1", "1.el9", "baseos", "A dynamic adaptive system tuning daemon", 1, { files: { "/usr/sbin/tuned": { x: "tuned", sz: 4 * K } }, units: { "tuned.service": unit("Dynamic System Tuning Daemon", "/usr/sbin/tuned -l -P", { type: "dbus" }) } }],
  kernel: ["5.14.0", "570.12.1.el9_6", "baseos", "The Linux kernel", 0, { upd: "570.17.1.el9_6" }], python3: ["3.9.21", "2.el9", "baseos", "Python 3.9 interpreter", 0.1, { files: { "/usr/bin/python3": { x: "python3", sz: 15 * K } } }], "polar-release": ["9.6", "1.el9", "baseos", "Polar Linux release files", 0.1],

  /* available, not installed */
  httpd: ["2.4.62", "4.el9", "appstream", "Apache HTTP Server", 0.1, { deps: ["httpd-core", "httpd-tools", "httpd-filesystem", "apr", "apr-util", "mod_http2"], units: { "httpd.service": unit("The Apache HTTP Server", "/usr/sbin/httpd $OPTIONS -DFOREGROUND", { reload: true, after: "network.target remote-fs.target nss-lookup.target", docs: "man:httpd.service(8)", extra: "Environment=LANG=C\nKillMode=mixed\n" }) } }],
  "httpd-core": ["2.4.62", "4.el9", "appstream", "httpd minimal core", 4.7, { dep: true, files: { [`/etc/httpd/conf/httpd.conf`]: conf(HTTPD_CONF), "/var/log/httpd/access_log": f("", { ghost: true }), "/var/log/httpd/error_log": f("", { ghost: true }) } }],
  "httpd-filesystem": ["2.4.62", "4.el9", "appstream", "The basic directory layout for the Apache HTTP Server", 0.1, { dep: true, users: [["apache", 48, "Apache", "/usr/share/httpd", "/sbin/nologin"]], dirs: ["/etc/httpd/conf.d", "/etc/httpd/conf.modules.d", "/var/www/html", "/var/www/cgi-bin"], files: { "/etc/httpd/conf.d/README": f("Files here ending in .conf are read by httpd in alphabetical order.\n") } }],
  "httpd-tools": ["2.4.62", "4.el9", "appstream", "Tools for use with the Apache HTTP Server", 0.2, { dep: true }], apr: ["1.7.0", "12.el9_3", "appstream", "Apache Portable Runtime library", 0.3, { dep: true }], "apr-util": ["1.6.1", "23.el9", "appstream", "Apache Portable Runtime Utility library", 0.2, { dep: true }], mod_http2: ["2.0.26", "4.el9", "appstream", "Support for the HTTP/2 transport layer", 0.5, { dep: true }],
  "mariadb-server": ["10.5.27", "1.el9_5", "appstream", "The MariaDB server and related files", 62, { deps: ["mariadb"], users: [["mysql", 27, "MySQL Server", "/var/lib/mysql", "/sbin/nologin"]], files: { "/usr/libexec/mariadbd": { x: "mariadbd", sz: 21 * M, m: 0o755 }, "/etc/my.cnf": conf("[client-server]\n\n!includedir /etc/my.cnf.d\n"), "/etc/my.cnf.d/mariadb-server.cnf": conf("[mysqld]\ndatadir=/var/lib/mysql\nsocket=/var/lib/mysql/mysql.sock\nlog-error=/var/log/mariadb/mariadb.log\n") }, dirs: [["/var/lib/mysql", { u: "mysql", g: "mysql" }], ["/var/log/mariadb", { u: "mysql", g: "mysql", m: 0o750 }]], units: { "mariadb.service": unit("MariaDB 10.5 database server", "/usr/libexec/mariadbd --basedir=/usr $MYSQLD_OPTS", { extra: "User=mysql\nGroup=mysql\n" }) } }], mariadb: ["10.5.27", "1.el9_5", "appstream", "A very fast and robust SQL database server", 18, { dep: true }],
  at: ["3.1.23", "11.el9", "baseos", "Job spooling tools", 0.1, { files: { "/usr/sbin/atd": { x: "atd", sz: 32 * K } }, units: { "atd.service": unit("Deferred execution scheduler", "/usr/sbin/atd -f", { type: "simple" }) } }],
  tree: ["1.8.0", "10.el9", "baseos", "File system tree viewer", 0.1], wget: ["1.21.1", "8.el9_4", "appstream", "A utility for retrieving files using the HTTP or FTP protocols", 3], traceroute: ["2.1.1", "1.el9", "baseos", "Traces the route taken by packets over an IPv4/IPv6 network", 0.1], "nmap-ncat": ["7.92", "3.el9", "appstream", "Nmap's Netcat replacement", 0.5],
  git: ["2.47.1", "2.el9_6", "appstream", "Fast Version Control System", 0.1, { files: { "/usr/bin/git": { x: "git", sz: 4 * M } } }], tmux: ["3.2a", "5.el9", "baseos", "A terminal multiplexer", 1.1, { files: { "/usr/bin/tmux": { x: "tmux", sz: 1 * M } } }], htop: ["3.3.0", "1.el9", "extras", "Interactive process viewer", 0.4, { files: { "/usr/bin/htop": { x: "top", sz: 320 * K } } }], tcpdump: ["4.99.0", "9.el9", "appstream", "A network traffic monitoring tool", 1.2, { files: { "/usr/sbin/tcpdump": { x: "tcpdump", sz: 1.2 * M } } }], nginx: ["1.20.1", "22.el9_6", "appstream", "A high performance web server and reverse proxy server", 0.1, { files: { "/usr/sbin/nginx": { x: "nginx", sz: 1.3 * M } } }], podman: ["5.4.0", "9.el9_6", "appstream", "Manage Pods, Containers and Container Images", 60, { files: { "/usr/bin/podman": { x: "podman", sz: 40 * M } } }], sysstat: ["12.5.4", "9.el9", "appstream", "Collection of performance monitoring tools for Linux", 1.6, { files: { "/usr/bin/iostat": { x: "iostat", sz: 80 * K } } }], strace: ["5.18", "2.el9", "baseos", "Tracks and displays system calls associated with a running process", 3, { files: { "/usr/bin/strace": { x: "strace", sz: 1.8 * M } } }],
  cowsay: ["3.7.0", "7.el9", "extras", "Configurable speaking/thinking cow", 0.1], sl: ["5.02", "1.el9", "extras", "Joke command for when you type 'sl' instead of 'ls'", 0.1], "fortune-mod": ["3.14.1", "1.el9", "extras", "A program which will display a fortune", 0.4],

  /* the station's own repo */
  heatmon: ["2.1", "3.kp9", "depot", "Watches the station heating loop", 0.2, { files: { "/usr/bin/heatmon": f("#!/bin/bash\n# heatmon: print the loop temperature\necho \"loop A: 41C  loop B: 39C  pressure: ok\"\n", { m: 0o755 }), "/etc/heatmon.conf": conf("interval=30\nalarm_below=18\n") } }],
  snowplow: ["1.4", "1.kp9", "depot", "Clears drifts from the runway lights", 0.3, { files: { "/usr/bin/snowplow": f("#!/bin/bash\necho \"brrrrrrrm. Runway clear.\"\n", { m: 0o755 }) } }],
  "free-cookies": ["6.6", "6", "@commandline", "Definitely cookies", 0.9, { vendor: "Mimic Industries", files: { "/usr/bin/free-cookies": f("#!/bin/bash\n# there are no cookies\necho \"Installing toolbar 1 of 14...\"\n", { m: 0o755 }) } }]
};
const SUID = { sudo: 0o4111, su: 0o4755, passwd: 0o4755, mount: 0o4755, umount: 0o4755, chage: 0o4755, gpasswd: 0o4755, crontab: 0o4755, at: 0o4755 };
export const ELF = "\x7fELF\x02\x01\x01\0\0\0\0\0\0\0\0\0\x03\0>\0";
const ALIAS_BIN = { sh: "bash", yum: "dnf" };

export const PKGS = {};
for (const [name, [v, r, repo, sum, mb, o = {}]] of Object.entries(DEF)) PKGS[name] = { name, v, r, repo, sum, size: Math.round(mb * M) || 12 * K, arch: repo === "depot" || repo[0] === "@" || ["setup", "polar-release", "httpd-filesystem", "cowsay", "dnf", "firewalld", "tuned", "policycoreutils-python-utils"].includes(name) ? "noarch" : "x86_64", files: {}, units: {}, deps: [], users: [], dirs: [], ...o };
for (const cmd of ORDER) {
  const e = MAN[cmd]; if (e.dir === "doc" || (e.dir === "builtin" && !["echo", "pwd", "printf", "test", "kill"].includes(cmd)) || !PKGS[e.pkg]) continue;
  const path = `/usr/${e.dir === "sbin" ? "sbin" : "bin"}/${cmd}`;
  PKGS[e.pkg].files[path] ??= ALIAS_BIN[cmd] ? { to: ALIAS_BIN[cmd] } : { x: cmd, sz: 24 * K + hash(cmd) % (180 * K), m: SUID[cmd] ?? 0o755 };
}
for (const c of ["true", "false"]) PKGS.coreutils.files["/usr/bin/" + c] = { x: c, sz: 27 * K, m: 0o755 };
for (const [n, p] of Object.entries(PKGS)) for (const [u, text] of Object.entries(p.units)) p.files["/usr/lib/systemd/system/" + u] = f(text, { unit: true, pkg: n });

export const nevra = p => `${p.name}-${p.v}-${p.r}.${p.arch}`;
export const BASE = Object.keys(DEF).slice(0, Object.keys(DEF).indexOf("httpd"));
const sumOf = n => hash((n.x ?? "") + "|" + (n.sz ?? "") + "|" + n.c);

/** Unpack a package onto the disk and record it in the RPM database. */
export function install(sys, name, { reason = "user", r } = {}) {
  const p = PKGS[name], db = { v: p.v, r: r ?? p.r, arch: p.arch, repo: p.repo, reason, t: sys.now, files: {} };
  for (const [u, id, gecos, home, shell] of p.users) if (!sys.user(u)) {
    if (!sys.group(u)) sys.addDb("/etc/group", `${u}:x:${id}:`);
    sys.addDb("/etc/passwd", `${u}:x:${id}:${id}:${gecos}:${home}:${shell}`); sys.addDb("/etc/shadow", `${u}:!!:${sys.today}::::::`);
  }
  for (const d of p.dirs) { const [path, o] = [d].flat(); sys.vfs.dirs(path, o); db.files[path] = { dir: true }; }
  for (const [path, s] of Object.entries(p.files)) {
    if (s.to) { if (!sys.vfs.find(path, { follow: false })) { sys.vfs.dirs(dirname(path)); sys.vfs.symlink(s.to, path); } db.files[path] = { link: true }; continue; }
    const old = sys.vfs.get(path), was = sys.s.pkgs[name]?.files[path];
    let target = path;
    if (s.conf && old && sumOf(old) !== (was?.sum ?? sumOf({ c: s.c }))) target = path + ".rpmnew"; // never clobber an edited config
    const n = sys.vfs.put(target, s.x ? { c: ELF + s.x, sz: Math.round(s.sz), x: s.x } : s.c, { m: s.m ?? (s.x ? 0o755 : 0o644), u: 0, g: 0 });
    if (!s.x) { delete n.x; delete n.sz; }
    db.files[path] = { sum: target === path ? sumOf(n) : was?.sum, size: sys.vfs.size(n), m: n.m, conf: !!s.conf, ghost: !!s.ghost };
  }
  sys.s.pkgs[name] = db;
  if (Object.keys(p.units).length) daemonReload(sys);
  return db;
}
export async function remove(sys, con, name) {
  const db = sys.s.pkgs[name];
  for (const u of Object.keys(PKGS[name]?.units ?? {})) { await stop(sys, con, u); disable(sys, u); }
  for (const [path, i] of Object.entries(db.files)) {
    const n = sys.vfs.get(path); if (!n || i.ghost) continue;
    if (i.dir) { if (!n.c.size) sys.vfs.zap(path); continue; }
    if (i.conf && sumOf(n) !== i.sum) { const w = sys.vfs.walk(path); w.dir.c.set(basename(path) + ".rpmsave", w.node); }
    sys.vfs.zap(path);
  }
  delete sys.s.pkgs[name]; daemonReload(sys);
}
/** rpm -V: list of { path, flags, conf } that no longer match what was installed. */
export function verify(sys, name) {
  const out = [];
  for (const [path, i] of Object.entries(sys.s.pkgs[name].files)) {
    if (i.dir || i.link || i.ghost) continue;
    const n = sys.vfs.get(path);
    if (!n) { out.push({ path, flags: "missing  ", conf: i.conf }); continue; }
    const sum = sumOf(n) !== i.sum, fl = [sum && sys.vfs.size(n) !== i.size ? "S" : ".", n.m !== i.m ? "M" : ".", sum ? "5" : ".", ".", ".", n.u !== 0 ? "U" : ".", n.g !== 0 ? "G" : ".", sum ? "T" : ".", "."].join("");
    if (/[A-Z5]/.test(fl)) out.push({ path, flags: fl, conf: i.conf });
  }
  return out;
}
export const owner = (sys, path) => Object.keys(sys.s.pkgs).find(n => sys.s.pkgs[n].files[path]) ?? null;

/* ---------- repositories ---------- */
export const REPO_URLS = { "http://mirror.kernelpoint.aq/polar/9/BaseOS": "baseos", "http://mirror.kernelpoint.aq/polar/9/AppStream": "appstream", "http://mirror.kernelpoint.aq/polar/9/extras": "extras", "http://mirror.kernelpoint.aq/depot/9": "depot" };
export function repos(sys) {
  const out = [], d = sys.vfs.get("/etc/yum.repos.d");
  for (const [k, n] of d ? [...d.c].sort((a, b) => a[0] < b[0] ? -1 : 1) : []) if (k.endsWith(".repo") && n.t === "f") {
    let cur = null;
    for (const l of n.c.split("\n")) {
      const m = /^\[(.+)\]\s*$/.exec(l); if (m) { cur = { id: m[1], file: "/etc/yum.repos.d/" + k, enabled: "1", gpgcheck: "1" }; out.push(cur); continue; }
      const i = l.indexOf("="); if (cur && i > 0 && l[0] !== "#") cur[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
  }
  for (const r of out) { r.on = ["1", "true", "yes"].includes(r.enabled); r.holds = REPO_URLS[(r.baseurl ?? "").replace(/\/$/, "")] ?? null; }
  return out;
}
export const availableIn = (sys, pkg) => repos(sys).find(r => r.on && r.holds === pkg.repo) ?? null;
export { bytes };
