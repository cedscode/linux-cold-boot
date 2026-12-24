/** SELinux: default labels, local overrides, port types, booleans and denials. */

/** Default file contexts, most specific first. */
const POLICY = [
  ["/etc/shadow-?", "shadow_t"], ["/etc/gshadow-?", "shadow_t"], ["/etc/passwd-?", "passwd_file_t"], ["/etc/group-?", "passwd_file_t"],
  ["/etc/ssh/ssh_host_.*_key", "sshd_key_t"], ["/etc/systemd/system(/.*)?", "systemd_unit_file_t"], ["/usr/lib/systemd/system(/.*)?", "systemd_unit_file_t"],
  ["/etc/httpd/logs", "httpd_log_t"], ["/etc/httpd(/.*)?", "httpd_config_t"], ["/etc/cron\\.(d|daily|hourly|weekly|monthly)(/.*)?", "bin_t"], ["/etc/crontab", "system_cron_spool_t"],
  ["/etc/resolv\\.conf", "net_conf_t"], ["/etc/hosts", "net_conf_t"], ["/etc(/.*)?", "etc_t"],
  ["/home", "home_root_t"], ["/home/[^/]+", "user_home_dir_t"], ["/home/[^/]+/\\.ssh(/.*)?", "ssh_home_t"], ["/home/[^/]+/.+", "user_home_t"],
  ["/root/\\.ssh(/.*)?", "ssh_home_t"], ["/root(/.*)?", "admin_home_t"],
  ["/tmp(/.*)?", "tmp_t"], ["/var/tmp(/.*)?", "tmp_t"],
  ["/usr/sbin/httpd", "httpd_exec_t"], ["/usr/sbin/sshd", "sshd_exec_t"], ["/usr/(local/)?s?bin(/.*)?", "bin_t"], ["/usr/libexec(/.*)?", "bin_t"],
  ["/usr/lib(64)?(/.*)?", "lib_t"], ["/usr(/.*)?", "usr_t"], ["/opt/([^/]+/)?bin(/.*)?", "bin_t"], ["/opt(/.*)?", "usr_t"],
  ["/srv/([^/]*/)?www(/.*)?", "httpd_sys_content_t"], ["/srv(/.*)?", "var_t"],
  ["/var/www/cgi-bin(/.*)?", "httpd_sys_script_exec_t"], ["/var/www(/.*)?", "httpd_sys_content_t"],
  ["/var/log/httpd(/.*)?", "httpd_log_t"], ["/var/log/audit(/.*)?", "auditd_log_t"], ["/var/log(/.*)?", "var_log_t"],
  ["/var/spool/cron(/.*)?", "user_cron_spool_t"], ["/var/lib/mysql(/.*)?", "mysqld_db_t"], ["/var/lib(/.*)?", "var_lib_t"], ["/var(/.*)?", "var_t"],
  ["/boot(/.*)?", "boot_t"], ["/mnt(/[^/]*)?", "mnt_t"], ["/media(/[^/]*)?", "mnt_t"], ["/dev(/.*)?", "device_t"], ["/proc(/.*)?", "proc_t"], ["/sys(/.*)?", "sysfs_t"], ["/run(/.*)?", "var_run_t"],
  ["/", "root_t"], ["/.*", "default_t"]
].map(([src, type]) => ({ src, type, re: new RegExp("^(?:" + src + ")$") }));

export const policyList = () => POLICY;

/** What restorecon would set. Local semanage rules win over the shipped policy. */
export function defaultLabel(sys, path, deep = 0) {
  const local = sys.s.se.fcontext, same = deep < 5 && local.find(r => r.eq && (path === r.src || path.startsWith(r.src + "/"))); if (same) return defaultLabel(sys, same.eq + path.slice(same.src.length), deep + 1);
  for (let i = local.length - 1; i >= 0; i--) if (!local[i].eq && new RegExp("^(?:" + local[i].src + ")$").test(path)) return local[i].type;
  return POLICY.find(r => r.re.test(path))?.type ?? "default_t";
}
/** Label a new file gets when someone creates it inside `dir`. */
export function newLabel(sys, dir, path) {
  if (/^\/home\/[^/]+\/\.ssh$/.test(path) || path === "/root/.ssh") return "ssh_home_t";
  if (dir.se === "home_root_t") return "user_home_dir_t";
  if (dir.se === "user_home_dir_t") return "user_home_t";
  if (dir.se === "tmp_t") return "user_tmp_t";
  if (dir.se === "root_t") return defaultLabel(sys, path);
  return dir.se;
}

export const PORTS = {
  http_port_t: { tcp: [80, 81, 443, 488, 8008, 8009, 8443, 9000] }, ssh_port_t: { tcp: [22] }, dns_port_t: { tcp: [53], udp: [53] },
  mysqld_port_t: { tcp: [1186, 3306] }, postgresql_port_t: { tcp: [5432, 9898] }, ntp_port_t: { udp: [123] }, smtp_port_t: { tcp: [25, 465, 587] },
  http_cache_port_t: { tcp: [8080, 8118, 8123], udp: [3130] }, redis_port_t: { tcp: [6379] }
};
export function portAllowed(sys, type, port, proto = "tcp") {
  if (sys.s.se.mode !== "Enforcing") return true;
  if (PORTS[type]?.[proto]?.includes(port)) return true;
  if (type === "http_port_t" && PORTS.http_cache_port_t.tcp.includes(port)) return true; // httpd may bind the cache ports too
  return sys.s.se.ports.some(p => p.type === type && p.proto === proto && p.port === port);
}

export const BOOLEANS = {
  httpd_can_network_connect: ["off", "Allow httpd to connect to the network"], httpd_can_network_connect_db: ["off", "Allow httpd to connect to databases"],
  httpd_enable_homedirs: ["off", "Allow httpd to read home directories"], httpd_enable_cgi: ["on", "Allow httpd to run CGI scripts"],
  httpd_use_nfs: ["off", "Allow httpd to use NFS files"], httpd_can_sendmail: ["off", "Allow httpd to send mail"],
  ssh_sysadm_login: ["off", "Allow ssh logins as sysadm_r"], use_nfs_home_dirs: ["off", "Support NFS home directories"],
  cron_can_relabel: ["off", "Allow cron jobs to relabel files"], ftpd_full_access: ["off", "Allow ftpd to read and write everything"]
};

/** Record a denial in the audit log. Returns true when it actually blocks (enforcing mode). */
export function deny(sys, { comm, perm, path = "", scontext, tcontext, tclass = "file", extra = "" }) {
  if (sys.s.se.mode === "Disabled") return false;
  const enforcing = sys.s.se.mode === "Enforcing", t = sys.now, id = ++sys.s.se.serial;
  const name = path ? ` name="${path.split("/").pop()}"${path.startsWith("/") ? ` path="${path}"` : ""}` : "";
  const line = `type=AVC msg=audit(${(t / 1000).toFixed(3)}:${id}): avc:  denied  { ${perm} } for  pid=${sys.s.nextPid} comm="${comm}"${name}${extra} scontext=system_u:system_r:${scontext}:s0 tcontext=system_u:object_r:${tcontext}:s0 tclass=${tclass} permissive=${enforcing ? 0 : 1}`;
  sys.s.audit.push({ t, comm, line });
  sys.vfs.put("/var/log/audit/audit.log", sys.vfs.cat("/var/log/audit/audit.log") + line + "\n", { m: 0o600 });
  return enforcing;
}
