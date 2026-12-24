/** Disks, partitions, filesystems, LVM, swap, mounts and fstab. */
import { FsError } from "./vfs.js";
import { G, K, M, uuid } from "./util.js";

const EXT = 4 * M;
export const B = sys => sys.s.blk;
/** Every block device: { path, name, size, type, kids }. */
export function devices(sys) {
  const b = B(sys), out = [];
  for (const [name, d] of Object.entries(b.disks)) {
    const disk = { path: "/dev/" + name, name, size: d.size, type: d.type ?? "disk", maj: `${d.maj}:${d.min}`, parent: null };
    out.push(disk);
    for (const p of d.parts) out.push({ path: `/dev/${name}${p.n}`, name: `${name}${p.n}`, size: p.size, type: "part", maj: `${d.maj}:${d.min + p.n}`, parent: disk.path });
  }
  for (const [vg, v] of Object.entries(b.vg)) for (const [lv, l] of Object.entries(v.lvs)) {
    const on = Object.keys(b.pv).filter(d => b.pv[d].vg === vg);
    out.push({ path: lvPath(vg, lv), name: lvPath(vg, lv).slice(12), size: l.size, type: "lvm", maj: `253:${l.min}`, parents: l.on?.length ? l.on : on.slice(0, 1), vg, lv });
  }
  return out;
}
export const device = (sys, path) => devices(sys).find(d => d.path === path) ?? null;
export const lvPath = (vg, lv) => `/dev/mapper/${vg.replace(/-/g, "--")}-${lv.replace(/-/g, "--")}`;

/** Turn /dev/x, /dev/vg/lv, UUID= or LABEL= into the canonical device path, or null. */
export function canon(sys, spec) {
  const m = /^(UUID|LABEL)="?([^"]*)"?$/.exec(spec);
  if (m) return Object.entries(B(sys).fs).find(([, f]) => f[m[1].toLowerCase()] === m[2])?.[0] ?? null;
  const n = sys.vfs.get(spec);
  return n?.t === "b" ? n.dev : n?.t === "f" && B(sys).fs[spec] ? spec : null;
}

/** Keep /dev in step with the disk tables. */
export function syncDev(sys) {
  const v = sys.vfs, dev = v.dirs("/dev"), want = new Map(devices(sys).map(d => [d.path, d]));
  const drop = (dir, base) => { for (const [k, n] of [...dir.c]) if (n.t === "b" && !want.has(n.dev)) dir.c.delete(k); else if (n.t === "d" && base) { for (const [q, l] of [...n.c]) if (l.t === "l" && l.vg) n.c.delete(q); if (!n.c.size && n.vg) dir.c.delete(k); } };
  drop(dev, true); drop(v.dirs("/dev/mapper"));
  for (const d of want.values()) {
    const dir = v.dirs(d.path.slice(0, d.path.lastIndexOf("/"))), name = d.path.slice(d.path.lastIndexOf("/") + 1);
    if (!dir.c.has(name)) dir.c.set(name, v.make("b", { m: 0o660, g: sys.group("disk")?.gid ?? 6, dev: d.path, maj: d.maj, se: "fixed_disk_device_t" }));
    if (d.vg) { const vd = v.dirs("/dev/" + d.vg); vd.vg = true; vd.c.set(d.lv, v.make("l", { to: "../mapper/" + name, vg: true })); }
  }
  const ids = v.dirs("/dev/disk/by-uuid"); ids.c.clear(); for (const [d, f] of Object.entries(B(sys).fs)) if (want.has(d) && f.uuid) ids.c.set(f.uuid, v.make("l", { to: "../../" + d.slice(5) }));
}
export function addDisk(sys, name, size, o = {}) {
  const min = Object.keys(B(sys).disks).length * 16;
  B(sys).disks[name] = { size, maj: 252, min, label: null, parts: [], ...o };
  syncDev(sys);
}

