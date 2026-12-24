/** Tab completion: commands, paths, variables, users, units, packages, subcommands and options. */
import { MAN } from "./manual.js";
import { allUnits } from "./systemd.js";
import { PKGS } from "./pkg.js";
import { profiles } from "./net.js";
import { HOSTS } from "./hosts.js";

const VERBS = {
  systemctl: "start stop restart reload status enable disable mask unmask is-active is-enabled is-failed cat edit show daemon-reload list-units list-unit-files list-timers list-dependencies get-default set-default isolate reset-failed reboot poweroff",
  dnf: "install remove upgrade update search info list provides repolist history check-update clean makecache reinstall downgrade autoremove group config-manager module",
  nmcli: "connection device general networking", ip: "address link route neigh", hostnamectl: "status set-hostname", timedatectl: "status set-timezone set-time set-ntp list-timezones",
  semanage: "fcontext port boolean", "tuned-adm": "active list profile recommend", chronyc: "sources tracking makestep", git: "", "systemd-analyze": "blame calendar verify time"
};
const DEEP = {
  "nmcli connection": "show add modify up down delete reload", "nmcli con": "show add modify up down delete reload", "nmcli c": "show add modify up down delete reload", "nmcli device": "status show connect disconnect", "nmcli dev": "status show connect disconnect",
  "ip address": "show add del", "ip addr": "show add del", "ip a": "show add del", "ip route": "show add del get", "ip r": "show add del get", "ip link": "show set", "dnf history": "info undo list", "dnf config-manager": "--set-enabled --set-disabled --add-repo", "timedatectl set-ntp": "true false"
};
const UNITS = /^(start|stop|restart|reload|status|enable|disable|mask|unmask|is-active|is-enabled|is-failed|cat|edit|show|list-dependencies|reload-or-restart)$/, DIRS = new Set(["cd", "mkdir", "rmdir", "pushd"]), CMDS = new Set(["man", "which", "type", "whatis", "command", "nohup", "nice", "time", "watch", "xargs", "strace", "exec", "timeout", "setsid"]), USERS = new Set(["id", "passwd", "usermod", "userdel", "su", "chage", "groups", "last", "finger"]), PREFIX = new Set(["sudo", "nohup", "time", "watch", "exec", "command", "env", "nice", "xargs"]), NET = new Set(["ssh", "ping", "scp", "ssh-copy-id", "dig", "host", "nslookup", "traceroute", "tracepath", "nc", "rsync"]);
const quote = s => s.replace(/([\s'"\\$`&|;<>()*?[\]!{}#])/g, "\\$1");

/** The word under the cursor and the words before it in the same simple command. */
function split(line, pos) {
  const L = line.slice(0, pos); let q = null, start = 0, words = [], cur = "", fresh = true;
  for (let i = 0; i < L.length; i++) {
    const ch = L[i]; if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === "\\") { cur += L[++i] ?? ""; fresh = false; continue; } if (ch === "'" || ch === '"') { q = ch; fresh = false; continue; }
    if (/\s/.test(ch)) { if (!fresh) words.push(cur); cur = ""; fresh = true; start = i + 1; continue; }
    if (/[|;&(`]/.test(ch) || (ch === "$" && L[i + 1] === "(")) { words = []; cur = ""; fresh = true; start = i + (ch === "$" ? 2 : 1); if (ch === "$") i++; continue; }
    if (/[<>]/.test(ch)) { words = [...words, cur, ">"]; cur = ""; fresh = true; start = i + 1; continue; }
    cur += ch; fresh = false;
  }
  return { words: words.filter(Boolean), word: cur, start, open: q };
}

export function commandNames(sh) {
  const S = new Set([...Object.keys(sh.con.commands.BUILTINS), ...sh.alias.keys(), ...sh.funcs.keys()]);
  for (const d of (sh.get("PATH") ?? "").split(":")) { const n = sh.sys.vfs.find(d, { cred: sh.cred, cwd: sh.cwd })?.node; if (n?.t === "d") for (const [k, x] of n.c) if (x.t === "l" || sh.sys.vfs.can(x, sh.cred, "x")) S.add(k); }
  return [...S].filter(n => !/^[[:.]$/.test(n));
}
function paths(sh, w, dirsOnly) {
  const i = w.lastIndexOf("/"), base = w.slice(i + 1); let dir = i < 0 ? "." : w.slice(0, i) || "/"; if (dir[0] === "~") dir = sh.tilde(dir); const n = sh.sys.vfs.find(dir, { cred: sh.cred, cwd: sh.cwd })?.node; if (n?.t !== "d" || !sh.sys.vfs.can(n, sh.cred, "r")) return [];
  return [...n.c.keys()].filter(k => k.startsWith(base) && (base[0] === "." || k[0] !== ".")).map(k => { const isDir = sh.sys.vfs.isDir(`${dir}/${k}`.replace(/^\.\//, sh.cwd === "/" ? "/" : sh.cwd + "/")); return { v: w.slice(0, i + 1) + k, show: k + (isDir ? "/" : ""), end: isDir ? "/" : " ", dir: isDir }; }).filter(x => !dirsOnly || x.dir);
}

/** Returns { line, pos, options }: the edited line, and the choices when more than one fits. */
export function complete(sh, line, pos = line.length) {
  const { words, word, start, open } = split(line, pos), plain = L => [...new Set(L)].filter(v => v.startsWith(word)).map(v => ({ v, show: v, end: " " })); let W = words.slice(); while (W.length && (PREFIX.has(W[0]) || /^[A-Za-z_]\w*=/.test(W[0]))) { W.shift(); while (W[0]?.[0] === "-") W.shift(); }
  const cmd = W[0], prev = W[W.length - 1], s = sh.sys; let C;
  const dollar = /\$(\w*)$/.exec(word);
  if (dollar && open !== "'") C = [...sh.vars.keys()].filter(k => k.startsWith(dollar[1])).map(k => ({ v: word.slice(0, dollar.index) + "$" + k, show: "$" + k, end: " ", raw: true }));
  else if (!cmd && !word.includes("/") && word[0] !== "~") C = plain(commandNames(sh));
  else if (word[0] === "~" && !word.includes("/")) C = s.users().map(u => "~" + u.name).filter(v => v.startsWith(word)).map(v => ({ v, show: v, end: "/", raw: true }));
  else if (word[0] === "-" && MAN[cmd]) C = plain(MAN[cmd].opts.flatMap(([o]) => o.split(/[,|]\s*/)).map(o => o.trim().split(/[\s[]/)[0].replace(/=.*/, "=")).filter(o => /^-/.test(o)));
  else if (cmd === "systemctl" && W.length > 1 && W.slice(1).some(w => UNITS.test(w))) C = plain(allUnits(s));
  else if (cmd === "journalctl" && /^(-u|--unit)$/.test(prev)) C = plain(allUnits(s));
  else if (cmd === "systemctl" && prev === "set-default") C = plain(["multi-user.target", "graphical.target", "rescue.target"]);
  else if (DEEP[W.slice(0, 2).join(" ")] !== undefined && W.length === 2) C = plain(DEEP[W.slice(0, 2).join(" ")].split(" "));
  else if (cmd === "nmcli" && /^(show|modify|mod|up|down|delete|del)$/.test(prev)) C = plain(profiles(s).map(p => p.id));
  else if (VERBS[cmd] !== undefined && W.length === 1) C = plain(VERBS[cmd].split(" "));
  else if (cmd === "dnf" && /^(install|info)$/.test(W[1])) C = plain(Object.keys(PKGS)); else if (cmd === "dnf" && /^(remove|reinstall|upgrade)$/.test(W[1])) C = plain(Object.keys(s.s.pkgs)); else if (cmd === "rpm" && W.slice(1).some(w => /^-[qV]/.test(w)) && !W.slice(1).some(w => /^-q\w*[fp]/.test(w))) C = plain(Object.keys(s.s.pkgs));
  else if (CMDS.has(cmd)) C = plain(cmd === "man" || cmd === "whatis" ? Object.keys(MAN) : commandNames(sh));
  else if (USERS.has(cmd)) C = plain(s.users().map(u => u.name)); else if (cmd === "groupdel" || cmd === "groupmod" || prev === "-G" || prev === "-aG") C = plain(s.groups().map(g => g.name));
  else if ((cmd === "chown" || cmd === "chgrp") && !W.slice(1).some(w => w[0] !== "-")) { const [u, g] = word.split(":"); C = g !== undefined || cmd === "chgrp" ? s.groups().map(x => (cmd === "chgrp" ? "" : u + ":") + x.name).filter(v => v.startsWith(word)).map(v => ({ v, show: v, end: " " })) : plain(s.users().map(x => x.name)); }
  else if (NET.has(cmd) && !word.includes("/") && !word.includes(":")) { const at = word.indexOf("@") + 1; C = HOSTS.filter(h => h.startsWith(word.slice(at))).map(h => ({ v: word.slice(0, at) + h, show: h, end: cmd === "scp" || cmd === "rsync" ? ":" : " " })); if (!C.length || cmd === "scp" || cmd === "rsync") C.push(...paths(sh, word)); }
  else if (cmd === "kill" || cmd === "pkill" || cmd === "killall") C = plain(cmd === "kill" ? s.s.procs.map(p => String(p.pid)) : s.s.procs.map(p => p.comm));
  else if (cmd === "firewall-cmd" && /--(add|remove)-service=/.test(word)) { const [o, v] = word.split("="); C = Object.keys(s.s.fw ? { http: 1, https: 1, ssh: 1, dns: 1, nfs: 1, cockpit: 1, ntp: 1, mysql: 1, postgresql: 1 } : {}).filter(x => x.startsWith(v)).map(x => ({ v: `${o}=${x}`, show: x, end: " " })); }
  C ??= paths(sh, word, DIRS.has(cmd)); if (!C.length && !DIRS.has(cmd)) C = paths(sh, word);
  if (!C.length) return { line, pos, options: [] };
  C.sort((a, b) => a.v < b.v ? -1 : a.v > b.v ? 1 : 0); let p = C[0].v; for (const c of C) while (!c.v.startsWith(p)) p = p.slice(0, -1); const one = C.length === 1, q = v => open ? open + v : C[0].raw || v[0] === "~" ? v : quote(v);
  if (!one && p.length <= word.length) return { line, pos, options: C.map(c => c.show) };
  const ins = q(one ? C[0].v : p) + (one ? (C[0].end === " " && open ? open + " " : /=$/.test(C[0].v) ? "" : C[0].end) : ""), out = line.slice(0, start) + ins; return { line: out + line.slice(pos).replace(/^\s/, one && ins.endsWith(" ") ? "" : "$&"), pos: out.length, options: one ? [] : C.map(c => c.show), partial: !one };
}
