/** Bash executor: expansions, redirects, pipelines, functions, jobs and running programs from the simulated disk. */
import { FsError, basename, bytes, dirname, joinPath } from "../vfs.js";
import { byName, dateLog, globRe, globSrc, hms, strip, magic, sealed, unseal } from "../util.js";
import { isReal, isVerb, notHere } from "../real.js";
import { arith } from "./arith.js";
import { Incomplete, ShellSyntaxError, parse, quotedParts, wordsOf } from "./parse.js";

/* ---------- control flow and errors ---------- */
export class Exit extends Error { constructor(code) { super("exit"); this.code = code; } }
class Return extends Error { constructor(code) { super("return"); this.code = code; } }
class Loop extends Error { constructor(kind, n) { super(kind); this.kind = kind; this.n = n; } }
export class Interrupt extends Error {}
/** Ctrl+Z reached a waiting command. */
export class Suspend extends Error { constructor(o = {}) { super("suspend"); this.o = o; } }
/** A background job or service reached a point where it would wait: treat it as "running". */
export class Blocked extends Error { constructor(o = {}) { super("blocked"); this.o = o; } }
/** A script that waits is two processes: the shell running it, and the command it waits for. */
export function wrapWait(e, cmd, comm) {
  if (!(e instanceof Blocked || e instanceof Suspend) || e.o.replaced) return e; const { cmd: inner, comm: name, cpu, listen, kids = [], ...o } = e.o;
  e.o = inner ? { ...o, cmd, comm, kids: [{ cmd: inner, comm: name, cpu, listen, worker: true }, ...kids] } : { ...o, cmd, comm, cpu, listen, kids }; return e;
}
export class Reboot extends Error { constructor(kind = "reboot") { super(kind); this.kind = kind; } }
/** Ends a command with a message on stderr. */
export class CmdError extends Error { constructor(msg, code = 1, bare = false) { super(msg); this.code = code; this.bare = bare; } }
const CONTROL = [Exit, Return, Loop, Interrupt, Suspend, Blocked, Reboot];
const isControl = e => CONTROL.some(C => e instanceof C) || e?.detach;

/* ---------- streams ---------- */
export class Input {
  constructor(text = "") { this.t = text; this.p = 0; }
  async readAll() { const r = this.t.slice(this.p); this.p = this.t.length; return r; }
  async readLine() { if (this.p >= this.t.length) return null; let e = this.t.indexOf("\n", this.p); if (e < 0) e = this.t.length; const l = this.t.slice(this.p, e); this.p = e + 1; return l; }
}
class TtyInput {
  constructor(con) { this.con = con; this.tty = true; }
  async readLine(prompt = "", o) { return this.con.ask(prompt, o); }
  async readAll() { let s = ""; for (;;) { const l = await this.readLine(); if (l === null) return s; s += l + "\n"; } }
}
class Buf { constructor() { this.text = ""; } write(s) { this.text += s; } }
class FileSink {
  constructor(sh, path, append) {
    this.sh = sh; this.vfs = sh.sys.vfs; this.path = path;
    this.node = append && this.vfs.find(path, sh.fo) ? this.vfs.write(path, "", { ...sh.fo, append: true }) : this.vfs.write(path, "", sh.fo);
    this.mnt = this.node.t === "f" ? this.vfs.walk(path, sh.fo).mnt : null;
  }
  write(s) {
    const n = this.node;
    if (n.t !== "f") { if (basename(this.path) === "full") throw new CmdError("write error: No space left on device"); return; }
    if (n.dyn) { this.sh.sys.accept(n.dyn, strip(s)); return; }
    if (this.sh.sys.freeSpace(this.mnt) < bytes(s)) throw new CmdError("write error: No space left on device");
    const box = s.startsWith("\x1f\x8b\x02") && !n.c && unseal(s); if (box) { n.c = magic(box.bin); n.bin = box.bin; n.sz = box.sz; n.mt = this.sh.sys.now; return; }
    s = strip(s); n.c += s; if (n.sz !== undefined) n.sz += bytes(s); n.mt = this.sh.sys.now;
  }
}

/* ---------- brace expansion ---------- */
function braceStr(s) {
  for (let i = s.indexOf("{"); i >= 0; i = s.indexOf("{", i + 1)) {
    let d = 0, j = i; const cut = [i];
    for (; j < s.length; j++) { if (s[j] === "{") d++; else if (s[j] === "}") { if (--d === 0) break; } else if (s[j] === "," && d === 1) cut.push(j); }
    if (j >= s.length) continue;
    const body = s.slice(i + 1, j); let alts = null, m;
    if (cut.length > 1) alts = cut.map((c, n) => s.slice(c + 1, cut[n + 1] ?? j)).flatMap(braceStr);
    else if ((m = /^(-?\d+)\.\.(-?\d+)(?:\.\.-?(\d+))?$/.exec(body))) {
      const a = +m[1], b = +m[2], st = Math.max(1, +(m[3] ?? 1)), w = /^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2]) ? Math.max(m[1].length, m[2].length) : 0;
      alts = []; for (let x = a; a <= b ? x <= b : x >= b; x += a <= b ? st : -st) { alts.push(String(x).padStart(w, "0")); if (alts.length > 5000) break; }
    } else if ((m = /^([A-Za-z])\.\.([A-Za-z])$/.exec(body))) {
      const a = m[1].charCodeAt(0), b = m[2].charCodeAt(0); alts = [];
      for (let x = a; a <= b ? x <= b : x >= b; x += a <= b ? 1 : -1) alts.push(String.fromCharCode(x));
    }
    if (!alts) continue;
    const post = braceStr(s.slice(j + 1));
    return alts.flatMap(a => post.map(p => s.slice(0, i) + a + p));
  }
  return [s];
}
function braces(parts) {
  let sets = [[]];
  for (const p of parts) {
    const alts = p.k === "s" && !p.q && p.v.includes("{") ? braceStr(p.v).map(v => ({ ...p, v })) : [p];
    sets = sets.flatMap(s => alts.map(a => [...s, a]));
  }
  return sets;
}