/* ---------- partitions ---------- */
export const free = d => { const end = Math.max(M, ...d.parts.map(p => p.start + p.size)); return { start: end, size: Math.max(0, d.size - end - (d.label === "gpt" ? M : 0)) }; };
/** Unused stretches of a disk, in order. */
export function gaps(d) {
  const end = d.size - (d.label === "gpt" ? 17 * K : 0), out = []; let at = M;
  for (const p of [...d.parts].sort((a, b) => a.start - b.start)) { if (p.start - at >= M) out.push({ start: at, size: p.start - at }); at = Math.max(at, p.start + p.size); }
  if (end - at >= M) out.push({ start: at, size: end - at }); return out;
}
/** Replace a disk's partition table. Data survives only where a partition keeps its first sector. */
export function setTable(sys, disk, label, parts) {
  const b = B(sys), d = b.disks[disk], gone = new Map(); for (const p of d.parts) gone.set(p.start, [`/dev/${disk}${p.n}`, b.fs[`/dev/${disk}${p.n}`], b.pv[`/dev/${disk}${p.n}`]]);
  for (const [dev] of gone.values()) { delete b.fs[dev]; delete b.pv[dev]; } delete b.fs["/dev/" + disk]; d.label = label; d.parts = parts.slice().sort((x, y) => x.n - y.n);
  for (const p of d.parts) { const old = gone.get(p.start), dev = `/dev/${disk}${p.n}`; if (old?.[1]) b.fs[dev] = old[1]; if (old?.[2]) b.pv[dev] = old[2]; } syncDev(sys);
}
export function addPart(sys, disk, { size, type = "Linux filesystem", n } = {}) {
  const d = B(sys).disks[disk], f = free(d);
  n ??= [1, 2, 3, 4, 5, 6, 7, 8].find(i => !d.parts.some(p => p.n === i));
  const p = { n, start: f.start, size: Math.min(size ?? f.size, f.size), type };
  d.parts.push(p); d.parts.sort((a, b) => a.n - b.n); syncDev(sys); return p;
}
export function dropPart(sys, disk, n) { const d = B(sys).disks[disk]; d.parts = d.parts.filter(p => p.n !== n); delete B(sys).fs[`/dev/${disk}${n}`]; delete B(sys).pv[`/dev/${disk}${n}`]; syncDev(sys); }
/** In use = mounted, swapped on, or an LVM member. */
export function inUse(sys, path) {
  if (sys.vfs.mounts.some(m => m.dev === path)) return "mounted";
  if (B(sys).swaps.includes(path)) return "swap";
  if (B(sys).pv[path]) return "lvm";
  if (B(sys).disks[path.slice(5)]?.parts.length) return "partitioned";
  return null;
}

/* ---------- filesystems ---------- */
export function mkfs(sys, dev, type, label = "") {
  const size = device(sys, dev)?.size ?? sys.vfs.size(sys.vfs.get(dev));
  const f = { type, uuid: uuid(dev + type + sys.s.seed + sys.now), label, size, base: 0 };
  if (type !== "swap") {
    f.base = type === "xfs" ? Math.round(32 * M + size * 0.007) : Math.round(size * 0.026) + 24 * K;
    f.root = sys.vfs.make("d", { se: "unlabeled_t" });
    if (type.startsWith("ext")) f.root.c.set("lost+found", sys.vfs.make("d", { m: 0o700, se: "unlabeled_t" }));
  }
  B(sys).fs[dev] = f; if (device(sys, dev)) syncDev(sys); return f;
}
/** Grow or shrink the filesystem to match its device. */
export function growFs(sys, dev) { const f = B(sys).fs[dev], d = device(sys, dev); if (!f || !d) return false; const was = f.size; f.size = d.size; if (f.type === "xfs") f.base = Math.max(f.base, Math.round(32 * M + f.size * 0.007)); return f.size !== was; }

