/** Network: interfaces, NetworkManager profiles on disk, routes, DNS, firewalld, and the hosts beyond this machine. */
import { hash } from "./util.js";

export const ipNum = s => { const p = s.split("."); return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x < 256) ? p.reduce((a, x) => a * 256 + +x, 0) : null; };
export const isIp = s => ipNum(s) !== null;
export const numIp = n => [24, 16, 8, 0].map(b => Math.floor(n / 2 ** b) % 256).join(".");
export function cidr(s) {
  const [ip, p = "32"] = s.split("/"), n = ipNum(ip), bits = +p;
  if (n === null || !/^\d+$/.test(p) || bits > 32) return null;
  const size = 2 ** (32 - bits), base = Math.floor(n / size) * size;
  return { ip, bits, net: numIp(base), brd: numIp(base + size - 1), has: x => { const v = ipNum(x); return v !== null && v >= base && v < base + size; } };
}

/** Everything the station can talk to. */
export const WORLD = {
  "10.40.0.1": { name: "gateway", rtt: 0.4, ports: [] },
  "10.40.0.2": { name: "ns1", rtt: 0.5, ports: [22, 53], dns: true },
  "10.40.0.5": { name: "mirror", rtt: 0.7, ports: [22, 80, 443], web: { "/": "Kernel Point package mirror\n", "/station/fuel.csv": "day,litres\n171,412\n172,407\n", "/keys/depot.asc": "-----BEGIN PGP PUBLIC KEY BLOCK-----\n(station depot signing key)\n-----END PGP PUBLIC KEY BLOCK-----\n" } },
  "10.40.0.20": { name: "outpost", rtt: 3.1, ports: [22] },
  "198.51.100.7": { name: "relay", rtt: 612, ports: [443, 80], hops: 5, web: { "/": "Kernel Point satellite relay. Mind the delay.\n", "/health": "ok\n" } },
  "203.0.113.80": { name: "drill-pool", rtt: 588, ports: [3333], hops: 9 }
};
const ZONE = {
  "gateway.kernelpoint.aq": "10.40.0.1", "ns1.kernelpoint.aq": "10.40.0.2", "mirror.kernelpoint.aq": "10.40.0.5", "outpost.kernelpoint.aq": "10.40.0.20",
  "kernel-point.kernelpoint.aq": "10.40.0.12", "relay.kernelpoint.aq": "198.51.100.7", "kernelpoint.aq": "198.51.100.7", "pool.drill-coin.example": "203.0.113.80"
};
const RECORDS = { "kernelpoint.aq": { MX: ["10 mail.kernelpoint.aq."], NS: ["ns1.kernelpoint.aq."], TXT: ["\"v=spf1 -all\""], SOA: ["ns1.kernelpoint.aq. chief.kernelpoint.aq. 2026062101 3600 900 604800 300"] } };

export const world = (sys, ip) => { const h = WORLD[ip]; return h && !sys.s.net.down?.includes(ip) ? h : null; };

/* ---------- interfaces and routes ---------- */
export const selfIps = sys => Object.values(sys.s.net.ifaces).flatMap(i => i.up ? i.addrs.map(a => a.split("/")[0]) : []);
export const linkUp = i => i.up && i.carrier !== false;
export function routes(sys) {
  const out = sys.s.net.routes.slice();
  for (const [dev, i] of Object.entries(sys.s.net.ifaces)) if (dev !== "lo" && i.up) for (const a of i.addrs) { const c = cidr(a); if (c && c.bits < 32) out.push({ dst: `${c.net}/${c.bits}`, dev, proto: "kernel", scope: "link", src: c.ip, metric: i.conn ? 100 : undefined }); }
  return out;
}
export function routeTo(sys, ip) {
  let best = null, bits = -1;
  for (const r of routes(sys)) {
    const c = r.dst === "default" ? { bits: 0, has: () => true } : cidr(r.dst.includes("/") ? r.dst : r.dst + "/32");
    if (c && c.has(ip) && c.bits > bits && linkUp(sys.s.net.ifaces[r.dev] ?? {})) { best = r; bits = c.bits; }
  }
  return best;
}
/** Can this machine exchange packets with ip? */
export function reach(sys, ip) {
  if (ip.startsWith("127.") || selfIps(sys).includes(ip)) return { ok: true, rtt: 0.04, self: true };
  const r = routeTo(sys, ip);
  if (!r) return { ok: false, why: "Network is unreachable" };
  const local = Object.values(sys.s.net.ifaces).find(i => linkUp(i) && i.addrs.some(a => cidr(a)?.has(ip) && !a.startsWith("127.")));
  if (r.via) { const g = r.via; const onLink = routes(sys).some(x => x.scope === "link" && cidr(x.dst)?.has(g)); if (!onLink || !world(sys, g) || g !== "10.40.0.1") return { ok: false, why: "Destination Host Unreachable", from: selfIps(sys).find(x => !x.startsWith("127.")) }; }
  // Replies must find their way back: the station LAN only knows 10.40.0.0/24.
  const src = (local ? sys.s.net.ifaces[r.dev].addrs.find(a => cidr(a)?.has(ip)) : sys.s.net.ifaces[r.dev].addrs[0])?.split("/")[0];
  if (!src || !cidr("10.40.0.0/24").has(src)) return { ok: false, why: "Destination Host Unreachable", from: src };
  const h = world(sys, ip);
  if (!h) return { ok: false, why: local ? "Destination Host Unreachable" : "timeout", from: src };
  if (!local && !r.via) return { ok: false, why: "Destination Host Unreachable", from: src };
  return { ok: true, rtt: h.rtt, host: h };
}

