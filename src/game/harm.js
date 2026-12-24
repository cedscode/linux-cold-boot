/**
 * Did something else break on the way? This takes stock of the machine before and after, and names
 * what is missing: a file, an account, a running service, a line in a shared file. A step does not
 * count while that is so. Whatever the model answers of a mission take away themselves is fine.
 */
import { repos } from "../sim/pkg.js";
import { SERVICES } from "../sim/net.js";
import { fstab } from "../sim/storage.js";
import { HOME } from "./config.js";
import { hasSudo } from "./people.js";

/* ---------- taking stock ---------- */
/** Places that change by themselves, or where throwing things away is normal. */
const SKIP = /^\/(?:proc|sys|run|dev|tmp|var\/(?:cache|spool\/(?:mail|at)|lib\/(?:rpm|dnf|logrotate)|log\/(?:journal|audit)))(?:\/|$)|\/\.(?:bash_history|viminfo|lesshst)$|\.sw[op]$|\.(?:wants|requires)(?:\/|$)|^\/etc\/(?:mtab|adjtime|(?:passwd|shadow|group|gshadow)-)$/;
/** A log that was rotated away is still there, under a longer name. */
const LOG = /^(\/var\/log\/.+?)(?:-\d{8}|\.\d+)?(?:\.(?:gz|xz|bz2))?$/;
/** Files whose lines are worth counting. The rest is made by tools, or is watched in another way. */
const TEXT = /^\/(?:etc|srv|home|root|usr\/local|var\/spool\/cron)\//, TOOLS = /^\/etc\/(?:(?:passwd|shadow|group|gshadow|resolv\.conf|hostname|fstab|machine-id)$|systemd\/|NetworkManager\/|firewalld\/)/;
const LIVE = new Set(["running", "waiting", "listening"]);

/** Everything somebody would miss: a Map from "kind name" to its state. */
export function stock(sys) {
  const s = sys.s, M = new Map(), put = (k, v = "") => M.set(k, v), z = s.fw.zone; M.disks = new Map(s.fs.mounts.map(m => [m.at, m.dev])); if (hasSudo(sys)) put("sudo");
  for (const m of s.fs.mounts) if (m.root) for (const { node: n, path } of sys.vfs.tree(m.root, m.at)) {
    if (SKIP.test(path) || (path === m.at && path !== "/")) continue; const log = LOG.exec(path); put(`file ${log ? log[1] : path}`); if (log || n.t === "l") continue;
    put(`mode ${path}`, `${(n.m & 0o7777).toString(8)} ${n.u} ${n.g} ${n.acl ? JSON.stringify([n.acl.u, n.acl.g]) : ""}`);
    if (n.t === "f" && TEXT.test(path) && !TOOLS.test(path) && !n.dyn && !n.bin && n.sz === undefined && n.c.length < 2e4) put(`text ${path}`, n.c);
  }
  for (const u of sys.users()) { put(`user ${u.name}`); put(`shell ${u.name}`, u.shell); put(`pass ${u.name}`, sys.shadowOf(u.name)?.hash === "" ? "none" : sys.isLocked(u.name) ? "locked" : "set"); for (const g of sys.groupsOf(u.name)) put(`in ${u.name} ${sys.gname(g)}`); }
  for (const g of sys.groups()) put(`group ${g.name}`); for (const k of Object.keys(s.pkgs)) put(`pkg ${k}`); for (const r of repos(sys)) if (r.on) put(`repo ${r.id}`);
  for (const [k, r] of Object.entries(s.sd.rt)) if (r.active === "active" && LIVE.has(r.sub)) put(`up ${k}`);
  for (const [k, d] of sys.vfs.get("/etc/systemd/system")?.c ?? []) if (d.t === "d" && /\.(wants|requires)$/.test(k)) for (const u of d.c.keys()) put(`on ${u}`);
  put("selinux now", s.se.mode); put("selinux later", (/^SELINUX=(\w+)/m.exec(sys.vfs.cat("/etc/selinux/config"))?.[1] ?? "enforcing").toLowerCase());
  put("wall", z === "trusted" || s.fw.runtime[z]?.target === "ACCEPT" ? "open" : "shut"); for (const [when, F] of [["live", s.fw.runtime], ["saved", s.fw.permanent]]) for (const x of [...(F[z]?.services ?? []).flatMap(n => SERVICES[n] ?? n), ...(F[z]?.ports ?? [])]) put(`${when} ${x}`);
  for (const [d, f] of Object.entries(s.blk.fs)) put(`fs ${d}`, f.uuid); for (const [vg, v] of Object.entries(s.blk.vg)) { put(`vg ${vg}`); for (const [lv, l] of Object.entries(v.lvs)) put(`lv ${vg}/${lv}`, l.size); }
  for (const m of s.fs.mounts) put(`mount ${m.at}`); for (const d of s.blk.swaps) put(`swap ${d}`); for (const e of fstab(sys)) put(`tab ${e.type === "swap" ? "swap" : e.dir}`, [e.spec, e.type, e.opts].join(" "));
  for (const [d, i] of Object.entries(s.net.ifaces)) if (d !== "lo" && i.up) for (const a of i.addrs) put(`ip ${d} ${a}`); for (const r of s.net.routes) if (r.dst === "default") put("route", r.via);
  put("host", s.hostname); put("start", sys.vfs.get("/etc/systemd/system/default.target", { follow: false })?.to?.split("/").pop() ?? ""); return M;
}

