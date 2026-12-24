/** Commands that live inside bash itself. */
import { FsError, joinPath } from "../vfs.js";
import { sgr } from "../util.js";
import { CmdError, Exit, Interrupt, Loop, Return, Suspend, Input, Blocked } from "../shell/shell.js";
import { parse, wordsOf } from "../shell/parse.js";
import { umask } from "./perms.js";
import { echo, printf } from "./text.js";
import { MAN } from "../manual.js";

export const SIGS = { 1: "HUP", 2: "INT", 3: "QUIT", 4: "ILL", 6: "ABRT", 8: "FPE", 9: "KILL", 10: "USR1", 11: "SEGV", 12: "USR2", 13: "PIPE", 14: "ALRM", 15: "TERM", 17: "CHLD", 18: "CONT", 19: "STOP", 20: "TSTP", 28: "WINCH" };
export const sigOf = s => { const n = String(s).toUpperCase().replace(/^SIG/, ""); return n === "0" ? "0" : SIGS[n] ?? (Object.values(SIGS).includes(n) ? n : null); };
const HOW = { KILL: "Killed", HUP: "Hangup", INT: "Interrupt" };
/** Send a signal the way a user would, with permission checks. Returns an error text or null. */
export function send(c, pid, sig) {
  const p = c.sys.proc(pid); if (!p) return "No such process";
  if (!c.root && p.user !== c.sys.uname(c.cred.uid)) return "Operation not permitted";
  if (p.shell && c.sys === c.con.home) { if (["KILL", "HUP"].includes(sig)) throw new Exit(129); return null; }
  for (const j of c.con.jobs) if (j.pid === +pid) { if (sig === "CONT") j.state = "Running"; else if (sig === "STOP" || sig === "TSTP") j.state = "Stopped"; else j.how = HOW[sig] ?? "Terminated"; }
  c.sys.signal(+pid, sig); return null;
}
/** The current job and the one before it. A paused job comes first, the last one paused above all. Without any, it is the newest in the background. */
const plus = J => [...J].sort((a, b) => (b.state === "Stopped") - (a.state === "Stopped") || (b.stop ?? 0) - (a.stop ?? 0) || b.n - a.n);
const jobOf = (c, s) => { const J = c.con.jobs; if (!J.length) return null; if (s === undefined || /^%?[%+]?$/.test(s)) return plus(J)[0]; if (/^%?-$/.test(s)) return plus(J)[1] ?? J[0]; const m = /^%?(\d+)$/.exec(s); if (m) return J.find(j => j.n === +m[1]) ?? null; const k = s.replace(/^%/, ""); return J.find(j => k[0] === "?" ? j.src.includes(k.slice(1)) : j.src.startsWith(k)) ?? null; };
export async function kill(c) {
  const a = c.args.slice(); let sig = "TERM";
  if (!a.length) c.die("kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]", 2);
  if (a[0] === "-l" || a[0] === "-L") { if (a[1]) c.line(/^\d+$/.test(a[1]) ? SIGS[+a[1] % 128] ?? "" : Object.keys(SIGS).find(k => SIGS[k] === a[1].toUpperCase().replace("SIG", "")) ?? ""); else c.line(Object.entries(SIGS).map(([n, s], i) => `${n.padStart(2)}) SIG${s.padEnd(8)}${i % 5 === 4 ? "\n" : ""}`).join("").trimEnd()); return 0; }
  if (a[0] === "-s" || a[0] === "-n") { a.shift(); const x = a.shift(); sig = sigOf(x) ?? c.fail(`${x}: invalid signal specification`); } else if (/^-./.test(a[0]) && a[0] !== "--") { const x = a.shift().slice(1); sig = sigOf(x) ?? c.fail(`${x}: invalid signal specification`); } if (a[0] === "--") a.shift();
  let code = 0; for (const x of a) {
    let pid = x; if (x[0] === "%") { const j = jobOf(c, x); if (!j) { c.err(`${x}: no such job`); code = 1; continue; } pid = j.pid; } else if (!/^-?\d+$/.test(x)) { c.err(`${x}: arguments must be process or job IDs`); code = 1; continue; }
    const e = send(c, pid, sig); if (e) { c.err(`(${pid}) - ${e}`); code = 1; }
  }
  return code;
}

