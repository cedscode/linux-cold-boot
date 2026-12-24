/** One HTTP request, made the way curl, wget and dnf make it: resolve, connect, ask. */
import { connect, lookup } from "./net.js";
import { serve } from "./daemons.js";
import { PKGS, REPO_URLS, nevra } from "./pkg.js";

export function parseUrl(u) {
  const m = /^(?:(\w+):\/\/)?(?:[^@\/]*@)?([^:\/?#]*)(?::(\d+))?([\/?#].*)?$/.exec(u); if (!m || !m[2]) return null;
  const scheme = (m[1] ?? "http").toLowerCase(); return { scheme, host: m[2], port: m[3] ? +m[3] : scheme === "https" ? 443 : scheme === "ftp" ? 21 : 80, path: m[4] ? (m[4][0] === "/" ? m[4].replace(/#.*/, "") : "/" + m[4]) : "/" };
}
const REASON = { 200: "OK", 301: "Moved Permanently", 403: "Forbidden", 404: "Not Found", 500: "Internal Server Error", 503: "Service Unavailable" };
const rpmFor = path => { const f = path.split("/").pop(); return f.endsWith(".rpm") ? Object.values(PKGS).find(p => nevra(p) + ".rpm" === f) : null; };

/** -> { status, reason, type, body, bin?, sz, server, ip } or { err: curl exit code, msg } */
export function httpGet(sys, url, from = "local") {
  const u = parseUrl(url); if (!u) return { err: 3, msg: "URL using bad/illegal format or missing URL" };
  if (!["http", "https"].includes(u.scheme)) return { err: 1, msg: `Protocol "${u.scheme}" not supported or disabled in libcurl`, u };
  const ip = lookup(sys, u.host); if (!ip) return { err: 6, msg: `Could not resolve host: ${u.host}`, u };
  const r = connect(sys, ip, u.port, from), cant = why => ({ err: why === "Connection timed out" ? 28 : 7, msg: `Failed to connect to ${u.host} port ${u.port}: ${why}`, u, ip });
  if (!r.ok) return cant({ refused: "Connection refused", timeout: "Connection timed out", noroute: r.text === "Network is unreachable" ? r.text : "No route to host" }[r.why]);
  const done = (status, body, o = {}) => ({ status, reason: REASON[status] ?? "", type: "text/html; charset=UTF-8", body, server: "nginx/1.20.1", sz: body.length, ...o, u, ip });
  if (r.proc) {
    if (u.scheme === "https") return { err: 35, msg: "error:1408F10B:SSL routines:ssl3_get_record:wrong version number", u, ip };
    if (r.proc.comm === "httpd") { const x = serve(sys, u.path, from === "outside" ? "10.40.0.31" : ip); return done(x.status, x.body, { type: x.type + (x.type === "text/html" ? "; charset=UTF-8" : ""), server: "Apache/2.4.62 (Polar Linux)", sz: x.body.length }); }
    if (r.proc.web !== undefined) return done(200, r.proc.web, { type: "text/plain", server: r.proc.comm });
    return { err: r.proc.comm === "sshd" ? 1 : 52, msg: r.proc.comm === "sshd" ? "Received HTTP/0.9 when not allowed" : "Empty reply from server", u, ip };
  }
  const page = r.host.web?.[u.path], at = `http://${u.host}${u.path}`.replace(/\/$/, ""), pkg = r.host.name === "mirror" && rpmFor(u.path);
  if (page !== undefined) return done(200, page, { type: "text/plain" });
  if (pkg) return done(200, "(rpm)", { type: "application/x-rpm", bin: { kind: "rpm", name: pkg.name }, sz: rpmSize(pkg) });
  const repo = r.host.name === "mirror" && Object.entries(REPO_URLS).find(([k]) => k.replace("mirror.kernelpoint.aq", u.host) === at);
  if (repo) return done(200, `<html><head><title>Index of ${u.path}</title></head><body>\n${Object.values(PKGS).filter(p => p.repo === repo[1]).map(p => `<a href="${nevra(p)}.rpm">${nevra(p)}.rpm</a>\n`).join("")}</body></html>\n`);
  return done(404, "<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx/1.20.1</center></body></html>\n");
}
/** Download size of a package: compressed, so smaller than what it installs. */
export const rpmSize = p => Math.max(7000, Math.round(p.size * 0.27) + p.name.length * 311);
