/**
 * In-memory Linux filesystem: inodes, permissions, ACLs, links, mounts.
 * Every inode is plain data, so a whole machine can be copied with structuredClone.
 *
 * inode: { t: 'd'|'f'|'l'|'c'|'b'|'s', ino, m: mode bits, u: uid, g: gid, mt: mtime, se: SELinux type,
 *          c: Map (dir) | string (file), to: link target, sz: pretend size, dyn: generated content,
 *          x: name of the simulated program, acl, dacl: default acl, attr: 'i'|'a', bin: archive payload }
 */
export const ERR = {
  ENOENT: "No such file or directory", EACCES: "Permission denied", EEXIST: "File exists", ENOTDIR: "Not a directory",
  EISDIR: "Is a directory", ENOTEMPTY: "Directory not empty", EPERM: "Operation not permitted", ENOSPC: "No space left on device",
  EROFS: "Read-only file system", ELOOP: "Too many levels of symbolic links", EBUSY: "Device or resource busy", EINVAL: "Invalid argument"
};
export class FsError extends Error {
  constructor(code, path) { super(ERR[code]); this.code = code; this.path = path; }
}

export function joinPath(cwd, p) {
  const out = [];
  for (const x of (p.startsWith("/") ? p : cwd + "/" + p).split("/")) {
    if (!x || x === ".") continue;
    if (x === "..") out.pop(); else out.push(x);
  }
  return "/" + out.join("/");
}
export const dirname = p => { const q = p.replace(/\/+$/, ""); const i = q.lastIndexOf("/"); return i < 0 ? "." : i === 0 ? "/" : q.slice(0, i); };
export const basename = p => { const q = p.replace(/\/+$/, ""); return q === "" ? "/" : q.slice(q.lastIndexOf("/") + 1); };
const enc = new TextEncoder();
export const bytes = s => enc.encode(s).length;

export class VFS {
  constructor(sys) { this.sys = sys; }
  get fs() { return this.sys.s.fs; }

  /* ---------- inodes ---------- */
  make(t, o = {}) {
    const n = { t, ino: this.fs.next++, m: t === "d" ? 0o755 : t === "l" ? 0o777 : 0o644, u: 0, g: 0, mt: this.sys.now, n: 1, se: "default_t", ...o };
    if (t === "d" && !n.c) n.c = new Map();
    if (t === "f" && n.c === undefined) n.c = "";
    return n;
  }
  size(n) {
    if (n.t === "f") return n.dyn ? 0 : n.sz ?? bytes(n.c);
    if (n.t === "l") return n.to.length;
    if (n.t === "d") { let s = 6; for (const k of n.c.keys()) s += k.length + 8; return s > 180 ? 4096 : s; }
    return 0;
  }
  blocks(n) { return n.t === "f" && !n.dyn ? Math.ceil(this.size(n) / 4096) * 4096 : 0; }
  links(n) { if (n.t !== "d") return n.n; let c = 2; for (const k of n.c.values()) if (k.t === "d") c++; return c; }

  /* ---------- mounts ---------- */
  get mounts() { return this.fs.mounts; }
  crossing(node) { for (let i = this.mounts.length - 1; i > 0; i--) if (this.mounts[i].on === node) return this.mounts[i]; return null; }
  rootMount() { return this.mounts[0]; }

