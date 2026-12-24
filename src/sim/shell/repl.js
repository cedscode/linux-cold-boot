/** The interactive part of bash: prompt, history, job notices, nested shells, logins and reboots. */
import { Console, Exit, Incomplete, Interrupt, Reboot, Shell, ShellSyntaxError, Suspend, parse } from "./shell.js";
import { boot, elapse, settle } from "../systemd.js";
import { registry } from "../commands/index.js";
import { HOME, PLAYER } from "../../game/config.js";
import { openSession } from "../image.js";
import { sgr } from "../util.js";
import { heredocs } from "./parse.js";

/**
 * !! !$ !n !-n !word ^old^new. Returns { bad } when the event is not found.
 * Like bash, it leaves these alone: 'single quotes', \!, # comments, heredoc bodies, [!a], ${!x} and $!
 */
export function bang(line, H) {
  const last = H[H.length - 1] ?? "", w = last.split(/\s+/), skip = line.includes("<<") ? heredocs(line) : []; let hit = false, out = "", quoted = false;
  const q = /^\^([^^]+)\^([^^]*)\^?$/.exec(line); if (q) return { line: last.replace(q[1], q[2]), hit: true };
  for (let i = 0, to; i < line.length; i = to) {
    const c = line[i], rest = c => { const j = line.indexOf(c, i + 1); return j < 0 ? line.length : j; }, body = skip.find(([a, b]) => i >= a && i < b); to = i + 1;
    if (body) to = body[1];
    else if (c === "\\") to = i + 2;
    else if (c === "'" && !quoted) to = rest("'") + 1;
    else if (c === '"') quoted = !quoted;
    else if (c === "#" && !quoted && (!i || /[\s;&|()<>]/.test(line[i - 1]))) to = rest("\n");
    else if (c === "!" && !/(\[|\$|\$\{)$/.test(line.slice(0, i))) {
      const m = /^!(!|\$|\^|\*|-?\d+|[A-Za-z.\/][\w.\/-]*)/.exec(line.slice(i)), k = m?.[1];
      if (k) {
        const r = k === "!" ? last : k === "$" ? w[w.length - 1] : k === "^" ? w[1] : k === "*" ? w.slice(1).join(" ") : /^-?\d+$/.test(k) ? H[+k < 0 ? H.length + +k : +k - 1] : [...H].reverse().find(l => l.startsWith(k));
        if (r === undefined) return { bad: m[0] }; hit = true; out += r; to = i + m[0].length; continue;
      }
    }
    out += line.slice(i, to);
  }
  return { line: out, hit };
}

export class Session {
  constructor(sys, io, hooks = {}) { this.sys = sys; this.con = new Console(io, hooks); this.con.commands = registry; this.con.home = sys; this.con.nested = (sh, o) => this.repl(sh, o); this.con.login = (user, o) => this.login(user, o); this.con.elapse = (s, ms) => elapse(s, this.con, ms); }
  /** Swap in another machine (new mission, reset, resume). */
  use(sys) { this.sys = sys; this.con.home = sys; this.con.jobs = []; }
  /** A login shell, set up by the profile files on disk. */
  async login(user = PLAYER, { sys = this.sys, pid, quiet } = {}) {
    const u = sys.user(user), home = sys.vfs.isDir(u.home) ? u.home : "/", V = { HOME: u.home, USER: user, LOGNAME: user, SHELL: u.shell, TERM: "xterm-256color", SHLVL: "1", LANG: "en_US.UTF-8", PATH: "/usr/local/bin:/usr/bin:/usr/local/sbin:/usr/sbin", MAIL: `/var/spool/mail/${user}` };
    const sh = new Shell(sys, { con: this.con, user, cwd: home, pid: pid ?? sys.s.procs.find(p => p.shell)?.pid ?? sys.s.nextPid++, vars: new Map(Object.entries(V).map(([k, v]) => [k, { v, x: true }])) });
    sh.login = true; const term = sh.term, fds = quiet ? { in: term.in, out: { write() {} }, err: { write() {} } } : term;
    for (const f of ["/etc/profile", u.home + "/.bash_profile"]) if (sys.vfs.has(f)) { try { sh.fds = fds; await sh.guard(() => sh.list(parse(sys.vfs.cat(f)), fds)); } catch (e) { if (e instanceof ShellSyntaxError || e instanceof Incomplete) this.con.write(`-bash: ${f}: ${e.message}\n`, 2); else if (!(e instanceof Interrupt)) throw e; } }
    if (!sh.vars.has("PS1")) sh.set("PS1", "\\s-\\v\\$ "); if (!sh.alias.has("ls")) sh.alias.set("ls", "ls --color=auto"); return sh;
  }
  /** Read a full command, asking for more lines while quotes or blocks are open. */
  async readFull(sh) {
    let src = await this.con.io.readCommand(sh.prompt(), sh); if (src === null) return null; const stopped = { src: "", ast: null }; if (src === false) { sh.status = 130; return stopped; }
    for (;;) { try { const ast = parse(src); return { src, ast }; } catch (e) { if (e instanceof Incomplete) { const more = await this.con.io.readCommand("> ", sh, true); if (more === false) { sh.status = 130; return stopped; } if (more === null) { this.con.write("bash: syntax error: unexpected end of file\n", 2); return { src, ast: null, code: 2 }; } src += "\n" + more; continue; } if (e instanceof ShellSyntaxError) { this.con.write(`bash: ${e.message}\n`, 2); return { src, ast: null, code: 2 }; } throw e; } }
  }
  /** Run one line in a shell and tell the game what happened. */
  async runSrc(sh, src, ast) {
    const con = this.con; let code = 0, leave = null, reboot = null; con.mark(); con.src = src; con.spins = 0;
    try {
      if (ast === undefined) { try { ast = parse(src); } catch (e) { con.write(`bash: ${e.message}\n`, 2); ast = null; code = 2; } }
      if (ast) code = await sh.runLine(ast);
    } catch (e) {
      if (e instanceof Interrupt) { con.write("^C\n", 2); code = 130; } else if (e instanceof Suspend) { sh.addJob(sh.first ?? sh.now, sh.now, e.o, "Stopped"); const j = con.jobs[con.jobs.length - 1]; con.write(`^Z\n[${j.n}]+  ${"Stopped".padEnd(24)}${j.src}\n`, 2); code = 148; }
      else if (e instanceof Exit) leave = code = e.code; else if (e instanceof Reboot) reboot = e; else throw e;
    }
    delete sh.first; sh.status = code; await settle(sh.sys, con);
    try { await con.elapse(sh.sys, 4000); } catch (e) { if (!(e instanceof Reboot)) throw e; reboot ??= e; }   // a few seconds pass, cron may fire
    await con.hooks.after?.({ line: src, out: con.outBuf, err: con.errBuf, code, sh, trace: con.trace });
    if (reboot) throw reboot; return { code, leave };
  }
  /** Prompt, run, repeat, until the shell exits. Returns its exit code. */
  async repl(sh, { banner } = {}) {
    if (banner) this.con.write(banner);
    for (;;) {
      sh.reapJobs(); for (const m of sh.sys.s.wall?.splice(0) ?? []) this.con.write(m);
      const r = await this.readFull(sh); if (r === null) { this.con.write(sh.login ? "logout\n" : "exit\n"); return sh.status; }
      let { src, ast } = r; const b = src.includes("!") || src[0] === "^" ? bang(src, this.con.history) : null; if (b?.bad) { this.con.write(`bash: ${b.bad}: event not found\n`, 2); sh.status = 1; this.con.hooks.noEvent?.(b.bad); continue; }
      if (b?.hit) { src = b.line; ast = undefined; this.con.write(src + "\n"); } if (!src.trim()) continue; if (src[0] !== " ") this.con.history.push(src);
      if (r.code) { sh.status = r.code; this.con.mark(); await this.con.hooks.after?.({ line: src, out: "", err: "", code: 2, sh, trace: [] }); continue; }
      const x = await this.runSrc(sh, src, ast); if (x.leave !== null) { if (sh.login) this.con.write("logout\n"); return x.leave; }
    }
  }
  /** Power-cycle the machine and show the boot messages. */
  async coldBoot(kind = "reboot") {
    const { con, sys } = this; con.jobs = []; await con.io.effect?.("shutdown", kind); sys.tick(28000); const r = await boot(sys, con); await con.io.effect?.("boot");
    for (const [good, m] of r.lines) { con.write(`[${good ? sgr("32", "  OK  ") : sgr("31", "FAILED")}] ${m}\n`); await con.io.sleep(40, { boot: true }); } if (!r.emergency) openSession(sys); await con.io.effect?.("booted", r); await con.hooks.booted?.(r); return r;
  }
  /** The console loop: log in, work, survive reboots. Never returns unless stopped. */
  async run(sh0) {
    for (let sh = sh0; ; sh = null) {
      try {
        if (this.sys.s.emergency) { this.con.write("You are in emergency mode. After logging in, type \"journalctl -xb\" to view\nsystem logs, \"systemctl reboot\" to reboot, or \"exit\" to continue booting.\n"); sh = await this.login("root", { quiet: true }); await this.repl(sh); throw new Reboot(); }
        sh ??= await this.login(); await this.repl(sh); await this.con.hooks.leave?.(); this.con.jobs = [];
      } catch (e) { if (!(e instanceof Reboot)) throw e; await this.coldBoot(e.kind); }
    }
  }
}
export { HOME, elapse };