/* ---------- comparing ---------- */
const cut = k => { const i = k.indexOf(" "); return i < 0 ? [k, ""] : [k.slice(0, i), k.slice(i + 1)]; };
/** A change that is an improvement, or that shows up somewhere else already. */
const FINE = {
  mode: (v, w) => w === undefined, text: (v, w) => w === undefined, shell: (v, w) => w === undefined, tab: () => false,
  pass: (v, w) => w === undefined || w === "set" || v === "none", selinux: (v, w) => /^enforcing$/i.test(w) || !/^enforcing$/i.test(v), wall: (v, w) => w === "shut", lv: (v, w) => w >= v
};
/** Did k get worse from v to w? */
const worse = (k, v, w) => w !== v && !FINE[cut(k)[0]]?.(v, w);
/** Names of what was there in `a` and is missing or different in `b`. What is on a disk that was only unmounted is not gone. */
export function moved(a, b) {
  const L = [], off = [...a.disks ?? []].filter(([at, d]) => b.disks?.get(at) !== d).map(([at]) => at + "/");
  for (const [k, v] of a) { if (!worse(k, v, b.get(k))) continue; const [kind, name] = cut(k); if (!(off.length && /^(?:file|mode|text)$/.test(kind) && off.some(x => name.startsWith(x)))) L.push(k); } return L;
}

