/**
 * A desk: one terminal, one machine, one job. It joins the terminal to the simulator and to whatever
 * the player is doing (a mission, a recall prompt, a night shift, or nothing at all).
 */
import { Session } from "../sim/shell/repl.js";
import { Tty } from "../term/tty.js";
import { freshMachine } from "../sim/image.js";
import { play } from "./sound.js";
import { suggest } from "./notfound.js";

const nap = ms => new Promise(r => setTimeout(r, ms));
/** What the terminal says by itself when it only looks frozen. Each sentence comes once per desk, after a few quiet seconds. */
export const STUCK = {
  busy: "This keeps the screen until it is finished. Ctrl+C ends it, Ctrl+Z pauses it.",
  read: "This command reads what you type now. Ctrl+D on an empty line ends the text, Ctrl+C gives up.",
  more: "The > waits for the rest: a closing quote, a done, or the end word of a text. Ctrl+C starts over.",
  hidden: "What you type here does not show. That is normal. Enter sends it."
}, QUIET = 5e3;
/** Which of those moments is it? null for a normal prompt, an editor, or something that ends by itself soon. */
export function waiting({ screen, input: i, busy }) {
  if (screen) return null; if (i) return i.hidden ? "hidden" : i.kind === "command" ? i.cont ? "more" : null : !i.text && i.head.every(p => !p.t) ? "read" : null;
  return busy && busy.ms >= 2e4 ? "busy" : null;
}
export const LEAVE = ["You can't leave. The plane comes back in eight months.", "The door opens. It is minus fifty. You close the door.", "Logged out. Logged back in. There is nowhere else to go."];

export class Desk {
  /** hooks: after(record, sys), booted(result, sys), hint(), broken(error). calm = less motion, so effects are short. */
  constructor(hooks = {}, { calm = false, size } = {}) {
    this.hooks = hooks; this.calm = calm; this.left = 0; this.bugs = []; this.fx = null; this.last = Date.now();
    this.tty = new Tty({ ...size, hooks: { sound: play, typed: () => { this.last = Date.now(); play("key"); }, effect: (n, d) => this.effect(n, d), bug: e => this.bug(e) } });
    this.session = new Session(null, this.tty, {
      after: r => { this.last = Date.now(); return hooks.after?.(r, this.sys); }, booted: r => hooks.booted?.(r, this.sys), hint: () => hooks.hint?.(), bug: e => this.bug(e),
      notFound: (name, sh) => { const t = suggest(name, sh); if (t) this.later = t; }, noEvent: () => { this.later = "An ! looks into your history, even inside double quotes. Single quotes leave it alone."; }, leave: () => this.tty.note(LEAVE[this.left++ % LEAVE.length])
    });
    const key = this.tty.key.bind(this.tty); this.tty.key = k => { this.last = Date.now(); return key(k); };
    this.told = new Set(); this.watch = setInterval(() => this.look(), 1000); this.watch.unref?.();
    // The tip comes after the error message, not before it.
    const read = this.tty.readCommand.bind(this.tty); this.tty.readCommand = (...a) => { if (this.later) { this.tty.note(this.later); this.later = null; } return read(...a); };
  }
  get sys() { return this.session.sys; }
  get history() { return this.session.con.history; }
  bug(e) { this.bugs.push(e); console.error("simulator:", e); }
  /** Sit down at a machine. shell, jobs and history come from prepare() when steps were replayed. */
  async open({ sys, shell = {}, jobs = [], history = [], hello = "" } = {}) {
    const s = this.session; s.use(sys ?? await freshMachine(s.con)); if (hello) this.tty.write(hello); const sh = s.sys.s.emergency ? null : await s.login(); if (this.tty.dead) return this; if (sh) Object.assign(sh, shell); s.con.jobs = jobs; s.con.history = history;
    s.run(sh).catch(e => { this.bug(e); this.tty.note("The terminal stopped. Use Rewind to get it back."); this.hooks.broken?.(e); }); return this;
  }
  async effect(name, data) {
    const show = async (fx, ms) => { this.fx = { name: fx, data }; this.tty.touch(); await nap(this.calm ? Math.min(ms, 200) : ms); this.fx = null; this.tty.touch(); };
    if (name === "shutdown") { play("off"); await show("off", 900); this.tty.clear(); } else if (name === "boot") { play("boot"); await show("post", 700); this.tty.clear(); } else if (name === "train") { play("train"); await show("train", 4200); } else if (name === "warp") { play("warp"); await show("warp", 750); }
  }
  /** Is somebody sitting in front of a terminal that waits for something? Then say what it waits for. */
  look(now = Date.now()) { const w = this.fx || now - this.last < QUIET ? null : waiting(this.tty); if (!w || this.told.has(w)) return; this.told.add(w); this.tty.note(STUCK[w]); }
  close() { clearInterval(this.watch); this.tty.stop(); }
}