  /* ---------- permission checks ---------- */
  can(n, cred, w) {
    if (!cred || cred.uid === 0) return w === "x" && n.t === "f" ? (n.m & 0o111) !== 0 : true;
    const bit = { r: 4, w: 2, x: 1 }[w];
    if (n.u === cred.uid) return ((n.m >> 6) & bit) !== 0;
    if (n.acl) {
      const a = n.acl, mask = (n.m >> 3) & 7;
      if (a.u[cred.uid] !== undefined) return (a.u[cred.uid] & mask & bit) !== 0;
      let hit = false;
      if (cred.groups.includes(n.g)) { hit = true; if (a.own & mask & bit) return true; }
      for (const g of Object.keys(a.g)) if (cred.groups.includes(+g)) { hit = true; if (a.g[g] & mask & bit) return true; }
      return hit ? false : (n.m & bit) !== 0;
    }
    if (cred.groups.includes(n.g)) return ((n.m >> 3) & bit) !== 0;
    return (n.m & bit) !== 0;
  }
  /** May this user add or remove names inside `dir`? `victim` applies the sticky-bit rule. */
  guardDir(dir, cred, path, victim) {
    if (dir.attr?.includes("i") || victim?.attr?.includes("i") || victim?.attr?.includes("a")) throw new FsError("EPERM", path);
    if (!this.can(dir, cred, "w") || !this.can(dir, cred, "x")) throw new FsError("EACCES", path);
    if (victim && cred && cred.uid !== 0 && dir.m & 0o1000 && victim.u !== cred.uid && dir.u !== cred.uid) throw new FsError("EPERM", path);
  }
  guardMount(mnt, path) { if (mnt.opts.includes("ro")) throw new FsError("EROFS", path); }