/* ---------- names ---------- */
export function hostsFile(sys) {
  return sys.vfs.cat("/etc/hosts").split("\n").map(l => l.replace(/#.*/, "").trim().split(/\s+/)).filter(f => f.length > 1).map(([ip, ...names]) => ({ ip, names }));
}
export function resolvConf(sys) {
  const L = sys.vfs.cat("/etc/resolv.conf").split("\n");
  return { servers: L.flatMap(l => /^\s*nameserver\s+(\S+)/.exec(l)?.[1] ?? []), search: L.flatMap(l => /^\s*(?:search|domain)\s+(.+)/.exec(l)?.[1].split(/\s+/) ?? []) };
}
/** Ask DNS. Returns { ip } | { records } | { status: 'NXDOMAIN'|'timeout' }. */
export function dnsQuery(sys, name, type = "A", server) {
  const servers = server ? [server] : resolvConf(sys).servers;
  name = name.replace(/\.$/, "").toLowerCase();
  for (const s of servers) {
    const r = reach(sys, s);
    if (!r.ok || !(r.host?.dns)) continue;
    if (type === "PTR") { const hit = Object.entries(ZONE).find(([, ip]) => ip === name); return hit ? { server: s, records: [hit[0] + "."] } : { server: s, status: "NXDOMAIN" }; }
    if (type !== "A") { const rec = RECORDS[name]?.[type]; return rec ? { server: s, records: rec } : { server: s, status: ZONE[name] ? "NOERROR" : "NXDOMAIN", records: [] }; }
    return ZONE[name] ? { server: s, ip: ZONE[name], records: [ZONE[name]] } : { server: s, status: "NXDOMAIN" };
  }
  return { status: "timeout", server: servers[0] };
}
/** Resolve the way programs do: /etc/hosts first, then DNS with search domains. */
export function lookup(sys, name) {
  if (isIp(name)) return name;
  if (name === "localhost") return "127.0.0.1"; if (name === "_gateway") return sys.s.net.routes.find(r => r.dst === "default")?.via ?? null;
  const h = hostsFile(sys).find(x => x.names.includes(name) && isIp(x.ip));
  if (h) return h.ip;
  const tries = name.includes(".") ? [name] : [...resolvConf(sys).search.map(d => `${name}.${d}`), name];
  for (const t of tries) { const r = dnsQuery(sys, t); if (r.ip) return r.ip; }
  return null;
}

/* ---------- NetworkManager profiles ---------- */
const DIR = "/etc/NetworkManager/system-connections";
export function readKeyfile(text) {
  const o = {}; let s = "";
  for (const l of text.split("\n")) { const m = /^\[(.+)\]$/.exec(l.trim()); if (m) { s = m[1]; o[s] ??= {}; continue; } const i = l.indexOf("="); if (i > 0 && l[0] !== "#") (o[s] ??= {})[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  return o;
}
export const writeKeyfile = o => Object.entries(o).filter(([, v]) => Object.keys(v).length).map(([s, v]) => `[${s}]\n` + Object.entries(v).map(([k, x]) => `${k}=${x}\n`).join("")).join("\n");
/** Saved connections, as the last `nmcli con reload` (or nmcli change) saw them. */
export function profiles(sys) {
  const d = sys.vfs.get(DIR); if (!d) return [];
  return [...d.c.entries()].filter(([k]) => k.endsWith(".nmconnection")).map(([file, n]) => { const k = readKeyfile(n.c); return { file: `${DIR}/${file}`, k, id: k.connection?.id ?? file.replace(/\.nmconnection$/, ""), dev: k.connection?.["interface-name"], uuid: k.connection?.uuid }; });
}
export function saveProfile(sys, p) { sys.vfs.put(p.file, writeKeyfile(p.k), { m: 0o600 }); }
export function newProfile(sys, id, dev) {
  const h = hash(id + dev).toString(16).padStart(8, "0");
  return { file: `${DIR}/${id}.nmconnection`, id, dev, k: { connection: { id, uuid: `${h}-51c0-4b1d-9e37-${h}a1f0`, type: "ethernet", "interface-name": dev }, ipv4: { method: "auto" }, ipv6: { method: "auto" } } };
}
/** Apply a profile to its device. */
export function activate(sys, p) {
  const N = sys.s.net, i = N.ifaces[p.dev];
  if (!i) return { ok: false, msg: `Error: Connection activation failed: No suitable device found for this connection (device ${p.dev ?? "lo"} not available because profile is not compatible with device).` };
  if (i.carrier === false) return { ok: false, msg: `Error: Connection activation failed: The device ${p.dev} has no carrier.` };
  const v4 = p.k.ipv4 ?? {}, addrs = Object.keys(v4).filter(k => /^address\d+$/.test(k)).map(k => v4[k].split(",")[0]);
  const gw = v4.gateway ?? Object.keys(v4).filter(k => /^address\d+$/.test(k)).map(k => v4[k].split(",")[1]).find(Boolean);
  if (v4.method === "manual" && !addrs.length) return { ok: false, msg: "Error: Connection activation failed: ipv4.addresses: this property cannot be empty for 'method=manual'" };
  N.routes = N.routes.filter(r => r.dev !== p.dev);
  i.conn = p.id; i.up = true;
  if (v4.method === "manual") {
    i.addrs = addrs;
    if (gw) N.routes.push({ dst: "default", via: gw, dev: p.dev, proto: "static", metric: 100 });
  } else { // DHCP hands out the station defaults
    i.addrs = [i.lease ?? "10.40.0.112/24"];
    N.routes.push({ dst: "default", via: "10.40.0.1", dev: p.dev, proto: "dhcp", metric: 100 });
  }
  const dns = (v4.dns ?? "").split(";").filter(Boolean), auto = v4.method !== "manual" && !v4["ignore-auto-dns"] ? ["10.40.0.2"] : [];
  sys.vfs.put("/etc/resolv.conf", `# Generated by NetworkManager\nsearch ${v4["dns-search"]?.replace(/;/g, " ").trim() || "kernelpoint.aq"}\n${[...dns, ...auto].map(d => `nameserver ${d}\n`).join("")}`);
  sys.log({ id: "NetworkManager", unit: "NetworkManager.service", msg: `<info>  device (${p.dev}): Activation: successful, device activated.` });
  return { ok: true };
}
export function deactivate(sys, dev) { const N = sys.s.net, i = N.ifaces[dev]; if (!i) return; i.addrs = []; delete i.conn; N.routes = N.routes.filter(r => r.dev !== dev); }

/* ---------- firewalld ---------- */
export const SERVICES = {
  ssh: ["22/tcp"], http: ["80/tcp"], https: ["443/tcp"], dns: ["53/tcp", "53/udp"], cockpit: ["9090/tcp"], "dhcpv6-client": ["546/udp"], mysql: ["3306/tcp"], postgresql: ["5432/tcp"], ntp: ["123/udp"],
  nfs: ["2049/tcp"], samba: ["137/udp", "138/udp", "139/tcp", "445/tcp"], smtp: ["25/tcp"], ftp: ["21/tcp"], "http-alt": ["8080/tcp"], prometheus: ["9090/tcp"], redis: ["6379/tcp"], syslog: ["514/udp"], mountd: ["20048/tcp"], "rpc-bind": ["111/tcp", "111/udp"]
};
export const freshZone = () => ({ services: ["cockpit", "dhcpv6-client", "ssh"], ports: [], rich: [], target: "default" });
export const firewallOn = sys => sys.s.sd.rt["firewalld.service"]?.active === "active";
export function fwAllows(sys, port, proto = "tcp") {
  if (!firewallOn(sys)) return true;
  const z = sys.s.fw.runtime[sys.s.fw.zone] ?? freshZone(), want = `${port}/${proto}`;
  if (z.target === "ACCEPT") return true;
  if (z.rich.some(r => /accept/.test(r) && (r.includes(`port="${port}"`) || Object.entries(SERVICES).some(([n, p]) => r.includes(`service name="${n}"`) && p.includes(want))))) return true;
  return z.services.some(s => SERVICES[s]?.includes(want)) || z.ports.some(p => { const [a, pr] = p.split("/"); if (pr !== proto) return false; const [lo, hi = lo] = a.split("-"); return port >= +lo && port <= +hi; });
}

/**
 * Open a TCP connection. from: 'local' (this machine) or 'outside' (the monitoring host on the station LAN).
 * -> { ok, proc | host } or { why: 'refused' | 'noroute' | 'timeout' }
 */
export function connect(sys, ip, port, from = "local") {
  const mine = ip.startsWith("127.") || selfIps(sys).includes(ip);
  if (mine) {
    if (from === "outside") { if (!Object.entries(sys.s.net.ifaces).some(([d, i]) => d !== "lo" && linkUp(i) && i.addrs.some(a => a.split("/")[0] === ip))) return { why: "timeout" }; if (!fwAllows(sys, port)) return { why: "noroute" }; }
    const l = sys.listeners().find(x => x.port === port && x.proto === "tcp" && (x.addr === "0.0.0.0" || x.addr === "*" || x.addr === ip));
    return l ? { ok: true, proc: l.proc } : { why: "refused" };
  }
  const r = reach(sys, ip);
  if (!r.ok) return { why: r.why === "timeout" ? "timeout" : "noroute", text: r.why };
  return r.host.ports.includes(port) ? { ok: true, host: r.host } : { why: "refused" };
}