/* ---------- mounting ---------- */
export function fstab(sys) {
  return sys.vfs.cat("/etc/fstab").split("\n").map((l, i) => ({ ln: i + 1, raw: l, f: l.replace(/^\s*#.*/, "").trim().split(/\s+/) })).filter(x => x.f[0])
    .map(({ ln, raw, f }) => ({ ln, raw, spec: f[0], dir: f[1], type: f[2], opts: (f[3] ?? "defaults").split(","), ok: f.length >= 3 }));
}
const RW = ["rw", "relatime"];
/** Returns null on success or an error string without the "mount: " prefix. */
export function mount(sys, spec, dir, { type, opts = [] } = {}) {
  let w; try { w = sys.vfs.walk(dir); } catch (e) { if (e instanceof FsError) return `${dir}: mount point does not exist.`; throw e; }
  if (w.node.t !== "d") return `${dir}: mount point is not a directory.`;
  const real = opts.filter(o => !["defaults", "auto", "noauto", "nofail", "_netdev", "user"].includes(o)), all = [...(real.includes("ro") ? ["ro", "relatime"] : RW), "seclabel", ...real.filter(o => o !== "ro" && o !== "rw")];
  if (type === "tmpfs" || spec === "tmpfs") {
    const size = /size=(\d+)([kmg%])?/i.exec(opts.join(","));
    sys.vfs.mounts.push({ dev: "tmpfs", at: w.path, type: "tmpfs", opts: all, on: w.node, root: sys.vfs.make("d", { m: 0o1777, se: "tmp_t" }), size: size ? +size[1] * ({ k: K, m: M, g: G }[size[2]?.toLowerCase()] ?? 1) : sys.s.hw.mem / 2 }); return null;
  }
  const dev = canon(sys, spec);
  if (!dev) return /^UUID=|^LABEL=/.test(spec) ? `${dir}: can't find ${spec}.` : `${dir}: special device ${spec} does not exist.`;
  const f = B(sys).fs[dev];
  if (!f || !f.root || B(sys).pv[dev]) return `${dir}: ${B(sys).pv[dev] ? "unknown filesystem type 'LVM2_member'" : f?.type === "swap" ? "unknown filesystem type 'swap'" : `wrong fs type, bad option, bad superblock on ${dev}, missing codepage or helper program, or other error`}.`;
  if (type && type !== "auto" && type !== f.type) return sys.s.fstypes.includes(type) ? `${dir}: wrong fs type, bad option, bad superblock on ${dev}, missing codepage or helper program, or other error.` : `${dir}: unknown filesystem type '${type}'.`;
  if (sys.vfs.mounts.some(m => m.dev === dev && m.at === w.path)) return `${dir}: ${dev} already mounted on ${w.path}.`;
  if (f.broken) return `${dir}: mount(2) system call failed: Structure needs cleaning.`;
  sys.vfs.mounts.push({ dev, at: w.path, type: f.type, opts: all, on: w.node, root: f.root });
  sys.log({ id: "kernel", msg: `${f.type.toUpperCase()} (${dev.split("/").pop()}): Mounting Filesystem`, to: "kern" });
  return null;
}
/** Who keeps this mount busy? */
export function users(sys, m) {
  const under = p => p === m.at || p?.startsWith(m.at === "/" ? "/" : m.at + "/");
  return sys.s.procs.filter(p => under(p.cwd) || p.holds?.some(under));
}
export function umount(sys, what) {
  const dev = canon(sys, what), at = sys.vfs.find(what)?.path;
  const i = sys.vfs.mounts.findLastIndex(m => m.at === at || (dev && m.dev === dev));
  if (i < 0) return { code: 32, msg: `${what}: not mounted.` };
  const m = sys.vfs.mounts[i];
  if (i === 0 || users(sys, m).length || sys.vfs.mounts.some(x => x !== m && x.at.startsWith(m.at + "/")) || sys.s.blk.swaps.some(s => s.startsWith(m.at + "/"))) return { code: 32, msg: `${m.at}: target is busy.` };
  sys.vfs.mounts.splice(i, 1); return { code: 0 };
}

/* ---------- LVM ---------- */
export const extOf = (sys, vg) => B(sys).vg[vg]?.ext ?? EXT;
export const vgInfo = (sys, name) => {
  const b = B(sys), v = b.vg[name], ext = v.ext ?? EXT, pvs = Object.entries(b.pv).filter(([, p]) => p.vg === name);
  const size = pvs.reduce((a, [, p]) => a + Math.floor((p.size - M) / ext) * ext, 0), used = Object.values(v.lvs).reduce((a, l) => a + l.size, 0);
  return { name, size, used, free: size - used, ext, pvs: pvs.map(p => p[0]), lvs: v.lvs };
};
export const pvFree = (sys, dev) => { // allocate volumes to PVs in order
  const p = B(sys).pv[dev]; if (!p.vg) return p.size;
  const i = vgInfo(sys, p.vg); let left = i.used;
  for (const d of i.pvs) { const s = Math.floor((B(sys).pv[d].size - M) / i.ext) * i.ext, u = Math.min(s, left); left -= u; if (d === dev) return s - u; }
  return 0;
};
export const roundExt = (n, ext = EXT) => Math.ceil(n / ext) * ext;
export const EXTENT = EXT;
/** Accept vg/lv, /dev/vg/lv or /dev/mapper/vg-lv. */
export function findLv(sys, s) {
  const d = devices(sys).filter(x => x.type === "lvm");
  return d.find(x => x.path === s || s === `/dev/${x.vg}/${x.lv}` || s === `${x.vg}/${x.lv}`) ?? null;
}
export function addLv(sys, vg, lv, size) {
  const min = Math.max(-1, ...Object.values(B(sys).vg).flatMap(v => Object.values(v.lvs).map(l => l.min))) + 1;
  B(sys).vg[vg].lvs[lv] = { size, min }; syncDev(sys); return lvPath(vg, lv);
}