  /* ---------- lookup ---------- */
  /** Resolve a path. o: { cwd, cred, follow } -> { node, dir, name, path, mnt } */
  walk(path, o = {}, depth = 0) {
    const { cwd = "/", cred = null, follow = true } = o;
    if (path === "") throw new FsError("ENOENT", path);
    const parts = (path.startsWith("/") ? path : cwd + "/" + path).split("/").filter(x => x && x !== ".");
    const st = [{ node: this.rootMount().root, name: "", mnt: this.rootMount() }];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], cur = st[st.length - 1];
      if (cur.node.t !== "d") throw new FsError("ENOTDIR", path);
      if (!this.can(cur.node, cred, "x")) throw new FsError("EACCES", path);
      if (p === "..") { if (st.length > 1) st.pop(); continue; }
      let child = cur.node.c.get(p), mnt = cur.mnt;
      if (!child) throw new FsError("ENOENT", path);
      const m = child.t === "d" && this.crossing(child);
      if (m) { child = m.root; mnt = m; }
      if (child.t === "l" && (i < parts.length - 1 || follow || path.endsWith("/"))) {
        if (depth > 20) throw new FsError("ELOOP", path);
        const base = "/" + st.slice(1).map(s => s.name).join("/");
        const rest = parts.slice(i + 1).join("/");
        return this.walk((child.to.startsWith("/") ? child.to : base + "/" + child.to) + (rest ? "/" + rest : ""), { ...o, cwd: "/" }, depth + 1);
      }
      st.push({ node: child, name: p, mnt });
    }
    const top = st[st.length - 1];
    return { node: top.node, dir: st.length > 1 ? st[st.length - 2].node : top.node, name: top.name, mnt: top.mnt, path: "/" + st.slice(1).map(s => s.name).join("/") };
  }
  /** Resolve the directory that holds `path`, for creating or removing a name. */
  parent(path, o = {}) {
    const abs = path.startsWith("/") ? path : (o.cwd || "/") + "/" + path;
    const name = basename(abs);
    if (name === "." || name === "..") throw new FsError("EINVAL", path);
    const w = this.walk(dirname(abs), { ...o, follow: true });
    if (w.node.t !== "d") throw new FsError("ENOTDIR", path);
    return { dir: w.node, name, mnt: w.mnt, path: (w.path === "/" ? "" : w.path) + "/" + name };
  }
  find(path, o) { try { return this.walk(path, o); } catch (e) { if (e instanceof FsError) return null; throw e; } }
  get(path, o) { return this.find(path, o)?.node ?? null; }
  has(path, o) { return !!this.find(path, o); }
  isDir(path, o) { return this.get(path, o)?.t === "d"; }

  /* ---------- read / write ---------- */
  text(n) { return n.dyn ? this.sys.generate(n.dyn) : n.c ?? ""; }
  read(path, o = {}) {
    const { node } = this.walk(path, o);
    if (node.t === "d") throw new FsError("EISDIR", path);
    if (!this.can(node, o.cred, "r")) throw new FsError("EACCES", path);
    if (node.t === "c") return "";
    return this.text(node);
  }
  /** Read without permission checks, or `alt` when missing. */
  cat(path, alt = "") { const n = this.get(path); return n && n.t === "f" ? this.text(n) : alt; }

  space(mnt, need, path) { if (need > 0 && this.sys.freeSpace(mnt) < need) throw new FsError("ENOSPC", path); }

  write(path, data, o = {}) {
    let w;
    try { w = this.walk(path, o); } catch (e) { if (e.code !== "ENOENT") throw e; return this.create(path, data, o); }
    const n = w.node;
    if (n.t === "d") throw new FsError("EISDIR", path);
    if (n.attr?.includes("i") || (n.attr?.includes("a") && !o.append)) throw new FsError("EPERM", path);
    if (!this.can(n, o.cred, "w")) throw new FsError("EACCES", path);
    if (n.t !== "f") { if (w.name === "full" && data) throw new FsError("ENOSPC", path); return n; }
    if (n.dyn) { this.sys.accept(n.dyn, data); return n; }
    this.guardMount(w.mnt, path);
    if (o.append) {
      this.space(w.mnt, bytes(data), path);
      if (n.sz !== undefined) n.sz += bytes(data);
      n.c += data;
    } else {
      this.space(w.mnt, bytes(data) - this.size(n), path);
      n.c = data; delete n.sz; delete n.bin; delete n.x;
    }
    n.mt = this.sys.now;
    return n;
  }
  create(path, data = "", o = {}) {
    const p = this.parent(path, o);
    if (p.dir.c.has(p.name)) {
      const l = p.dir.c.get(p.name);
      if (l.t === "l") return this.create(l.to.startsWith("/") ? l.to : dirname(p.path) + "/" + l.to, data, { ...o, cwd: "/" });
      throw new FsError("EEXIST", path);
    }
    this.guardMount(p.mnt, path);
    this.guardDir(p.dir, o.cred, path);
    this.space(p.mnt, bytes(data), path);
    return this.attach(p, this.make("f", { c: data }), o, 0o666);
  }
  /** Put a fresh inode into its directory with the right owner, mode, label and inherited ACL. */
  attach(p, n, o, base) {
    n.m = (o.mode ?? base) & ~(o.umask ?? 0o022);
    n.u = o.cred?.uid ?? 0;
    n.g = p.dir.m & 0o2000 ? p.dir.g : o.cred?.gid ?? 0;
    if (p.dir.m & 0o2000 && n.t === "d") n.m |= 0o2000;
    n.se = o.se ?? (o.cred ? this.sys.inheritLabel(p.dir, p.path) : this.sys.policyLabel(p.path, n.t));
    if (p.dir.dacl) {
      const d = p.dir.dacl;
      n.acl = { u: { ...d.u }, g: { ...d.g }, own: d.own };
      const mask = d.mask ?? 7;
      n.m = (n.m & 0o7000) | ((d.usr ?? 7) << 6 & (base | 0o700) & (n.t === "d" ? 0o777 : 0o666)) | ((mask & (n.t === "d" ? 7 : 6)) << 3) | ((d.oth ?? 0) & (n.t === "d" ? 7 : 6));
      if (n.t === "d") n.dacl = structuredClone(d);
    }
    p.dir.c.set(p.name, n); p.dir.mt = this.sys.now;
    return n;
  }
  mkdir(path, o = {}) {
    const p = this.parent(path, o);
    if (p.dir.c.has(p.name)) throw new FsError("EEXIST", path);
    this.guardMount(p.mnt, path);
    this.guardDir(p.dir, o.cred, path);
    this.space(p.mnt, 1, path);
    return this.attach(p, this.make("d"), o, 0o777);
  }
  mkdirp(path, o = {}) {
    const abs = joinPath(o.cwd || "/", path), made = [];
    let cur = "";
    for (const part of abs.split("/").filter(Boolean)) {
      cur += "/" + part;
      const f = this.find(cur, { cred: o.cred });
      if (!f) { this.mkdir(cur, o); made.push(cur); } else if (f.node.t !== "d") throw new FsError("EEXIST", cur);
    }
    return made;
  }
  symlink(target, path, o = {}) {
    const p = this.parent(path, o);
    if (p.dir.c.has(p.name)) throw new FsError("EEXIST", path);
    this.guardMount(p.mnt, path);
    this.guardDir(p.dir, o.cred, path);
    const n = this.attach(p, this.make("l", { to: target }), o, 0o777); n.m = 0o777; return n;
  }
  link(src, path, o = {}) {
    const s = this.walk(src, { ...o, follow: false });
    if (s.node.t === "d") throw new FsError("EPERM", src);
    const p = this.parent(path, o);
    if (p.dir.c.has(p.name)) throw new FsError("EEXIST", path);
    this.guardDir(p.dir, o.cred, path);
    s.node.n++; p.dir.c.set(p.name, s.node); return s.node;
  }

  /* ---------- remove / move / copy ---------- */
  unlink(path, o = {}) {
    const w = this.walk(path, { ...o, follow: false });
    if (w.node.t === "d") throw new FsError("EISDIR", path);
    this.guardMount(w.mnt, path);
    this.guardDir(w.dir, o.cred, path, w.node);
    this.drop(w.dir, w.name, w.mnt, w.path);
  }
  rmdir(path, o = {}) {
    const w = this.walk(path, { ...o, follow: false });
    if (w.node.t !== "d") throw new FsError("ENOTDIR", path);
    if (this.mounts.some(m => m.root === w.node)) throw new FsError("EBUSY", path);
    if (w.node.c.size) throw new FsError("ENOTEMPTY", path);
    this.guardMount(w.mnt, path);
    this.guardDir(w.dir, o.cred, path, w.node);
    w.dir.c.delete(w.name); w.dir.mt = this.sys.now;
  }
  drop(dir, name, mnt, path) {
    const n = dir.c.get(name);
    dir.c.delete(name); dir.mt = this.sys.now;
    if (n && n.t !== "d") {
      n.n--;
      // Still open in a process: the space is not given back until that process lets go.
      if (n.n <= 0 && this.sys.s.procs.some(p => p.files?.includes(n))) this.fs.orphans.push({ node: n, dev: mnt.dev, path });
    }
  }
  rename(from, to, o = {}) {
    const a = this.walk(from, { ...o, follow: false });
    const p = this.parent(to, o);
    this.guardMount(a.mnt, from); this.guardMount(p.mnt, to);
    this.guardDir(a.dir, o.cred, from, a.node);
    const old = p.dir.c.get(p.name);
    if (old === a.node) return;
    if (this.mounts.some(m => m.root === a.node)) throw new FsError("EBUSY", from);
    this.guardDir(p.dir, o.cred, to, old);
    if (a.node.t === "d" && (p.path + "/").startsWith(a.path + "/")) throw new FsError("EINVAL", to);
    if (old) {
      if (old.t === "d" && a.node.t !== "d") throw new FsError("EISDIR", to);
      if (old.t === "d" && old.c.size) throw new FsError("ENOTEMPTY", to);
      this.drop(p.dir, p.name, p.mnt, p.path);
    }
    if (a.mnt !== p.mnt) this.space(p.mnt, this.weigh(a.node), to);
    a.dir.c.delete(a.name); a.dir.mt = this.sys.now;
    p.dir.c.set(p.name, a.node); p.dir.mt = this.sys.now;
  }
  /** Copy one file's payload. o.keep = preserve mode, owner, time and label (cp -a / -p). */
  copyFile(src, to, o = {}) {
    const n = src.node ?? src;
    const old = this.find(to, { cwd: o.cwd, cred: o.cred });
    let dst;
    const body = n.dyn ? this.text(n) : n.c;
    if (old) {
      if (old.node === n) throw new FsError("EINVAL", to);
      if (old.node.t === "d") throw new FsError("EISDIR", to);
      if (old.node.attr?.includes("i")) throw new FsError("EPERM", to);
      if (!this.can(old.node, o.cred, "w")) throw new FsError("EACCES", to);
      this.guardMount(old.mnt, to);
      if (old.node.t !== "f") return old.node;
      this.space(old.mnt, this.size(n) - this.size(old.node), to);
      dst = old.node; dst.c = body; delete dst.sz; delete dst.x; delete dst.bin; dst.mt = this.sys.now;
    } else {
      this.space(this.parent(to, o).mnt, this.size(n), to);
      dst = this.create(to, body, { ...o, mode: n.m & 0o777 });
    }
    if (n.sz !== undefined) dst.sz = n.sz;
    if (n.x) dst.x = n.x;
    if (n.bin) dst.bin = structuredClone(n.bin);
    if (o.keep) this.keep(n, dst, o.cred);
    return dst;
  }
  keep(n, dst, cred) {
    dst.m = n.m; dst.mt = n.mt; dst.se = n.se;
    if (!cred || cred.uid === 0) { dst.u = n.u; dst.g = n.g; }
    if (n.acl) dst.acl = structuredClone(n.acl);
  }

  /* ---------- totals ---------- */
  weigh(node) { let t = this.blocks(node); if (node.t === "d") for (const c of node.c.values()) t += this.weigh(c); return t; }
  countInodes(node) { let t = 1; if (node.t === "d") for (const c of node.c.values()) t += this.countInodes(c); return t; }
  /** Depth-first list of { node, path, depth } under a path, sorted by name like most tools print it. */
  *tree(node, path, depth = 0, o = {}) {
    yield { node, path, depth };
    if (node.t !== "d" || (o.max !== undefined && depth >= o.max)) return;
    if (o.cred && !this.can(node, o.cred, "r")) { o.denied?.(path); return; }
    for (const k of [...node.c.keys()].sort()) {
      let n = node.c.get(k);
      const m = n.t === "d" && this.crossing(n);
      if (m) { if (o.xdev) continue; n = m.root; }
      yield* this.tree(n, (path === "/" ? "" : path) + "/" + k, depth + 1, o);
    }
  }

  /* ---------- kernel-side helpers for building machines (no permission checks) ---------- */
  put(path, content = "", o = {}) {
    this.dirs(dirname(path));
    const old = this.get(path);
    const n = old?.t === "f" ? old : this.create(path, "");
    if (typeof content === "object") Object.assign(n, content); else { n.c = content; delete n.sz; delete n.bin; }
    this.own(n, o);
    return n;
  }
  dirs(path, o) {
    let cur = "";
    for (const part of path.split("/").filter(Boolean)) { cur += "/" + part; if (!this.get(cur)) this.mkdir(cur); }
    const n = this.get(path); if (o) this.own(n, o); return n;
  }
  own(n, o) {
    if (o.m !== undefined) n.m = o.m;
    if (o.u !== undefined) n.u = typeof o.u === "string" ? this.sys.uid(o.u) : o.u;
    if (o.g !== undefined) n.g = typeof o.g === "string" ? this.sys.gid(o.g) : o.g;
    else if (typeof o.u === "string") n.g = this.sys.user(o.u)?.gid ?? n.g;
    if (o.mt !== undefined) n.mt = o.mt;
    if (o.sz !== undefined) n.sz = o.sz;
    if (o.se) n.se = o.se;
    if (o.x) n.x = o.x;
    if (o.attr) n.attr = o.attr;
    return n;
  }
  /** Remove a file or tree, no questions asked. */
  zap(path) { const w = this.find(path, { follow: false }); if (w) w.dir.c.delete(w.name); }
}