/** What a command receives. */
export class Ctx {
  constructor(sh, name, args, fds) { this.sh = sh; this.name = name; this.args = args; this.fds = fds; }
  get sys() { return this.sh.sys; }
  get vfs() { return this.sh.sys.vfs; }
  get cred() { return this.sh.cred; }
  get cwd() { return this.sh.cwd; }
  get con() { return this.sh.con; }
  get io() { return this.sh.con.io; }
  get fo() { return this.sh.fo; }
  get root() { return this.sh.cred.uid === 0; }
  get stdin() { return this.fds.in; }
  /** True when standard output is the terminal: colours and columns are allowed. */
  get tty() { return !!this.fds.out.tty; }
  out(s) { this.fds.out.write(s); }
  line(s = "") { this.fds.out.write(s + "\n"); }
  raw(s) { this.fds.err.write(s); }
  err(s) { this.fds.err.write(`${this.label}: ${s}\n`); }
  get label() { return this.builtin ? `${this.sh.where()}${this.name}` : this.name; }
  fail(msg, code = 1) { throw new CmdError(msg, code); }
  /** Fail with the message exactly as given. */
  die(msg, code = 1) { const m = /(?:invalid option -- |unrecognized option |unrecognized arguments: |unknown option )['`‘]?-{0,2}([\w.-]+)|(?<!\S)-{1,2}([\w-]+): unknown option/.exec(msg), x = m?.[1] ?? m?.[2], v = /(?:^Unknown command verb |^No such command: |^Object "|^Error: argument ')([\w-]+)/.exec(msg)?.[1]; throw new CmdError(x && isReal(this.name, x) ? notHere(this.name, x) : v && isVerb(this.name, v) ? `${this.name}: ${v} is a real command, but this training server does not have it.` : msg, code, true); }
  usage(msg, code = 1) { this.die(`${this.name}: ${msg}\nTry '${this.name} --help' for more information.`, code); }
  needRoot(msg = "Permission denied") { if (!this.root) this.fail(msg); }
  /**
   * Parse options. spec: "alh" flags, "n:" takes a value. long: { all: "a", lines: "n:" }.
   * Returns { a: true, n: "5", _: [operands] }.
   */
  opt(spec, long = {}, { stop = false, code = 1 } = {}) {
    const o = { _: [] }, a = this.args, takes = ch => { const i = spec.indexOf(ch); return i >= 0 && ch !== ":" ? (spec[i + 1] === ":" ? 1 : 0) : -1; };
    const put = (k, v) => { if (v !== true && Array.isArray(o["$" + k])) o["$" + k].push(v); else if (v !== true) o["$" + k] = [v]; o[k] = v; };
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (x === "--") { o._.push(...a.slice(i + 1)); break; }
      if (x.startsWith("--")) {
        const eq = x.indexOf("="), n = x.slice(2, eq < 0 ? undefined : eq), hits = Object.keys(long).filter(k => k === n) .concat(Object.keys(long).filter(k => k !== n && k.startsWith(n)));
        if (!hits.length) this.usage(`unrecognized option '${x}'`, code);
        const k = long[hits[0]];
        if (k.endsWith(":")) { const v = eq >= 0 ? x.slice(eq + 1) : a[++i]; if (v === undefined) this.usage(`option '--${hits[0]}' requires an argument`, code); put(k.slice(0, -1), v); }
        else put(k, eq >= 0 ? x.slice(eq + 1) : true);
      } else if (x[0] === "-" && x.length > 1) {
        for (let j = 1; j < x.length; j++) {
          const t = takes(x[j]);
          if (t < 0) this.usage(`invalid option -- '${x[j]}'`, code);
          if (t) { const v = x.slice(j + 1) || a[++i]; if (v === undefined) this.usage(`option requires an argument -- '${x[j]}'`, code); put(x[j], v); break; }
          put(x[j], true);
        }
      } else { o._.push(x); if (stop) { o._.push(...a.slice(i + 1)); break; } }
    }
    return o;
  }
  /** Read each file operand (or stdin), reporting errors but carrying on. Calls fn(text, name). */
  async eachInput(files, fn) {
    let code = 0;
    if (!files.length) files = ["-"];
    for (const f of files) {
      try { await fn(f === "-" ? await this.stdin.readAll() : this.vfs.read(f, this.fo), f); }
      catch (e) { if (!(e instanceof FsError)) throw e; this.err(UNREAD[this.name]?.(f, e.message) ?? `${f}: ${e.message}`); code = 1; }
    }
    return code;
  }
  async ask(prompt, o) { return this.stdin.tty ? this.con.ask(prompt, o) : (this.raw(prompt), this.stdin.readLine()); }
}

/** How some tools word it when they cannot read a file. The others just name the file and the reason. */
const reading = (f, why) => why === "Is a directory" ? `error reading '${f}': ${why}` : `cannot open '${f}' for reading: ${why}`;
const UNREAD = { head: reading, tail: reading, tac: (f, why) => why === "Is a directory" ? `${f}: read error: ${why}` : `failed to open '${f}' for reading: ${why}`, sort: (f, why) => `${why === "Is a directory" ? "read failed" : "cannot read"}: ${f}: ${why}` };

/** One terminal: the screen, its history and the hooks the game listens to. Shared by nested shells. */
export class Console {
  constructor(io, hooks = {}) { this.io = io; this.hooks = hooks; this.trace = []; this.outBuf = ""; this.errBuf = ""; this.history = []; this.jobs = []; }
  write(s, fd = 1) { if (fd === 1) this.outBuf += s; else this.errBuf += s; this.io.write(s, fd); }
  /** A question on the terminal. The screen answers false when Ctrl+C was pressed. */
  async ask(prompt, o) { const l = await this.io.readLine(prompt, o); if (l === false) throw new Interrupt(); return l; }
  /** Full-screen reading (less, man) and live screens (top, watch) count as output too. */
  page(text, ...r) { this.outBuf += text; return this.io.page(text, ...r); }
  live(render, o) { const before = this.outBuf; return this.io.live(async k => { const t = await render(k); if (t !== null) this.outBuf = before + t; return t; }, o); }
  mark() { this.trace = []; this.outBuf = ""; this.errBuf = ""; this.napped = 0; this.naps = 0; }
}

export class Shell {
  constructor(sys, o) {
    Object.assign(this, { sys, con: o.con, user: o.user, cred: o.cred ?? sys.cred(o.user), cwd: o.cwd ?? "/", old: null, status: 0, name0: o.name0 ?? "bash", pos: o.pos ?? [], svc: o.svc ?? null, script: !!o.script, parent: o.parent ?? null });
    this.vars = o.vars ?? new Map(); this.funcs = new Map(o.funcs ?? []); this.alias = new Map(); this.opts = {}; this.mask = o.mask ?? 0o022; this.ln = 0; this.quiet = 0; this.traps = {}; this.pid = o.pid ?? 1; this.depth = o.depth ?? 0;
  }
  get fo() { return { cwd: this.cwd, cred: this.cred, umask: this.mask }; }
  get term() { return { in: new TtyInput(this.con), out: { tty: true, write: s => this.con.write(s, 1) }, err: { tty: true, write: s => this.con.write(s, 2) } }; }
  /** Prefix for shell error messages: "bash: " or "./x.sh: line 3: ". */
  where() { return this.script ? `${this.name0}: line ${this.ln}: ` : "bash: "; }