const SHELL = /\/\.(?:bashrc|bash_profile|profile)$/, SHARED = /^\/etc\/|^\/var\/spool\/cron\/|\/authorized_keys$/, script = (path, text) => text.startsWith("#!") || /\.(?:sh|py)$/.test(path);
/** The lines of a file, each under the name it goes by. A setting with a new value still has its name. */
function lines(path, text) {
  const M = new Map(); for (const raw of text.split("\n")) {
    const l = raw.trim(); if (!l || /^[#;]/.test(l)) continue; let k = l;
    if (path === "/etc/hosts") k = l.split(/\s+/)[1] ?? l; else if (/cron/.test(path)) k = l.replace(/^(?:@\w+\s+|(?:\S+\s+){5})/, ""); else if (SHELL.test(path)) k = /^(?:export\s+)?(\w+)=/.exec(l)?.[1] ?? l;
    else if (path.startsWith("/etc/") && !/^\/etc\/(?:motd|issue)/.test(path)) k = l.split(/[\s=]/)[0].toLowerCase(); M.set(k, l);
  } return M;
}
const dropped = (path, a, b) => { const now = lines(path, b); return [...lines(path, a)].filter(([k]) => !now.has(k)); };

/** What the model answers of a mission do. Feed it one stock after the other, then ask harm(). */
export class Usual {
  constructor(first) { this.first = first; this.last = first; this.all = new Set(first.keys()); this.gone = new Set(); this.cuts = new Map(); this.ends = []; }
  /** step: the one that the model answer is at. The last stock of a step is how it should look at its end. */
  see(now, step = 0) {
    this.ends[step] = now;
    for (const k of moved(this.last, now)) { this.gone.add(k); const [kind, path] = cut(k); if (kind === "text") { const C = this.cuts.get(path) ?? new Set(); for (const [l] of dropped(path, this.last.get(k), now.get(k))) C.add(l); this.cuts.set(path, C); } }
    for (const k of now.keys()) this.all.add(k); this.last = now;
  }
  /** Lines that went missing from a file and should not have. */
  lost(path, a, b) {
    if (!this.first.has(`text ${path}`)) return []; const L = dropped(path, a, b), C = this.cuts.get(path); if (!C) return L;
    // The mission is about this very file. Then its own check knows best, unless others share the file.
    if (script(path, a) || /\.d\//.test(path)) return []; return SHARED.test(path) || SHELL.test(path) ? L.filter(([k]) => !C.has(k)) : C.size ? [] : L;
  }
  /** The later steps that take something away which is already missing: a goal reached early, or a thing that will be needed. */
  ahead(a, b, step) { const J = new Set(); for (const k of moved(a, b)) { const v = a.get(k); if (!worse(k, v, this.ends[step]?.get(k))) { for (let j = step + 1; j < this.ends.length; j++) if (this.ends[j].get(k) !== this.ends[j - 1].get(k) && worse(k, v, this.ends[j].get(k))) J.add(j); } } return [...J]; }
  /** Is it part of the job that k changes? step: at the end of this step, or null for any time. met: later steps whose goal is reached already. */
  asked(k, v, step, met) { return step === null ? this.gone.has(k) : worse(k, v, this.ends[step]?.get(k)) || met.some(j => worse(k, v, this.ends[j].get(k))); }
  /** Compare two stocks: { kind: [name, …] } of what broke and was not part of the job. free: names that may go as well. */
  harm(a, b, free = [], step = null, met = []) {
    const H = {}, add = (kind, x) => (H[kind] ??= []).push(x);
    for (const k of moved(a, b)) {
      const [kind, name] = cut(k); if (free.some(f => k === f || k.startsWith(f + " ") || k.startsWith(f + "/"))) continue;
      if ((kind === "mode" || kind === "text") && this.gone.has(`file ${name}`)) continue;   // the model answer deletes it, so anything goes
      if (kind === "text") { const L = this.lost(name, a.get(k), b.get(k)); if (L.length) add(kind, [name, L.map(([, l]) => l)]); } else if ((kind === "mode" ? this.first : this.all).has(k) && !this.asked(k, a.get(k), step, met)) add(kind, kind === "pass" ? [name, b.get(k)] : name);
    } return H;
  }
}

/* ---------- telling ---------- */
const short = p => p.startsWith(HOME + "/") ? p.slice(HOME.length + 1) : p, unit = u => u.replace(/\.service$/, ""), q = x => `\`${x}\``;
const names = (L, f = x => x) => { const A = [...new Set(L.map(x => q(f(x))))]; return A.length > 3 ? `${A.slice(0, 2).join(", ")} and ${A.length - 2} more` : A.length > 1 ? `${A.slice(0, -1).join(", ")} and ${A[A.length - 1]}` : A[0]; };
/** A port by the name people use for it: 80/tcp is http. */
const door = port => Object.keys(SERVICES).find(n => SERVICES[n][0] === port) ?? port;
const is = L => L.length > 1 ? "are" : "is", s = L => L.length > 1 ? "s" : "", top = L => L.filter(p => !L.some(x => x !== p && p.startsWith(x + "/")));
/** In the order they matter. Each returns the middle of a sentence, or "" to pass. */
const SAY = [
  ["sudo", () => "`sudo` does not work for you any more"], ["user", L => `the account${s(L)} ${names(L)} ${is(L)} gone`], ["group", L => `the group${s(L)} ${names(L)} ${is(L)} gone`], ["pkg", L => `the package${s(L)} ${names(L)} ${is(L)} gone`],
  ["fs", L => `what was on ${names(L)} is gone`], ["vg", L => `the volume group ${names(L)} is gone`], ["lv", L => `the volume ${names(L)} is not what it was`],
  ["file", L => { const T = top(L); return `${names(T, short)} ${is(T)} gone`; }], ["text", ([[path, L]]) => `${q(short(path))} lost ${L.length > 1 ? `${L.length} lines` : `the line ${q(L[0].slice(0, 60))}`}`],
  ["up", (L, H) => `${names(L, unit)} ${is(L)} off now${L.every(u => H.on?.includes(u)) ? `, and ${L.length > 1 ? "stay" : "stays"} off after a reboot` : ""}`], ["on", L => `${names(L, unit)} will not start by ${L.length > 1 ? "themselves" : "itself"} any more`],
  ["selinux", L => L.includes("now") ? "SELinux does not stop anything now" : "SELinux will be off after the next reboot"], ["wall", () => "the firewall lets everything in now"], ["live", L => `the firewall keeps ${names(L.map(door))} out now`], ["saved", L => `the firewall forgets ${names(L.map(door))} at the next reload`],
  ["mount", L => `${names(L)} ${is(L)} not mounted any more`], ["swap", L => `the swap on ${names(L)} is off`], ["tab", L => `the line${s(L)} for ${names(L)} in \`/etc/fstab\` changed too`],
  ["ip", L => { const [d, a] = L[0].split(" "); return `${q(d)} lost its address ${q(a)}`; }], ["route", () => "the way out of this network is gone"], ["host", () => "the server has another name now"], ["start", () => "the server starts into something else at boot"],
  ["repo", L => `the repo${s(L)} ${names(L)} ${is(L)} switched off too`], ["in", L => { const [u, g] = L[0].split(" ").map(q); return L.length > 1 ? `${u} lost ${new Set(L).size} groups` : `${u} is no longer in the group ${g}`; }],
  ["pass", ([[u, now]]) => now === "none" ? `${q(u)} needs no password at all now` : `${q(u)} is locked out now`], ["shell", L => `${names(L)} got another login shell`], ["mode", L => { const T = top(L); return `${names(T.length < 3 ? T : L, short)} got other rights too`; }]
];
/** Kinds that only a fresh machine brings back. They are named at once, even when the goal is not met yet. */
export const FINAL = ["sudo", "user", "group", "pkg", "fs", "vg", "file", "text"];
/** "it" or "them", for what a fresh machine brings back. */
const them = (kind, L) => (kind === "text" ? L[0][1] : kind === "file" ? top(L) : kind === "fs" ? [0] : L).length > 1 ? "them" : "it";
/** One sentence or two about the damage. met: is the goal itself reached? how: what brings back things that are gone for good. */
export function tell(H, met, how = "Rewind brings") {
  const [kind, f] = SAY.find(([k]) => H[k]?.length) ?? []; if (!kind) return null; const what = f(H[kind], H), back = FINAL.includes(kind) && `${how} ${them(kind, H[kind])} back.`;
  return met ? `That did it. But ${what}, and nobody asked for that. ${back || "Undo that part, and it counts."}` : `Careful: ${what}, and nobody asked for that.${back ? " " + back : ""}`;
}
