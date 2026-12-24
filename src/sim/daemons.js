/** What each known daemon does when systemd starts it: check its config, claim its ports, or fail with a real-looking reason. */
import { FsError, joinPath } from "./vfs.js";
import { deny, portAllowed } from "./selinux.js";
import { activate, profiles } from "./net.js";
import { MONTHS, DAYS, hms, p2 } from "./util.js";

/* ---------- Apache ---------- */
const APACHE = new Set("ServerRoot Listen Include IncludeOptional User Group ServerAdmin ServerName ServerAlias DocumentRoot AllowOverride Require Options DirectoryIndex ErrorLog LogLevel LogFormat CustomLog ScriptAlias AddType AddOutputFilter AddHandler TypesConfig AddDefaultCharset MIMEMagicFile EnableSendfile EnableMMAP Alias Redirect RedirectMatch ProxyPass ProxyPassReverse KeepAlive KeepAliveTimeout MaxKeepAliveRequests Timeout LoadModule Order Allow Deny ErrorDocument ServerTokens ServerSignature Header SetEnv SSLEngine SSLCertificateFile SSLCertificateKeyFile RewriteEngine RewriteRule RewriteCond IndexOptions".toLowerCase().split(" "));
export const APACHE_CONF = "/etc/httpd/conf/httpd.conf";
/** Read Apache's config the way httpd -t would. */
export function apache(sys) {
  const c = { listen: [], root: "/var/www/html", index: ["index.html"], dirs: [], aliases: [], name: null, user: "apache", error: null };
  const conf = sys.vfs.get("/etc/httpd/conf.d"), files = [APACHE_CONF, ...(conf ? [...conf.c.keys()].filter(k => k.endsWith(".conf")).sort().map(k => "/etc/httpd/conf.d/" + k) : [])];
  for (const f of files) {
    const text = sys.vfs.cat(f, null);
    if (text === null) { if (f === APACHE_CONF) { c.error = { text: `httpd: Could not open configuration file ${f}: No such file or directory` }; return c; } continue; }
    const stack = [];
    for (const [i, raw] of text.split("\n").entries()) {
      const l = raw.trim(); if (!l || l[0] === "#") continue;
      const bad = msg => { c.error = { text: `AH00526: Syntax error on line ${i + 1} of ${f}:\n${msg}`, line: i + 1, file: f }; return c; };
      let m;
      if ((m = /^<\/(\w+)>$/.exec(l))) { if (stack[stack.length - 1]?.tag.toLowerCase() !== m[1].toLowerCase()) return bad(`Expected </${stack[stack.length - 1]?.tag ?? "?"}> but saw </${m[1]}>`); stack.pop(); continue; }
      if ((m = /^<(\w+)\s*(.*)>$/.exec(l))) { const e = { tag: m[1], arg: m[2].replace(/"/g, "") }; if (/^directory$/i.test(m[1])) { e.dir = { path: e.arg.replace(/(.)\/$/, "$1"), granted: null }; c.dirs.push(e.dir); } stack.push(e); continue; }
      if (l[0] === "<") return bad(`${l.split(/\s/)[0]}> directive missing closing '>'`);
      const [key, ...rest] = l.match(/"[^"]*"|\S+/g), arg = rest.map(x => x.replace(/^"|"$/g, "")), k = key.toLowerCase();
      if (!APACHE.has(k)) return bad(`Invalid command '${key}', perhaps misspelled or defined by a module not included in the server configuration`);
      if (k === "listen") { const p = /^(?:(\[[\da-f:]+\]|[\d.]+|\*):)?(\d+)$/i.exec(arg[0] ?? ""); if (!p || +p[2] > 65535) return bad("Port must be specified"); c.listen.push({ addr: p[1] ?? "*", port: +p[2] }); }
      if (k === "documentroot") { if (!sys.vfs.isDir(arg[0] ?? "")) return bad(`DocumentRoot '${arg[0]}' is not a directory, or is not readable`); c.root = arg[0].replace(/(.)\/$/, "$1"); }
      if (k === "servername") c.name = arg[0];
      if (k === "directoryindex") c.index = arg;
      if (k === "alias") c.aliases.push(arg);
      if (k === "require") { const d = [...stack].reverse().find(s => s.dir)?.dir; if (d) d.granted = arg[0] === "all" ? arg[1] === "granted" : true; }
    }
    if (stack.length) { c.error = { text: `AH00526: Syntax error on line ${text.split("\n").length} of ${f}:\n${f}:${text.split("\n").length}: <${stack[0].tag}> was not closed.` }; return c; }
  }
  if (!c.listen.length) c.error = { text: "(2)No such file or directory: AH00072: make_sock: no listening sockets available, shutting down\nAH00015: Unable to open logs" };
  return c;
}
const READABLE = new Set(["httpd_sys_content_t", "httpd_sys_rw_content_t", "httpd_sys_script_exec_t", "httpd_config_t", "etc_t", "usr_t", "lib_t", "bin_t", "httpd_log_t"]);
const apacheErr = (sys, sev, msg) => {
  const d = new Date(sys.now), n = sys.vfs.get("/var/log/httpd/error_log");
  if (n) { n.c += `[${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${p2(d.getUTCDate())} ${hms(sys.now)}.${100000 + sys.rand(899999)} ${d.getUTCFullYear()}] [${sev}] [pid ${sys.s.sd.rt["httpd.service"]?.pid ?? 0}] ${msg}\n`; n.mt = sys.now; }
};
/** Serve one request -> { status, body, type }. The config is the one loaded at start or reload. */
export function serve(sys, path, client = "10.40.0.5") {
  const c = sys.s.httpd ?? apache(sys), url = decodeURI(path.split("?")[0]); let file = joinPath("/", c.root + url);
  for (const [from, to] of c.aliases) if (url === from || url.startsWith(from.replace(/\/?$/, "/"))) file = joinPath("/", to + url.slice(from.length));
  const cred = sys.cred(c.user) ?? { uid: 48, gid: 48, groups: [48] };
  const reply = (status, body) => {
    const d = new Date(sys.now), n = sys.vfs.get("/var/log/httpd/access_log");
    if (n) n.c += `${client} - - [${p2(d.getUTCDate())}/${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}:${hms(sys.now)} +0000] "GET ${path} HTTP/1.1" ${status} ${body.length} "-" "curl/7.76.1"\n`;
    return { status, body, type: /\.(txt|csv|log)$/.test(file) ? "text/plain" : "text/html" };
  };
  const page = (code, title, text) => reply(code, `<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML 2.0//EN">\n<html><head>\n<title>${code} ${title}</title>\n</head><body>\n<h1>${title}</h1>\n<p>${text}</p>\n</body></html>\n`);
  const no = () => page(403, "Forbidden", "You don't have permission to access this resource.");
  const rule = c.dirs.filter(d => d.granted !== null && (d.path === "/" || file === d.path || file.startsWith(d.path + "/"))).sort((a, b) => b.path.length - a.path.length)[0];
  if (rule && !rule.granted) { apacheErr(sys, "authz_core:error", `[client ${client}] AH01630: client denied by server configuration: ${file}`); return no(); }
  try {
    let w = sys.vfs.walk(file, { cred });
    if (w.node.t === "d") {
      const ix = c.index.map(i => sys.vfs.find(w.path + "/" + i, { cred })).find(Boolean);
      if (!ix) { apacheErr(sys, "autoindex:error", `[client ${client}] AH01276: Cannot serve directory ${w.path}/: No matching DirectoryIndex (${c.index.join(",")}) found, and server-generated directory index forbidden by Options directive`); return no(); }
      w = ix;
    }
    if (!sys.vfs.can(w.node, cred, "r")) { apacheErr(sys, "core:error", `(13)Permission denied: [client ${client}] AH00132: file permissions deny server access: ${w.path}`); return no(); }
    if (!READABLE.has(w.node.se) && !(w.node.se.startsWith("user_home") && sys.s.se.bools.httpd_enable_homedirs === "on")) {
      if (deny(sys, { comm: "httpd", perm: "read", path: w.path, scontext: "httpd_t", tcontext: w.node.se })) { apacheErr(sys, "core:error", `(13)Permission denied: [client ${client}] AH00035: access to ${url} denied (filesystem path '${w.path}') because search permissions are missing on a component of the path`); return no(); }
    }
    return reply(200, sys.vfs.text(w.node));
  } catch (e) {
    if (!(e instanceof FsError)) throw e;
    if (e.code === "EACCES") { apacheErr(sys, "core:error", `(13)Permission denied: [client ${client}] AH00035: access to ${url} denied (filesystem path '${file}') because search permissions are missing on a component of the path`); return no(); }
    return page(404, "Not Found", "The requested URL was not found on this server.");
  }
}

/* ---------- sshd ---------- */
const SSHD = new Set("Port AddressFamily ListenAddress HostKey RekeyLimit SyslogFacility LogLevel LoginGraceTime PermitRootLogin StrictModes MaxAuthTries MaxSessions PubkeyAuthentication AuthorizedKeysFile HostbasedAuthentication IgnoreRhosts PasswordAuthentication PermitEmptyPasswords ChallengeResponseAuthentication KbdInteractiveAuthentication UsePAM AllowAgentForwarding AllowTcpForwarding GatewayPorts X11Forwarding PrintMotd PrintLastLog TCPKeepAlive ClientAliveInterval ClientAliveCountMax UseDNS PidFile MaxStartups PermitTunnel Banner AcceptEnv Subsystem AllowUsers DenyUsers AllowGroups DenyGroups Match Include Ciphers MACs KexAlgorithms ForceCommand ChrootDirectory".toLowerCase().split(" "));
const YESNO = new Set("passwordauthentication pubkeyauthentication permitemptypasswords x11forwarding usepam strictmodes kbdinteractiveauthentication printmotd tcpkeepalive usedns".split(" "));
export function sshdConf(sys) {
  const o = { port: [], permitrootlogin: "prohibit-password", passwordauthentication: "yes", pubkeyauthentication: "yes" }, errs = [], F = "/etc/ssh/sshd_config", seen = new Set();
  const drop = sys.vfs.get("/etc/ssh/sshd_config.d"), files = [...(drop ? [...drop.c.keys()].filter(k => k.endsWith(".conf")).sort().map(k => `/etc/ssh/sshd_config.d/${k}`) : []), F];
  for (const f of files) for (const [i, raw] of sys.vfs.cat(f).split("\n").entries()) {
    const l = raw.trim(); if (!l || l[0] === "#") continue;
    const [key, ...v] = l.split(/[\s=]+/), k = key.toLowerCase();
    if (k === "match") break;
    if (!SSHD.has(k)) { errs.push(`${f}: line ${i + 1}: Bad configuration option: ${key}`); continue; }
    if (!v.length) { errs.push(`${f} line ${i + 1}: missing argument.`); continue; }
    if ((YESNO.has(k) && !/^(yes|no)$/i.test(v[0])) || (k === "permitrootlogin" && !/^(yes|no|prohibit-password|without-password|forced-commands-only)$/i.test(v[0]))) { errs.push(`${f} line ${i + 1}: unsupported option "${v[0]}".`); continue; }
    if (k === "port") { if (!/^\d+$/.test(v[0]) || +v[0] > 65535) errs.push(`${f} line ${i + 1}: Badly formatted port number.`); else o.port.push(+v[0]); continue; }
    if (!seen.has(k)) { o[k] = v.join(" "); seen.add(k); }          // sshd keeps the first value it sees
  }
  if (!o.port.length) o.port = [22];
  if (errs.length) o.error = errs.join("\n") + (errs.some(e => /Bad conf/.test(e)) ? `\n${F}: terminating, ${errs.length} bad configuration options` : "");
  return o;
}

const taken = (sys, port, proto = "tcp") => sys.portOwner(port, proto);
const plain = (cmd, o = {}) => () => ({ procs: [{ cmd, ...o }] });

const WILD = ["*", "0.0.0.0", "[::]"];
/** Why httpd cannot open this address, as the lines it logs, or null. had = what it holds open while it reloads. */
function noBind(sys, { addr, port }, had = []) {
  const who = taken(sys, port), all = WILD.includes(addr), lines = why => [...(all ? ["[::]", "0.0.0.0"] : [addr]).map(a => `${why}: AH00072: make_sock: could not bind to address ${a}:${port}`), "no listening sockets available, shutting down", "AH00015: Unable to open logs"];
  if ((who && who.unit !== "httpd.service") || had.some(h => h.port === port && (all || WILD.includes(h.addr)))) return lines("(98)Address already in use"); if (portAllowed(sys, "http_port_t", port)) return null;
  deny(sys, { comm: "httpd", perm: "name_bind", scontext: "httpd_t", tcontext: "unreserved_port_t", tclass: "tcp_socket", extra: ` src=${port}` }); return lines("(13)Permission denied");
}

/** key = simulated program name. Returns { procs } or { fail: exit code, logs: [messages] }. */
export const DAEMONS = {
  httpd(sys) {
    const c = apache(sys), logs = [];
    if (c.error) return { fail: 1, logs: c.error.text.split("\n") };
    if (!c.name) logs.push("AH00558: httpd: Could not reliably determine the server's fully qualified domain name, using 10.40.0.12. Set the 'ServerName' directive globally to suppress this message");
    for (const l of c.listen) { const no = noBind(sys, l); if (no) return { fail: 1, logs: [...logs, ...no] }; }
    sys.s.httpd = c;
    const listen = c.listen.map(l => ({ proto: "tcp", ...l }));
    return { logs: [...logs, `Server configured, listening on: port ${c.listen.map(l => l.port).join(", port ")}`], procs: [{ cmd: "/usr/sbin/httpd -DFOREGROUND", listen, hup: true, rss: 11800 }, ...[1, 2, 3].map(() => ({ cmd: "/usr/sbin/httpd -DFOREGROUND", user: "apache", worker: true, rss: 9100, stat: "Sl" }))] };
  },
  sshd(sys) {
    const c = sshdConf(sys);
    if (c.error) return { fail: 255, logs: c.error.split("\n") };
    for (const p of c.port) {
      if (taken(sys, p) && taken(sys, p).unit !== "sshd.service") return { fail: 255, logs: [`error: Bind to port ${p} on 0.0.0.0 failed: Address already in use.`, "fatal: Cannot bind any address."] };
      if (!portAllowed(sys, "ssh_port_t", p)) { deny(sys, { comm: "sshd", perm: "name_bind", scontext: "sshd_t", tcontext: "unreserved_port_t", tclass: "tcp_socket", extra: ` src=${p}` }); return { fail: 255, logs: [`error: Bind to port ${p} on 0.0.0.0 failed: Permission denied.`, "fatal: Cannot bind any address."] }; }
    }
    sys.s.sshd = c;
    return { logs: c.port.map(p => `Server listening on 0.0.0.0 port ${p}.`), procs: [{ cmd: "sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups", comm: "sshd", hup: true, listen: c.port.map(port => ({ proto: "tcp", addr: "0.0.0.0", port })) }] };
  },
  mariadbd(sys) {
    const d = sys.vfs.get("/var/lib/mysql");
    if (!d || sys.uname(d.u) !== "mysql") return { fail: 1, logs: ["[ERROR] mariadbd: Can't create/write to file '/var/lib/mysql/ibtmp1' (Errcode: 13 \"Permission denied\")", "[ERROR] Plugin 'InnoDB' init function returned error.", "[ERROR] Aborting"] };
    if (sys.freeSpace(sys.vfs.walk("/var/lib/mysql").mnt) < 16 * 1024 * 1024) return { fail: 1, logs: ["[ERROR] InnoDB: Write to file ./ibtmp1 failed at offset 0, 1048576 bytes should have been written, only 0 were written. Operating system error number 28.", "[ERROR] InnoDB: Error number 28 means 'No space left on device'", "[ERROR] Aborting"] };
    if (taken(sys, 3306)) return { fail: 1, logs: ["[ERROR] Can't start server: Bind on TCP/IP port. Got error: 98: Address already in use", "[ERROR] Aborting"] };
    return { logs: ["ready for connections."], procs: [{ cmd: "/usr/libexec/mariadbd --basedir=/usr", user: "mysql", listen: [{ proto: "tcp", addr: "*", port: 3306 }], rss: 96000, stat: "Ssl" }] };
  },
  firewalld: plain("/usr/bin/python3 -s /usr/sbin/firewalld --nofork --nopid", { comm: "firewalld", rss: 42000, stat: "Ssl", hup: true }),
  crond: plain("/usr/sbin/crond -n", { hup: true }), chronyd: () => ({ logs: ["chronyd version 4.6.1 starting (+CMDMON +NTP +REFCLOCK +RTC +PRIVDROP +SCFILTER)", "Loaded seccomp filter (level 2)", "Selected source 10.40.0.2 (ns1.kernelpoint.aq)"], procs: [{ cmd: "/usr/sbin/chronyd -F 2", user: "chrony", listen: [{ proto: "udp", addr: "127.0.0.1", port: 323 }] }] }),
  rsyslogd(sys) { sys.s.logging = true; return { procs: [{ cmd: "/usr/sbin/rsyslogd -n", stat: "Ssl", hup: true }] }; },
  /** A restart reads the profiles again, and applies them to the devices that are connected. */
  NetworkManager(sys) {
    for (const i of Object.values(sys.s.net.ifaces)) { const p = i.up && i.conn && profiles(sys).find(x => x.id === i.conn); if (p) activate(sys, p); }
    return plain("/usr/sbin/NetworkManager --no-daemon", { rss: 19800, stat: "Ssl", hup: true })(sys);
  },
  auditd: plain("/sbin/auditd", { stat: "S<sl" }), atd: plain("/usr/sbin/atd -f"),
  tuned: plain("/usr/bin/python3 -Es /usr/sbin/tuned -l -P", { comm: "tuned", rss: 27000, stat: "Ssl" }),
  "systemd-journald": plain("/usr/lib/systemd/systemd-journald"), "systemd-udevd": plain("/usr/lib/systemd/systemd-udevd"), "systemd-logind": plain("/usr/lib/systemd/systemd-logind"),
  "dbus-broker-launch": plain("/usr/bin/dbus-broker-launch --scope system --audit", { user: "dbus" }), agetty: plain("/sbin/agetty -o -p -- \\u --noclear - linux", { tty: "tty1", stat: "Ss+" })
};
/** The Engine Room boss: a parent that sits on port 80 and grows two heads for each one that is cut off. */
DAEMONS.hydra = sys => {
  const head = { cmd: "hydra-head --hungry", comm: "hydra-head", cpu: 47.6, stat: "R", rss: 21000, unit: "hydra.service" }, grown = { ...head, respawn: { by: "hydra", n: 2, proc: head } };
  return { logs: ["we are many"], procs: [{ cmd: "/usr/local/sbin/hydra", comm: "hydra", cpu: 0.3, listen: taken(sys, 80) ? [] : [{ proto: "tcp", addr: "*", port: 80 }] }, grown, grown] };
};
/** Side effects of a daemon going away. */
export const ONSTOP = { "rsyslog.service": sys => { sys.s.logging = false; }, "httpd.service": sys => { delete sys.s.httpd; } };
/** Re-read config without a restart. Returns an error text or null. */
/** Text = the reload was refused. { dead: [lines] } = the program ended over it, as httpd does when it cannot open a new address. */
export const RELOAD = {
  "httpd.service"(sys) { const c = apache(sys); if (c.error) return c.error.text; const p = sys.proc(sys.s.sd.rt["httpd.service"].pid), had = p?.listen ?? []; for (const l of c.listen) if (!had.some(h => h.addr === l.addr && h.port === l.port)) { const dead = noBind(sys, l, had); if (dead) return { dead }; } sys.s.httpd = c; if (p) p.listen = c.listen.map(l => ({ proto: "tcp", ...l })); return null; },
  "sshd.service"(sys) { const c = sshdConf(sys); if (c.error) return c.error; sys.s.sshd = c; const p = sys.proc(sys.s.sd.rt["sshd.service"].pid); if (p) p.listen = c.port.map(port => ({ proto: "tcp", addr: "0.0.0.0", port })); return null; },
  "firewalld.service"(sys) { sys.s.fw.runtime = structuredClone(sys.s.fw.permanent); return null; },
  "NetworkManager.service"() { return null; }
};