  /* ---------- variables ---------- */
  get(name, idx) {
    if (/^\d+$/.test(name)) return name === "0" ? this.name0 : this.pos[+name - 1];
    switch (name) {
      case "?": return String(this.status); case "$": return String(this.pid); case "#": return String(this.pos.length);
      case "!": return this.lastBg ? String(this.lastBg) : ""; case "-": return "himBH"; case "PWD": return this.cwd; case "OLDPWD": return this.old ?? undefined;
      case "UID": case "EUID": return String(this.cred.uid); case "RANDOM": return String(this.sys.rand(32768)); case "HOSTNAME": return this.sys.host; case "SECONDS": return String(Math.floor((this.sys.now - this.sys.s.bootTime) / 1000));
      case "LINENO": return String(this.ln);
    }
    const v = this.vars.get(name)?.v;
    if (Array.isArray(v)) return v[idx === undefined || idx === "" ? 0 : +idx];
    return idx === undefined || idx === "0" ? v : undefined;
  }
  set(name, v, o = {}) {
    const old = this.vars.get(name);
    if (old?.ro) throw new CmdError(`${this.where()}${name}: readonly variable`, 1, true);
    if (o.idx !== undefined) { const a = Array.isArray(old?.v) ? old.v : old ? [old.v] : []; a[+o.idx] = String(v); this.vars.set(name, { ...old, v: a }); return; }
    this.vars.set(name, { ...old, v: Array.isArray(v) ? v : String(v), x: o.x ?? old?.x ?? false, ...(o.ro ? { ro: true } : {}) });
  }
  env() { const e = {}; for (const [k, v] of this.vars) if (v.x && !Array.isArray(v.v)) e[k] = v.v; e.PWD = this.cwd; if (this.old) e.OLDPWD = this.old; return e; }
  arith(src) { try { return arith(src, { get: n => this.get(n), set: (n, v) => this.set(n, v) }); } catch (e) { throw new CmdError(this.where() + e.message, 1, true); } }