/* ---------- test ---------- */
export function testUnary(sh, op, v) {
  const fo = sh.fo, vfs = sh.sys.vfs, n = f => vfs.get(v, { ...fo, ...f });
  switch (op) {
    case "-z": return v === ""; case "-n": return v !== ""; case "-v": return sh.get(v) !== undefined; case "-t": return !sh.piped;
    case "-e": case "-a": return !!n(); case "-f": return n()?.t === "f"; case "-d": return n()?.t === "d"; case "-L": case "-h": return n({ follow: false })?.t === "l"; case "-b": return n()?.t === "b"; case "-c": return n()?.t === "c"; case "-S": return n()?.t === "s"; case "-p": return false;
    case "-s": { const x = n(); return !!x && (x.t === "d" || vfs.size(x) > 0); } case "-r": case "-w": case "-x": { const x = n(); return !!x && vfs.can(x, sh.cred, op[1]); }
    case "-u": return !!(n()?.m & 0o4000); case "-g": return !!(n()?.m & 0o2000); case "-k": return !!(n()?.m & 0o1000); case "-O": return n()?.u === sh.cred.uid; case "-G": return n()?.g === sh.cred.gid; case "-o": return !!sh.opts[v] || (v === "errexit" && !!sh.opts.e);
  }
  throw new CmdError(`${sh.where()}[: ${op}: unary operator expected`, 2, true);
}
export function testBinary(sh, l, op, r) {
  const m = { "-eq": (a, b) => a === b, "-ne": (a, b) => a !== b, "-lt": (a, b) => a < b, "-le": (a, b) => a <= b, "-gt": (a, b) => a > b, "-ge": (a, b) => a >= b }[op];
  if (m) { for (const x of [l, r]) if (!/^\s*[-+]?\d+\s*$/.test(x)) { const n = sh.get(x); if (n !== undefined && /^\d+$/.test(n)) continue; throw new CmdError(`${sh.where()}[: ${x}: integer expression expected`, 2, true); } const v = x => /^\s*[-+]?\d+\s*$/.test(x) ? +x : +sh.get(x); return m(v(l), v(r)); }
  switch (op) {
    case "=": case "==": return l === r; case "!=": return l !== r; case "<": return l < r; case ">": return l > r;
    case "-nt": case "-ot": case "-ef": { const a = sh.sys.vfs.get(l, sh.fo), b = sh.sys.vfs.get(r, sh.fo); return op === "-ef" ? a === b : op === "-nt" ? !!a && (!b || a.mt > b.mt) : !!b && (!a || a.mt < b.mt); }
  }
  throw new CmdError(`${sh.where()}[: ${op}: binary operator expected`, 2, true);
}
const BIN = new Set(["=", "==", "!=", "<", ">", "-eq", "-ne", "-lt", "-le", "-gt", "-ge", "-nt", "-ot", "-ef"]);
export function test(c) {
  const a = c.args.slice(); if (c.name === "[") { if (a.pop() !== "]") c.fail("missing `]'", 2); } let i = 0; const sh = c.sh;
  const or = () => { let v = and(); while (a[i] === "-o") { i++; const r = and(); v = v || r; } return v; }, and = () => { let v = not(); while (a[i] === "-a") { i++; const r = not(); v = v && r; } return v; };
  const not = () => { if (a[i] === "!" && a.length > i + 1) { i++; return !not(); } if (a[i] === "(" && a.length > i + 2) { i++; const v = or(); if (a[i++] !== ")") c.fail("`)' expected", 2); return v; } if (BIN.has(a[i + 1]) && a.length > i + 2) { const v = testBinary(sh, a[i], a[i + 1], a[i + 2]); i += 3; return v; } if (/^-[a-zA-Z]$/.test(a[i] ?? "") && a.length > i + 1 && a[i + 1] !== "-a" && a[i + 1] !== "-o") { const v = testUnary(sh, a[i], a[i + 1]); i += 2; return v; } return a[i++] !== "" && a[i - 1] !== undefined; };
  if (!a.length) return 1; if (a.length === 2 && BIN.has(a[0])) c.fail(`${a[0]}: unary operator expected`, 2);
  const v = or(); if (i < a.length) c.fail("too many arguments", 2); return +!v;
}