  /* ---------- expansion ---------- */
  async str(raw) { return (await Promise.all([this.join({ parts: quotedParts(raw) })]))[0]; }
  /** Expand to one string: no splitting, no globbing (assignments, redirect targets, case words). */
  async join(word, list = false) {
    let s = "";
    for (const [i, p] of word.parts.entries()) {
      if (p.k === "s") s += p.q ? p.v : (i === 0 ? this.tilde(p.v) : p.v).replace(/([:=])(~[\w-]*)(?=[\/:]|$)/g, (m, c, t) => list ? c + this.tilde(t) : m);
      else { const v = await this.value(p); s += Array.isArray(v) ? v.join(" ") : v; }
    }
    return s;
  }
  /** Expand to a glob pattern in which quoted text is literal. */
  async pattern(word) {
    let s = "";
    for (const p of word.parts) {
      const v = p.k === "s" ? p.v : [await this.value(p)].flat().join(" ");
      s += p.q ? v.replace(/[*?[\]\\]/g, "\\$&") : v;
    }
    return s;
  }
  tilde(v) {
    const m = /^~([A-Za-z_][\w-]*|\+|-)?(?=\/|$)/.exec(v); if (!m) return v;
    const h = !m[1] ? this.get("HOME") ?? this.sys.user(this.user)?.home : m[1] === "+" ? this.cwd : m[1] === "-" ? this.old : this.sys.user(m[1])?.home;
    return h ? h + v.slice(m[0].length) : v;
  }
  async value(p) {
    if (p.k === "s") return p.v;
    if (p.k === "c") return this.capture(p.src);
    if (p.k === "fd") return this.asFile(p);
    if (p.k === "a") return String(this.arith(await this.str(p.src)));
    if (p.k === "arr") return "";
    if (p.bad) throw new CmdError(`${this.where()}\${${p.name}}: bad substitution`, 1, true);
    const all = p.name === "@" || p.name === "*" ? this.pos : p.idx === "@" || p.idx === "*" ? [this.vars.get(p.name)?.v ?? []].flat().filter(x => x !== undefined) : null;
    if (all) { if (p.len) return String(all.length); if (!p.op) return (p.name === "*" || p.idx === "*") && p.q ? all.join(" ") : all.slice(); }
    const idx = p.idx === undefined || all ? p.idx : String(this.arith(await this.str(p.idx)));
    let v = all ? all.join(" ") : this.get(p.name, idx);
    if (p.ref) v = v === undefined ? "" : this.get(v);
    if (p.len) return String([...(v ?? "")].length);
    const op = p.op, empty = v === undefined || v === "";
    switch (op) {
      case ":-": return empty ? this.str(p.arg) : v; case "-": return v === undefined ? this.str(p.arg) : v;
      case ":=": case "=": if (op === "=" ? v === undefined : empty) { v = await this.str(p.arg); this.set(p.name, v); } return v;
      case ":+": return empty ? "" : this.str(p.arg); case "+": return v === undefined ? "" : this.str(p.arg);
      case ":?": case "?": if (op === "?" ? v === undefined : empty) { this.oops(`${this.where()}${p.name}: ${(await this.str(p.arg)) || "parameter null or not set"}`); throw new Exit(this.script ? 1 : 127); } return v;
    }
    if (v === undefined) {
      if (this.opts.u && !/^[@*#?$!-]$/.test(p.name)) { this.oops(`${this.where()}${p.name}: unbound variable`); throw new Exit(1); }
      v = "";
    }
    if (!op) return v;
    const pat = async s => globSrc(await this.pattern(wordsOf(s)[0] ?? { parts: [] }));
    switch (op) {
      case "#": case "##": { const src = await pat(p.arg); for (let n = op === "#" ? 0 : v.length; op === "#" ? n <= v.length : n >= 0; n += op === "#" ? 1 : -1) if (new RegExp("^(?:" + src + ")$", "s").test(v.slice(0, n))) return v.slice(n); return v; }
      case "%": case "%%": { const src = await pat(p.arg); for (let n = op === "%" ? v.length : 0; op === "%" ? n >= 0 : n <= v.length; n += op === "%" ? -1 : 1) if (new RegExp("^(?:" + src + ")$", "s").test(v.slice(n))) return v.slice(0, n); return v; }
      case "/": case "//": case "/#": case "/%": {
        const cut = /^((?:\\.|[^\/\\])*)(?:\/([\s\S]*))?$/.exec(p.arg), src = (await pat(cut[1])).replace(/\.\*/g, ".*"), rep = await this.str(cut[2] ?? "");
        return v.replace(new RegExp((op === "/#" ? "^" : "") + "(?:" + src + ")" + (op === "/%" ? "$" : ""), op === "//" ? "gs" : "s"), () => rep);
      }
      case "^^": return v.toUpperCase(); case ",,": return v.toLowerCase(); case "^": return v.charAt(0).toUpperCase() + v.slice(1); case ",": return v.charAt(0).toLowerCase() + v.slice(1);
      case ":": { const [a, b] = p.arg.split(":"); let o = this.arith(await this.str(a)); if (o < 0) o = Math.max(0, v.length + o); if (b === undefined) return v.slice(o); const l = this.arith(await this.str(b)); return l < 0 ? v.slice(o, v.length + l) : v.slice(o, o + l); }
    }
    return v;
  }
  /** Full expansion of one word into zero or more arguments. */
  async fields(word) {
    const out = [];
    for (const parts of braces(word.parts)) {
      let cur = null; const fields = [];
      const add = (v, q) => (cur ??= []).push({ v, q }), brk = () => { if (cur) { fields.push(cur); cur = null; } };
      const ifs = this.get("IFS") ?? " \t\n";
      const splitAdd = x => {
        if (x === "") return;
        if (ifs === "") return add(x, 0);
        if (/^\s+$/.test(ifs)) {
          if (/^\s/.test(x)) brk();
          x.split(/\s+/).filter(Boolean).forEach((s, i) => { if (i) brk(); add(s, 0); });
          if (/\s$/.test(x)) brk();
        } else x.replace(new RegExp(`[${ifs.replace(/[\]\\^-]/g, "\\$&")}]$`), "").split(new RegExp(`[${ifs.replace(/[\]\\^-]/g, "\\$&")}]`)).forEach((s, i) => { if (i) brk(); add(s, s ? 0 : 1); });
      };
      for (const [i, p] of parts.entries()) {
        if (p.k === "s") { add(i === 0 && !p.q ? this.tilde(p.v) : p.v, p.q); continue; }
        const v = await this.value(p); if (p.k === "fd") { add(v, 1); continue; }
        if (Array.isArray(v)) v.forEach((x, n) => { if (n) brk(); if (p.q) add(x, 1); else splitAdd(x); });
        else if (p.q) add(v, 1); else splitAdd(v);
      }
      brk();
      for (const f of fields) {
        const hits = f.some(c => !c.q && /[*?[]/.test(c.v)) && !this.opts.f ? this.glob(f) : [];
        if (hits.length) out.push(...hits); else out.push(f.map(c => c.v).join(""));
      }
    }
    return out;
  }
  glob(chunks) {
    const pat = chunks.map(c => c.q ? c.v.replace(/[*?[\]\\]/g, "\\$&") : c.v).join(""), abs = pat.startsWith("/"), vfs = this.sys.vfs;
    let set = [{ show: abs ? "/" : "", path: abs ? "/" : this.cwd }];
    for (const seg of pat.split("/").filter(Boolean)) {
      const magic = /(^|[^\\])[*?[]/.test(seg), next = [], re = magic && globRe(seg);
      for (const b of set) {
        const join = n => ({ show: b.show + (b.show && !b.show.endsWith("/") ? "/" : "") + n, path: joinPath(b.path, n) });
        if (!magic) { const n = seg.replace(/\\(.)/g, "$1"); if (vfs.find((b.path === "/" ? "" : b.path) + "/" + n, { cred: this.cred, follow: false })) next.push(join(n)); continue; }
        const d = vfs.get(b.path, { cred: this.cred });
        if (d?.t !== "d" || !vfs.can(d, this.cred, "r")) continue;
        for (const k of [...d.c.keys()].sort(byName)) if ((k[0] !== "." || seg[0] === ".") && re.test(k)) next.push(join(k));
      }
      set = next;
    }
    if (pat.endsWith("/")) set = set.filter(s => vfs.isDir(s.path)).map(s => ({ show: s.show + "/" }));
    return set.map(s => s.show);
  }
  /** $(command) */
  async capture(src) {
    const buf = new Buf(), sub = this.fork();
    this.subStatus = await sub.guard(() => sub.list(parse(src), { in: this.fds?.in ?? new Input(), out: buf, err: this.fds?.err ?? this.term.err }));
    return strip(buf.text).replace(/\n+$/, "");
  }

  /** <(command): what it prints becomes a file that is there as long as the command that reads it. */
  async asFile(p) {
    if (p.to) throw new CmdError(`${this.where()}>( ) is real bash, but this training shell does not have it`, 1, true);
    const buf = new Buf(), sub = this.fork(), v = this.sys.vfs; await sub.guard(() => sub.list(parse(p.src), { in: this.fds?.in ?? new Input(), out: buf, err: this.fds?.err ?? this.term.err }));
    const d = v.dirs("/dev/fd"), n = String(63 - d.c.size); d.c.set(n, v.make("f", { c: strip(buf.text), m: 0o600, u: this.cred.uid, g: this.cred.gid })); return "/dev/fd/" + n;
  }
  /** Throw away such files, down to the first `keep`. */
  forget(keep) { const dev = this.sys.vfs.get("/dev"), d = dev?.c.get("fd"); if (!d) return; for (const k of [...d.c.keys()].slice(keep)) d.c.delete(k); if (!d.c.size) dev.c.delete("fd"); }

  /* ---------- running syntax trees ---------- */
  fork() {
    const s = new Shell(this.sys, { con: this.con, user: this.user, cred: this.cred, cwd: this.cwd, vars: new Map([...this.vars].map(([k, v]) => [k, Array.isArray(v.v) ? { ...v, v: v.v.slice() } : v])), funcs: this.funcs, pos: this.pos, name0: this.name0, mask: this.mask, svc: this.svc, script: this.script, parent: this, pid: this.pid, depth: this.depth });
    s.opts = { ...this.opts }; s.old = this.old; s.alias = this.alias; s.status = this.status; s.ln = this.ln; s.quiet = this.quiet; s.fds = this.fds; return s;
  }
  /** Run fn, turning exit/return into a status. */
  async guard(fn) { try { return await fn(); } catch (e) { if (e instanceof Exit || e instanceof Return) return e.code; throw e; } }
  oops(msg) { (this.fds?.err ?? this.term.err).write(msg + "\n"); }

  /** Run a line typed at the prompt. */
  async runLine(ast) { this.fds = this.term; return this.list(ast, this.fds); }
  async list(l, fds) {
    for (const it of l.items) {
      if (it.bg) { this.status = await this.background(it.node, fds); continue; }
      this.status = await this.node(it.node, fds);
    }
    return this.status;
  }
  async node(n, fds) {
    this.fds = fds;
    if (n.k === "andor") {
      this.quiet++;
      let st; try { st = await this.node(n.first, fds); } finally { this.quiet--; }
      for (const [i, r] of n.rest.entries()) {
        this.status = st;
        if ((r.op === "&&") !== (st === 0)) continue;
        const last = i === n.rest.length - 1;
        if (!last) this.quiet++;
        try { st = await this.node(r.node, fds); } finally { if (!last) this.quiet--; }
      }
      return st;
    }
    this.now = n.job; delete this.first;   // what Ctrl+Z would pause
    const st = n.k === "pipe" ? await this.pipe(n, fds) : await this.command(n, fds);
    this.status = st;
    if (st !== 0 && !this.quiet && !(n.k === "pipe" && n.neg)) {
      if (this.traps.ERR) { const t = this.traps.ERR; delete this.traps.ERR; await this.list(parse(t), fds); this.traps.ERR = t; this.status = st; }
      if (this.opts.e) throw new Exit(st);
    }
    return st;
  }
  async pipe(n, fds) {
    const t0 = this.sys.now; let st = 0;
    if (n.neg) this.quiet++;
    try {
      if (n.cmds.length === 1) st = await this.command(n.cmds[0], fds);
      else {
        const sts = []; let input = fds.in;
        for (const [i, c] of n.cmds.entries()) {
          const last = i === n.cmds.length - 1, buf = last ? null : new Buf(), sub = this.fork();
          const f = { in: input, out: last ? fds.out : buf, err: c.both && !last ? buf : fds.err };
          sub.piped = !last;
          sts.push(await sub.guard(() => sub.node(c, f)));
          input = new Input(strip(buf?.text ?? ""));
        }
        this.vars.set("PIPESTATUS", { v: sts.map(String) });
        st = this.opts.pipefail ? sts.reverse().find(x => x) ?? 0 : sts[sts.length - 1];
      }
    } finally { if (n.neg) this.quiet--; }
    if (n.timed) { const s = ((this.sys.now - t0) / 1000 + 0.004).toFixed(3); fds.err.write(`\nreal\t0m${s}s\nuser\t0m0.002s\nsys\t0m0.002s\n`); }
    return n.neg ? +!st : st;
  }
  async command(n, fds) {
    if (n.ln && this.script) this.ln = n.ln;
    if (n.k === "cmd") return this.simple(n, fds);
    if (n.k === "func") { this.funcs.set(n.name, n.body); return 0; }
    if (n.redirs?.length) { const f = await this.redirect(n.redirs, fds); if (!f) return 1; fds = f; }
    const was = this.fds; this.fds = fds;
    try { return await this.compound(n, fds); } finally { this.fds = was; }
  }
  async compound(n, fds) {
    switch (n.k) {
      case "list": return this.list(n, fds);
      case "group": return this.list(n.body, fds);
      case "sub": { const s = this.fork(); return s.guard(() => s.list(n.body, fds)); }
      case "arith": return +!this.arith(await this.str(n.src));
      case "cond": return +!(await this.cond(n.items));
      case "if":
        for (const c of n.clauses) { this.quiet++; let ok; try { ok = await this.list(c.cond, fds) === 0; } finally { this.quiet--; } if (ok) return this.list(c.body, fds); }
        return n.other ? this.list(n.other, fds) : 0;
      case "for": { let st = 0; const words = n.words ? (await this.all(n.words)) : this.pos; for (const w of words) { this.set(n.name, w); const r = await this.turn(n.body, fds); st = r.st; if (r.stop) break; } return st; }
      case "cfor": {
        let st = 0; const ev = async s => s?.trim() ? this.arith(await this.str(s)) : 1;
        for (await ev(n.init); await ev(n.cond); await ev(n.step)) { const r = await this.turn(n.body, fds); st = r.st; if (r.stop) break; await this.breathe(); }
        return st;
      }
      case "while": {
        let st = 0;
        for (;;) {
          this.quiet++; let c; try { c = await this.list(n.cond, fds); } finally { this.quiet--; }
          if ((c === 0) === n.until) break;
          const r = await this.turn(n.body, fds); st = r.st; if (r.stop) break;
          await this.breathe();
        }
        return st;
      }
      case "case": {
        const v = await this.join(n.word);
        for (const it of n.items) for (const p of it.pats) if (globRe(await this.pattern(p)).test(v)) return it.body.items.length ? this.list(it.body, fds) : 0;
        return 0;
      }
    }
    throw new Error("unknown node " + n.k);
  }
  /** One loop iteration, honouring break and continue. */
  async turn(body, fds) {
    try { return { st: await this.list(body, fds) }; }
    catch (e) { if (!(e instanceof Loop)) throw e; if (--e.n > 0) throw e; return { st: 0, stop: e.kind === "break" }; }
  }
  /** Keep endless loops from freezing the page, and let Ctrl+C through. */
  async breathe() {
    const c = this.con; c.spins = (c.spins ?? 0) + 1;
    if (c.spins % 150 === 0) { if (this.svc) throw new Blocked({ cpu: 97 }); if (await c.io.sleep(0) === "INT" || c.spins > 60000) throw new Interrupt(); }
  }
  /** Arguments of export and friends: NAME=value stays one word, whatever the value holds. */
  async declared(words) { const out = []; for (const w of words) { const p = w.parts[0]; if (p?.k === "s" && !p.q && /^[A-Za-z_]\w*\+?=/.test(p.v)) out.push(await this.join(w, true)); else out.push(...await this.fields(w)); } return out; }
  async all(words) { const out = []; for (const w of words) out.push(...await this.fields(w)); return out; }

  async redirect(redirs, fds) {
    const f = { ...fds };
    for (const r of redirs) {
      let t = ""; try {
        if (r.op === "<<") { f.in = new Input(r.quoted ? r.body : await this.join({ parts: quotedParts(r.body, true) })); continue; }
        if (r.op === "<<<") { f.in = new Input(await this.join(r.word) + "\n"); continue; }
        const targets = await this.fields(r.word);
        if (targets.length !== 1 || !targets[0]) { this.oops(`${this.where()}${r.word.raw ?? targets.join(" ")}: ambiguous redirect`); return null; }
        t = targets[0];
        if (r.op === ">&" || r.op === "<&") { if (/^\d$/.test(t) || t === "-") { const to = t === "1" ? f.out : t === "2" ? f.err : { write() {} }; if ((r.fd ?? 1) === 2) f.err = to; else f.out = to; continue; } f.out = f.err = this.sink(t, false, f); continue; }
        const net = /^\/dev\/(tcp|udp)\/([^/]+)\/(\d+)$/.exec(t); if (net) { if (!this.dial(net, t, f)) return null; continue; }
        if (r.op === "&>" || r.op === "&>>") { f.out = f.err = this.sink(t, r.op === "&>>", f); continue; }
        if (r.op === "<") { f.in = t === "/dev/tty" || t === "/dev/stdin" ? f.in : new Input(sealed(this.sys.vfs.get(t, this.fo), this.sys.vfs.read(t, this.fo))); if (/^\/dev\/fd\/\d+$/.test(t)) this.forget(this.sys.vfs.get("/dev/fd").c.size - 1); continue; }
        const s = this.sink(t, r.op === ">>", f);
        if (r.fd === 2) f.err = s; else f.out = s;
      } catch (e) { if (e instanceof FsError) { f.err.write(`${this.where()}${t || e.path}: ${e.message}\n`); return null; } throw e; }
    }
    return f;
  }
  /** /dev/tcp/HOST/PORT is not a file. bash opens a connection. */
  dial([, proto, host, port], path, f) {
    const K = this.con.commands, ip = K.lookup(this.sys, host), r = ip && (proto === "udp" ? { ok: true } : K.connect(this.sys, ip, +port)), say = (a, b) => { f.err.write(`${this.where()}${a}\n${this.where()}${path}: ${b}\n`); return false; };
    if (!ip) return say(`${host}: Name or service not known`, "Invalid argument"); if (!r.ok) { const why = { refused: "Connection refused", timeout: "Connection timed out", noroute: "No route to host" }[r.why]; return say(`connect: ${why}`, why); }
    return true;
  }
  sink(path, append, f) {
    if (path === "/dev/null") return { write() {} };
    if (path === "/dev/stdout") return f.out;
    if (path === "/dev/stderr") return f.err;
    if (path === "/dev/tty") return this.term.out;
    return new FileSink(this, path, append);
  }

  async assign(a) {
    if (a.arr) { const v = await this.all(a.arr); this.set(a.name, a.add ? [...[this.vars.get(a.name)?.v ?? []].flat(), ...v] : v); return; }
    const v = await this.join(a.value, true), idx = a.idx === undefined ? undefined : String(this.arith(await this.str(a.idx)));
    this.set(a.name, a.add ? (this.get(a.name, idx) ?? "") + v : v, { idx });
  }
  async simple(n, fds) {
    const open = this.sys.vfs.get("/dev/fd")?.c.size ?? 0; try { return await this.one(n, fds); } finally { this.forget(open); }
  }
  async one(n, fds) {
    let words = n.words; this.subStatus = undefined;
    const first = words[0]?.parts.length === 1 && !words[0].parts[0].q && words[0].parts[0].k === "s" ? words[0].parts[0].v : null;
    if (first && this.alias.has(first) && !this.script) words = [...wordsOf(this.alias.get(first)), ...words.slice(1)];
    let argv;
    try { argv = /^(export|declare|typeset|local|readonly)$/.test(first ?? "") ? await this.declared(words) : await this.all(words); } catch (e) { if (e instanceof CmdError) { this.oops(e.message); if (this.script) throw new Exit(1); return 1; } if (e instanceof ShellSyntaxError) { this.oops(this.where() + e.message); return 2; } throw e; }
    const f = n.redirs.length ? await this.redirect(n.redirs, fds) : fds;
    if (!f) return 1;
    try {
      if (!argv.length) { for (const a of n.assigns) await this.assign(a); return this.subStatus ?? 0; }
      if (this.opts.x) fds.err.write("+ " + argv.map(a => /^[\w@%+=:,.\/-]+$/.test(a) ? a : `'${a}'`).join(" ") + "\n");
      if (!n.assigns.length) return await this.invoke(argv, f);
      const saved = n.assigns.map(a => [a.name, this.vars.get(a.name)]);
      for (const a of n.assigns) { await this.assign(a); this.vars.get(a.name).x = true; }
      try { return await this.invoke(argv, f); } finally { for (const [k, v] of saved) if (v) this.vars.set(k, v); else this.vars.delete(k); }
    } catch (e) { if (e instanceof CmdError) { f.err.write(e.message + "\n"); return e.code; } throw e; }
  }

  /* ---------- finding and running commands ---------- */
  /** Path of a command found through $PATH, or null. */
  which(name) {
    for (const d of (this.get("PATH") ?? "").split(":")) {
      const w = d && this.sys.vfs.find(`${d}/${name}`, { cred: this.cred });
      if (w && w.node.t === "f" && this.sys.vfs.can(w.node, this.cred, "x")) return `${d}/${name}`;
    }
    return null;
  }
  async invoke(argv, fds, o = {}) {
    const [name, ...args] = argv, { BUILTINS } = this.con.commands;
    if (!o.external && this.funcs.has(name)) return this.callFunc(this.funcs.get(name), args, fds);
    if (!o.external && BUILTINS[name]) {
      const c = new Ctx(this, name, args, fds); c.builtin = true;
      if (args.includes("--help") && !["echo", "printf", "test", "[", "warp", "hint"].includes(name) && this.con.commands.help(name)) { c.out(this.con.commands.help(name)); return 0; }
      return this.finish(c, () => BUILTINS[name](c));
    }
    let path = name;
    if (!name.includes("/")) {
      path = this.which(name);
      if (!path) {
        fds.err.write(`${this.where()}${name}: command not found\n`);
        this.con.trace.push({ name, args, code: 127, user: this.user }); this.con.hooks.notFound?.(name, this);
        return 127;
      }
    }
    return this.exec(path, argv, fds);
  }
  async exec(path, argv, fds) {
    const [name, ...args] = argv, say = (m, c) => { fds.err.write(`${this.where()}${name}: ${m}\n`); return c; };
    let w; try { w = this.sys.vfs.walk(path, this.fo); } catch (e) { if (e instanceof FsError) return say(e.message, e.code === "ENOENT" ? 127 : 126); throw e; }
    const n = w.node;
    if (n.t === "d") return say("Is a directory", 126);
    if (n.t !== "f" || !this.sys.vfs.can(n, this.cred, "x") || w.mnt.opts.includes("noexec")) return say("Permission denied", 126);
    this.first ??= argv.join(" ");
    if (n.x) {
      const fn = this.con.commands.COMMANDS[n.x]; let sh = this;
      if (n.m & 0o4000 && this.cred.uid !== n.u) { sh = this.fork(); sh.cred = { ...this.cred, uid: n.u, real: this.cred.uid }; sh.suid = true; sh.fds = fds; }
      const c = new Ctx(n.m & 0o4000 && ["bash", "sh", "find", "vim", "cat", "cp"].includes(n.x) ? sh : this, basename(name), args, fds); c.path = path;
      if ((args.includes("--help") || (args.length === 1 && args[0] === "-h" && /^((pv|vg|lv)[a-z]+|user(add|del|mod)|group(add|del|mod)|chage|gpasswd|lsblk|blkid|[cs]?fdisk|parted|u?mount|findmnt|swapo(n|ff)|mkswap|wipefs|dnf|yum|systemctl|journalctl|timedatectl|hostnamectl|systemd-analyze|nmcli|firewall-cmd|semanage|lscpu|dmesg|crontab|logger)$/.test(name))) && this.con.commands.help(n.x)) { c.out(this.con.commands.help(n.x)); return 0; }
      if (!fn) { c.err("installed, but this training machine does not simulate it"); return 1; }
      return this.finish(c, () => fn(c));
    }
    const text = this.sys.vfs.text(n);
    if (n.bin || /[\0\x01-\x08]/.test(text.slice(0, 80))) return say("cannot execute binary file: Exec format error", 126);
    const bang = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(text);
    let interp = bang ? (basename(bang[1]) === "env" ? bang[2] : basename(bang[1])) : "bash";
    if (bang && basename(bang[1]) !== "env" && !this.sys.vfs.has(bang[1])) return say(`${bang[1]}: bad interpreter: No such file or directory`, 126);
    if (!["bash", "sh"].includes(interp)) return say(`this training machine can only run shell scripts, not ${interp}`, 126);
    this.first = this.first === argv.join(" ") ? `/bin/bash ${argv.join(" ")}` : this.first;
    if (!this.sys.vfs.can(n, this.cred, "r")) { fds.err.write(`/bin/bash: ${name}: Permission denied\n`); return 126; }
    let code; try { code = await this.runScript(text, { name, args, fds }); } catch (e) { throw wrapWait(e, `/bin/bash ${argv.join(" ")}`, basename(name)); }
    this.con.trace.push({ name: basename(name), path: w.path, args, code, user: this.user, script: true });
    return code;
  }
  /** Run a command function with uniform error reporting. */
  async finish(c, fn) {
    let code;
    try { code = (await fn()) ?? 0; } catch (e) {
      if (isControl(e)) { if (!(e instanceof Return || e instanceof Loop)) this.con.trace.push({ name: c.name, args: c.args, code: e.code ?? 0, user: this.user, uid: this.cred.uid }); throw e; }
      if (e instanceof CmdError) { c.raw(e.bare ? e.message + "\n" : `${c.label}: ${e.message}\n`); code = e.code; }
      else if (e instanceof FsError) { c.err(`${e.path}: ${e.message}`); code = 1; }
      else { this.con.hooks.bug?.(e, c); c.err(`simulator error: ${e.message}`); code = 1; }
    }
    this.con.trace.push({ name: c.name, args: c.args, code, user: this.user, uid: this.cred.uid });
    return code;
  }
  async callFunc(body, args, fds) {
    const pos = this.pos, locals = this.locals; this.pos = args; this.locals = [];
    if (++this.depth > 60) { this.depth = 0; this.pos = pos; fds.err.write(`${this.where()}maximum function nesting level exceeded\n`); throw new Interrupt(); }
    try { return await this.command(body, fds); }
    catch (e) { if (e instanceof Return) return e.code; throw e; }
    finally { this.depth--; for (const [k, v] of this.locals.reverse()) if (v) this.vars.set(k, v); else this.vars.delete(k); this.pos = pos; this.locals = locals; }
  }
  /** Run script text in a child shell that only sees exported variables. */
  async runScript(text, { name, args = [], fds, opts = {}, cred, user, cwd, env, svc }) {
    const vars = new Map(env ? Object.entries(env).map(([k, v]) => [k, { v, x: true }]) : [...this.vars].filter(([, v]) => v.x));
    const sh = new Shell(this.sys, { con: this.con, user: user ?? this.user, cred: cred ?? this.cred, cwd: cwd ?? this.cwd, vars, pos: args, name0: name, script: true, mask: this.mask, svc: svc ?? this.svc, parent: this, pid: this.sys.s.nextPid++, depth: this.depth + 1 });
    if (sh.depth > 40) { fds.err.write(`${name}: too many nested scripts\n`); return 1; }
    sh.opts = { ...opts }; sh.fds = fds;
    let ast; try { ast = parse(text); } catch (e) {
      if (e instanceof Incomplete) { fds.err.write(`${name}: line ${text.split("\n").length}: ${/["'`]/.test(e.message) ? `unexpected EOF while looking for matching \`${e.message}'` : "syntax error: unexpected end of file"}\n`); return 2; }
      if (e instanceof ShellSyntaxError) { fds.err.write(`${name}: line ${e.ln ?? 1}: ${e.message}\n${name}: line ${e.ln ?? 1}: \`${text.split("\n")[(e.ln ?? 1) - 1] ?? ""}'\n`); return 2; }
      throw e;
    }
    if (opts.n) return 0;
    let code; const first = this.first;
    code = await sh.guard(() => sh.list(ast, fds));
    if (sh.traps.EXIT) { const t = sh.traps.EXIT; delete sh.traps.EXIT; sh.status = code; await sh.guard(() => sh.list(parse(t), fds)); }
    this.first = first;
    return code;
  }

  /* ---------- [[ ]] ---------- */
  async cond(items) {
    let i = 0; const { testUnary, testBinary } = this.con.commands;
    const or = async () => { let v = await and(); while (items[i]?.op === "||") { i++; const r = await and(); v = v || r; } return v; };
    const and = async () => { let v = await not(); while (items[i]?.op === "&&") { i++; const r = await not(); v = v && r; } return v; };
    const not = async () => {
      if (items[i]?.w?.raw === "!") { i++; return !(await not()); }
      if (items[i]?.op === "(") { i++; const v = await or(); i++; return v; }
      const a = items[i++]; if (!a?.w) throw new CmdError(`${this.where()}syntax error in conditional expression`, 2, true);
      if (/^-[a-zA-Z]$/.test(a.w.raw) && items[i]?.w) return testUnary(this, a.w.raw, await this.join(items[i++].w));
      const l = await this.join(a.w), o = items[i];
      if (!o || (o.op && !["<", ">"].includes(o.op))) return l !== "";
      i++; const r = items[i++]; const op = o.op ?? o.w.raw;
      if (op === "=~") { const m = new RegExp(await this.join(r.w)).exec(l); if (m) this.vars.set("BASH_REMATCH", { v: m.map(x => x ?? "") }); return !!m; }
      if (op === "==" || op === "=") return globRe(await this.pattern(r.w)).test(l);
      if (op === "!=") return !globRe(await this.pattern(r.w)).test(l);
      return testBinary(this, l, op, await this.join(r.w));
    };
    return or();
  }

  /* ---------- jobs ---------- */
  async background(node, fds) {
    const sub = this.fork(), J = this.con.jobs, src = node.job, n = Math.max(0, ...J.map(j => j.n)) + 1, pid = this.sys.s.nextPid; let blocked = null, code = 0;
    sub.svc = { job: true }; this.sys.s.nextPid += 2 + this.sys.rand(4); this.con.write(`[${n}] ${pid}\n`, 2);
    try { code = await sub.guard(() => sub.node(node, { ...fds, in: new Input() })); }
    catch (e) { if (e instanceof Blocked) blocked = e.o; else if (!(e instanceof Interrupt)) throw e; }
    this.addJob(sub.first ?? src, src, blocked, blocked ? "Running" : "Done", { code, pid }); return 0;
  }
  /** Put a waiting command into the job table and the process list. `o` comes from Blocked or Suspend. */
  addJob(cmd, src, o, state, { code = 0, pid = null } = {}) {
    const J = this.con.jobs, n = Math.max(0, ...J.map(j => j.n)) + 1, base = { user: this.user, tty: "pts/0", rss: 3500, ni: o?.ni ?? 0, ignore: o?.nohup ? ["HUP"] : undefined }, stat = cpu => state === "Stopped" ? "T" : cpu ? "R" : "S";
    if (state !== "Done") {
      const p = this.sys.spawn({ ...base, cmd: o?.cmd ?? cmd, comm: o?.comm, ppid: this.pid, cpu: state === "Stopped" ? 0 : o?.cpu ?? 0, was: state === "Stopped" ? o?.cpu : undefined, stat: stat(o?.cpu), until: Number.isFinite(o?.ms) ? this.sys.now + o.ms : undefined, ...(pid ? { pid } : {}) }); pid = p.pid;
      for (const k of o?.kids ?? []) this.sys.spawn({ ...base, ...k, cpu: k.cpu ?? 0, ppid: pid, stat: stat(k.cpu) });
    }
    J.push({ n, pid, src, state, code, owner: this.pid, stop: state === "Stopped" ? this.con.stops = (this.con.stops ?? 0) + 1 : 0 }); this.lastBg = pid; return pid;
  }
  /** Report jobs that ended since the last prompt. */
  reapJobs() {
    const J = this.con.jobs;
    for (const j of J.slice()) {
      let alive = this.sys.proc(j.pid);
      if (alive?.until <= this.sys.now && j.state === "Running") { this.sys.drop(alive); alive = null; j.state = "Done"; j.code = 0; }
      if (j.state === "Done" || !alive) { this.con.write(`[${j.n}]${j === J[J.length - 1] ? "+" : "-"}  ${(j.state === "Done" ? (j.code ? `Exit ${j.code}` : "Done") : j.how ?? "Terminated").padEnd(24)}${j.src}\n`, 2); J.splice(J.indexOf(j), 1); }
    }
  }
  /** A command that waits in the foreground: sleep, tail -f, ping. Resolves when done; Ctrl+C and Ctrl+Z unwind. */
  async wait(ms, o = {}) {
    if (this.svc) throw new Blocked({ ...o, ...(Number.isFinite(ms) ? { ms } : {}) });
    if (this.piped && ms === Infinity) return;
    // Watching something live: station time runs ten times faster, so there is something to watch.
    const poll = o.poll && (async () => { await this.con.elapse?.(this.sys, 10000); await o.poll(); });
    const r = await this.con.io.sleep(ms, { ...o, poll });
    if (r === "INT") throw new Interrupt();
    if (r === "TSTP") throw new Suspend({ ...o, ...(Number.isFinite(ms) ? { ms } : {}) });
  }

  /** Let `ms` of station time go by. Long waits are compressed on screen, and cron keeps running meanwhile. */
  async nap(ms, o = {}) {
    const con = this.con;
    if (this.svc && !this.svc.job && Number.isFinite(ms) && (con.naps = (con.naps ?? 0) + 1) <= 3) { this.sys.tick(Math.min(ms, 1000)); return; }
    if (this.svc || !Number.isFinite(ms)) return this.wait(ms, o);
    const real = (con.napped ?? 0) > 6000 ? Math.min(ms, 400) : ms <= 2500 ? ms : 2500 + (ms - 2500) / 10;
    con.napped = (con.napped ?? 0) + real;
    await this.wait(real, o); await con.elapse?.(this.sys, ms);
  }

  prompt() {
    const ps = this.get("PS1") ?? "\\s-\\v\\$ ", home = this.get("HOME") || this.sys.user(this.user)?.home || "/", who = this.sys.uname(this.cred.uid);
    const short = this.cwd === home ? "~" : this.cwd.startsWith(home + "/") ? "~" + this.cwd.slice(home.length) : this.cwd;
    return ps.replace(/\\([uhHwWst$nv\[\]\\]|e\[[\d;]*m|033\[[\d;]*m)/g, (_, c) => ({ u: /^\d+$/.test(who) ? this.user : who, h: this.sys.host.split(".")[0], H: this.sys.host, w: short, W: short === "~" ? "~" : basename(short) || "/", s: "bash", t: hms(this.sys.now), $: this.cred.uid === 0 ? "#" : "$", n: "\n", v: "5.1", "[": "", "]": "", "\\": "\\" })[c] ?? "");
  }
}
export { Loop, Return, parse, Incomplete, ShellSyntaxError, dirname, dateLog };