/* ---------- moving around ---------- */
function cd(c) {
  const sh = c.sh, a = c.args.filter(x => x !== "-L" && x !== "-P"), phys = c.args.includes("-P"); if (a.length > 1) c.fail("too many arguments");
  let to = a[0]; if (to === undefined) { to = sh.get("HOME") ?? c.fail("HOME not set"); } if (to === "-") { if (!sh.old) c.fail("OLDPWD not set"); to = sh.old; c.line(to); } if (to === "") return 0;
  let path = joinPath(c.cwd, to), w; try { w = c.vfs.walk(path, { cred: c.cred }); } catch (e) { if (!(e instanceof FsError)) throw e; c.fail(`${to}: ${e.message}`); }
  if (w.node.t !== "d") c.fail(`${to}: Not a directory`); if (!c.vfs.can(w.node, c.cred, "x")) c.fail(`${to}: Permission denied`);
  if (phys) path = w.path; sh.old = sh.cwd; sh.cwd = path; const p = !sh.svc && !sh.script && !sh.parent && c.sys.proc(sh.pid); if (p) p.cwd = w.path; return 0;
}
const setVars = (c, o = {}) => { for (const a of c.args) { const m = /^([A-Za-z_]\w*)(\+?=(.*))?$/s.exec(a); if (!m) { if (a[0] === "-") continue; c.err(`\`${a}': not a valid identifier`); return 1; } if (m[2]) c.sh.set(m[1], (m[2][0] === "+" ? c.sh.get(m[1]) ?? "" : "") + m[3], o); else if (c.sh.vars.has(m[1])) Object.assign(c.sh.vars.get(m[1]), o); else if (!o.x) c.sh.vars.set(m[1], { v: "", ...o }); } return 0; };
function export_(c) { if (!c.args.length || c.args[0] === "-p") { for (const [k, v] of [...c.sh.vars].filter(([, v]) => v.x).sort((a, b) => a[0] < b[0] ? -1 : 1)) c.line(`declare -x ${k}="${v.v}"`); return 0; } if (c.args[0] === "-n") { for (const k of c.args.slice(1)) if (c.sh.vars.has(k)) c.sh.vars.get(k).x = false; return 0; } return setVars(c, { x: true }); }
function declare(c) {
  const o = {}; while (/^[-+][aAirxgpfFlu]+$/.test(c.args[0] ?? "")) for (const k of c.args.shift().slice(1)) o[k] = true;
  if (o.f || o.F) { for (const k of c.sh.funcs.keys()) c.line(`declare -f ${k}`); return 0; }
  if (!c.args.length || o.p) { for (const [k, v] of c.sh.vars) if (!c.args.length || c.args.includes(k)) c.line(Array.isArray(v.v) ? `declare -a ${k}=(${v.v.map((x, i) => `[${i}]="${x}"`).join(" ")})` : `declare -${v.ro ? "r" : v.x ? "x" : "-"} ${k}="${v.v}"`); return 0; }
  if (c.sh.locals && !o.g) for (const a of c.args) { const k = a.split("=")[0]; c.sh.locals.push([k, c.sh.vars.get(k)]); } if (o.a) { for (const k of c.args) if (!k.includes("=")) c.sh.vars.set(k, { v: [] }); return 0; }
  return setVars(c, { ...(o.x ? { x: true } : {}), ...(o.r ? { ro: true } : {}) });
}
function local(c) { if (!c.sh.locals) c.fail("can only be used in a function"); for (const a of c.args) { const m = /^([A-Za-z_]\w*)(?:=(.*))?$/s.exec(a); if (!m) continue; c.sh.locals.push([m[1], c.sh.vars.get(m[1])]); c.sh.vars.set(m[1], { v: m[2] ?? "" }); } return 0; }
function alias(c) {
  if (!c.args.length || c.args[0] === "-p") { for (const [k, v] of [...c.sh.alias].sort()) c.line(`alias ${k}='${v}'`); return 0; } let code = 0;
  for (const a of c.args) { const i = a.indexOf("="); if (i > 0) c.sh.alias.set(a.slice(0, i), a.slice(i + 1)); else if (c.sh.alias.has(a)) c.line(`alias ${a}='${c.sh.alias.get(a)}'`); else { c.err(`${a}: not found`); code = 1; } } return code;
}
async function source(c) {
  if (!c.args.length) c.die(`${c.label}: filename argument required`, 2); const [f, ...rest] = c.args; let text;
  try { text = c.vfs.read(f.includes("/") || c.vfs.has(joinPath(c.cwd, f)) ? f : c.sh.which(f) ?? f, c.fo); } catch (e) { if (!(e instanceof FsError)) throw e; c.raw(`${c.sh.where()}${f}: ${e.message}\n`); return 1; }
  const pos = c.sh.pos; if (rest.length) c.sh.pos = rest; try { return await c.sh.list(parse(text), c.fds); } catch (e) { if (e instanceof Return) return e.code; throw e; } finally { if (rest.length) c.sh.pos = pos; }
}
async function read(c) {
  const o = c.opt("rp:sa:n:t:d:u:eN:", {}, { stop: true }), names = o._.length ? o._ : ["REPLY"], most = o.n ?? o.N; let l = c.stdin.tty ? await c.con.ask(o.p ?? "", { hidden: o.s }) : await c.stdin.readLine(); if (o.s && c.stdin.tty) c.con.write("\n", 2);
  if (o.d !== undefined && !c.stdin.tty && l !== null) { const stop = o.d[0] ?? "\0"; for (let x; !l.includes(stop) && (x = await c.stdin.readLine()) !== null;) l += "\n" + x; l = l.split(stop)[0]; } if (most !== undefined && l !== null) l = l.slice(0, +most);
  if (l === null) { for (const n of names) c.sh.set(n, ""); return 1; } const s = o.r ? l : l.replace(/\\(.)/g, "$1"), ifs = c.sh.get("IFS") ?? " \t\n";
  if (o.a) { c.sh.set(o.a, s.trim().split(/\s+/).filter(Boolean)); return 0; } if (names.length === 1) { c.sh.set(names[0], ifs === "" ? s : /^\s+$/.test(ifs) ? s.trim() : s); return 0; }
  const soft = /^\s+$/.test(ifs); let rest = soft ? s.trim() : s; names.forEach((n, i) => { if (i === names.length - 1) { c.sh.set(n, rest); return; } const m = (soft ? /\s+/ : new RegExp(`[${ifs.replace(/[\]\\^-]/g, "\\$&")}]`)).exec(rest); if (!m) { c.sh.set(n, rest); rest = ""; } else { c.sh.set(n, rest.slice(0, m.index)); rest = rest.slice(m.index + m[0].length); } }); return 0;
}
function set(c) {
  const a = c.args.slice(), O = c.sh.opts, LONG = { errexit: "e", nounset: "u", xtrace: "x", pipefail: "pipefail", noglob: "f", noexec: "n" }; if (!a.length) { for (const [k, v] of [...c.sh.vars].sort((x, y) => x[0] < y[0] ? -1 : 1)) c.line(`${k}=${Array.isArray(v.v) ? `(${v.v.join(" ")})` : /^[\w\/:.@-]*$/.test(v.v) ? v.v : `'${v.v}'`}`); return 0; }
  while (a.length) { const x = a.shift(); if (x === "--") { c.sh.pos = a; return 0; } if (!/^[-+]./.test(x)) { c.sh.pos = [x, ...a]; return 0; } for (const k of x.slice(1)) { if (k === "o") { const n = a.shift(); if (!n) { for (const [l, s] of Object.entries(LONG)) c.line(`${l.padEnd(15)}\t${O[s] ? "on" : "off"}`); return 0; } if (!LONG[n] && !["vi", "emacs", "noclobber", "history"].includes(n)) c.fail(`${n}: invalid option name`, 2); O[LONG[n] ?? n] = x[0] === "-"; } else if ("euxfnvmbhC".includes(k)) O[k] = x[0] === "-"; else c.fail(`-${k}: invalid option\nset: usage: set [-abefhkmnptuvxBCHP] [-o option-name] [--] [arg ...]`, 2); } } return 0;
}
function type(c) {
  const t = c.args.includes("-t"), all = c.args.includes("-a"), P = c.args.includes("-p") || c.args.includes("-P"); let code = 0;
  for (const n of c.args.filter(a => a[0] !== "-")) {
    const out = []; if (!P) { if (c.sh.alias.has(n)) out.push(["alias", `${n} is aliased to \`${c.sh.alias.get(n)}'`]); if (/^(if|then|else|elif|fi|for|while|until|do|done|case|esac|function|time|in|\{|\}|!|\[\[|\]\])$/.test(n)) out.push(["keyword", `${n} is a shell keyword`]); if (c.sh.funcs.has(n)) out.push(["function", `${n} is a function`]); if (BUILTINS[n]) out.push(["builtin", `${n} is a shell builtin`]); }
    const p = n.includes("/") ? (c.vfs.has(n) ? n : null) : c.sh.which(n); if (p) out.push(["file", P ? p : `${n} is ${p}`]); if (!out.length) { if (!t) c.err(`${n}: not found`); code = 1; continue; } for (const x of all ? out : out.slice(0, 1)) c.line(t ? x[0] : x[1]);
  }
  return code;
}
async function command(c) {
  const a = c.args.slice(); if (a[0] === "-v" || a[0] === "-V") { let code = 0; for (const n of a.slice(1)) { const p = c.sh.alias.has(n) ? `alias ${n}='${c.sh.alias.get(n)}'` : c.sh.funcs.has(n) || BUILTINS[n] ? n : c.sh.which(n); if (p) c.line(a[0] === "-V" ? `${n} is ${p}` : p); else { if (a[0] === "-V") c.err(`${n}: not found`); code = 1; } } return code; }
  if (!a.length) return 0; if (BUILTINS[a[0]]) { c.args = a.slice(1); c.name = a[0]; return BUILTINS[a[0]](c); } return c.sh.invoke(a, c.fds, { external: true });
}
/* ---------- jobs ---------- */
/** Wait in the foreground until these jobs are over. Jobs without a known end run until Ctrl+C. */
async function finish(c, J) { const P = J.map(j => c.sys.proc(j.pid)).filter(Boolean), end = Math.max(...P.map(p => p.until ?? Infinity)); if (!P.length) return; await c.sh.nap(Math.max(0, end - c.sys.now)); P.forEach(p => c.sys.drop(p)); }
const jobLine = (c, j, pid) => { const i = plus(c.con.jobs).indexOf(j); return `[${j.n}]${["+", "-"][i] ?? " "}  ${pid ? j.pid + " " : ""}${j.state.padEnd(24)}${j.src}${j.state === "Running" ? " &" : ""}`; };
function jobs(c) { const J = c.con.jobs.filter(j => j.state === "Done" || c.sys.proc(j.pid)); for (const j of J) if (c.args.includes("-p")) c.line(j.pid); else c.line(jobLine(c, j, c.args.includes("-l"))); return 0; }
function bg(c) { const j = jobOf(c, c.args[0]); if (!j) c.fail(`${c.args[0] ?? "current"}: no such job`); if (j.state === "Running") { c.err(`job ${j.n} already in background`); return 0; } j.state = "Running"; c.sys.signal(j.pid, "CONT"); c.line(`[${j.n}]+ ${j.src} &`); return 0; }
async function fg(c) {
  const j = jobOf(c, c.args[0]); if (!j) c.fail(`${c.args[0] ?? "current"}: no such job`); c.line(j.src); c.sys.signal(j.pid, "CONT"); j.state = "Running";
  try { await finish(c, [j]); c.con.jobs.splice(c.con.jobs.indexOf(j), 1); } catch (e) { if (e instanceof Suspend) { j.state = "Stopped"; j.stop = c.con.stops = (c.con.stops ?? 0) + 1; c.sys.signal(j.pid, "TSTP"); c.con.write("^Z\n" + jobLine(c, j) + "\n", 2); return 148; } if (e instanceof Interrupt) { c.con.jobs.splice(c.con.jobs.indexOf(j), 1); c.sys.signal(j.pid, "KILL"); } throw e; }
  return 0;
}
async function getopts(c) {
  const [spec, name, ...rest] = c.args, a = rest.length ? rest : c.sh.pos, sh = c.sh; let i = +(sh.get("OPTIND") ?? 1), k = sh.optK ?? 1; const x = a[i - 1]; if (!x || x[0] !== "-" || x === "-" || x === "--") { sh.set(name, "?"); return 1; }
  const ch = x[k], at = spec.replace(/^:/, "").indexOf(ch), next = () => { if (k + 1 < x.length) sh.optK = k + 1; else { sh.optK = 1; i++; } }; if (at < 0) { next(); sh.set(name, "?"); sh.set("OPTARG", ch); if (spec[0] !== ":") c.raw(`${sh.name0}: illegal option -- ${ch}\n`); }
  else if (spec.replace(/^:/, "")[at + 1] === ":") { const v = x.slice(k + 1) || a[i]; i += x.slice(k + 1) ? 1 : 2; sh.optK = 1; if (v === undefined) { sh.set(name, spec[0] === ":" ? ":" : "?"); sh.set("OPTARG", ch); if (spec[0] !== ":") c.raw(`${sh.name0}: option requires an argument -- ${ch}\n`); } else { sh.set("OPTARG", v); sh.set(name, ch); } } else { next(); sh.set(name, ch); } sh.set("OPTIND", i); return 0;
}
function history(c) {
  const H = c.con.history; if (c.args[0] === "-c") { H.length = 0; return 0; } if (c.args[0] === "-d") { H.splice(+c.args[1] - 1, 1); return 0; } if (c.args[0] === "-w" || c.args[0] === "-a") return 0; const n = c.args[0] ? +c.args[0] : H.length; if (Number.isNaN(n)) c.fail(`${c.args[0]}: numeric argument required`); H.slice(-n || H.length).forEach((l, i) => c.line(`${String(H.length - Math.min(n, H.length) + i + 1).padStart(5)}  ${l}`)); return 0;
}
const code = (c, d) => { const v = c.args[0]; if (v === undefined) return d; if (!/^[-+]?\d+$/.test(v)) { c.err(`${v}: numeric argument required`); return 2; } return +v & 255; };
export const BUILTINS = {
  cd, pwd: c => c.line(c.args.includes("-P") ? c.vfs.find(c.cwd)?.path ?? c.cwd : c.cwd), echo, printf, test, "[": test, true: () => 0, false: () => 1, ":": () => 0, export: export_, declare, typeset: declare, local, readonly: c => setVars(c, { ro: true }), alias, source, ".": source, read, set, type, command, jobs, bg, fg, kill, umask, history, getopts,
  unset: c => { for (const k of c.args) if (k === "-f") continue; else if (c.args.includes("-f")) c.sh.funcs.delete(k); else if (k !== "-v") { if (c.sh.vars.get(k)?.ro) { c.err(`${k}: cannot unset: readonly variable`); return 1; } if (!c.sh.vars.delete(k)) c.sh.funcs.delete(k); } return 0; },
  unalias: c => { if (c.args[0] === "-a") { c.sh.alias.clear(); return 0; } let r = 0; for (const k of c.args) if (!c.sh.alias.delete(k)) { c.err(`${k}: not found`); r = 1; } return r; },
  shift: c => { const n = +(c.args[0] ?? 1); if (n > c.sh.pos.length) return 1; c.sh.pos = c.sh.pos.slice(n); return 0; },
  exit: c => { throw new Exit(code(c, c.sh.status)); }, logout: c => { throw new Exit(code(c, c.sh.status)); }, return: c => { throw new Return(code(c, c.sh.status)); },
  break: c => { throw new Loop("break", +(c.args[0] ?? 1)); }, continue: c => { throw new Loop("continue", +(c.args[0] ?? 1)); },
  eval: c => c.sh.list(parse(c.args.join(" ")), c.fds), exec: async c => { if (!c.args.length) return 0; let r; try { r = await c.sh.invoke(c.args, c.fds, { external: true }); } catch (e) { if (e instanceof Blocked || e instanceof Suspend) e.o = { cmd: c.args.join(" "), ...e.o, replaced: true }; throw e; } throw new Exit(r); },
  trap: c => { if (!c.args.length || c.args[0] === "-p") { for (const [k, v] of Object.entries(c.sh.traps)) c.line(`trap -- '${v}' ${k}`); return 0; } const [cmd, ...sg] = c.args; for (const s of sg) { const k = s === "0" ? "EXIT" : sigOf(s) ?? s.toUpperCase(); if (cmd === "-") delete c.sh.traps[k]; else c.sh.traps[k] = cmd; } return 0; },
  wait: async c => { const J = c.con.jobs.filter(j => j.state === "Running" && c.sys.proc(j.pid)); if (J.length) await finish(c, J); return 0; },
  disown: c => { const j = jobOf(c, c.args.find(a => a[0] !== "-")); if (j) { c.con.jobs.splice(c.con.jobs.indexOf(j), 1); const p = c.sys.proc(j.pid); if (p) p.ignore = ["HUP"]; } return 0; },
  let: c => { let v = 0; for (const a of c.args) v = c.sh.arith(a); return +!v; }, hash: () => 0, shopt: () => 0, ulimit: c => { c.line(c.args.includes("-a") ? "open files                          (-n) 1024\nmax user processes                  (-u) 15204\nstack size                  (kbytes, -s) 8192" : c.args.includes("-n") ? "1024" : "unlimited"); return 0; },
  mapfile: async c => { const o = c.opt("tn:s:O:"), t = await c.stdin.readAll(); let L = t.split("\n"); if (L[L.length - 1] === "") L.pop(); if (o.s) L = L.slice(+o.s); if (+o.n) L = L.slice(0, +o.n); c.sh.set(o._[0] ?? "MAPFILE", o.t ? L : L.map(l => l + "\n")); return 0; },
  help: c => { if (!c.args.length) { c.out(`Shell commands built into bash: cd, echo, export, alias, jobs, bg, fg, history, type, read, set, exit ...\nType \`help cd' for one of them, \`man ls' for any other command.\n`); return 0; } const t = c.con.commands.help(c.args[0]); if (!t || !BUILTINS[c.args[0]]) c.err(`no help topics match \`${c.args[0]}'.  Try \`man ${c.args[0]}'.`); else c.out(t); return t ? 0 : 1; },
  hint: c => { if (c.con.hooks.hint) c.con.hooks.hint(); else c.line("No mission is running, so there is nothing to hint at."); return 0; }
};
BUILTINS.readarray = BUILTINS.mapfile;
export { Input, MAN, sgr, wordsOf };
