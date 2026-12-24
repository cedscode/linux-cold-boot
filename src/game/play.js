/**
 * One mission being played: the machine, the terminal, the steps, the hints and the clock.
 * No React in here, so a test can sit down and type a whole mission.
 */
import { Desk } from "./desk.js";
import { MissionRun } from "./run.js";
import { play } from "./sound.js";

const HELLO = ["I'm here. Press F1 when you want a question.", "Nothing on this server bites. Boz does.", "Take your time. The plane is eight months away.", "Read the message. Then try something. Anything.", "Wrong commands are free. So are hints.", "I would type it for you, but: flippers."];
/** For another round: the explanations are folded away. */
const ONCE_MORE = ["You have done this before. Let your fingers try first.", "Same job, no explanations. See how much is still there.", "From memory this time. Looking it up is fine, it just comes back sooner.", "Your head may have forgotten. Your fingers may not."];
const LOST = "I think the machine is broken. That happens. Rewind puts it back to the start of this step.";
const IDLE = 75e3, MISSES = 3;
/** Gone past repair: the system disk was overwritten, or somebody typed rm -rf / and meant it. */
const wrecked = sys => !!sys.s.dead || !sys.vfs.has("/usr/bin/bash") || !sys.vfs.has("/etc/passwd");

export class Play {
  /** saved: { done: [bool], hints: [n], looks: [bool], secs } from an earlier visit. again: it was finished before, so this round is from memory. teach: new commands are explained next to the terminal. */
  constructor(mission, { saved = null, calm = false, again = false, teach = true, onSave, onWin } = {}) {
    const n = mission.steps.length; this.m = mission; this.calm = calm; this.again = again; this.onSave = onSave; this.onWin = onWin; this.subs = new Set(); this.v = 0; this.subscribe = f => { this.subs.add(f); return () => this.subs.delete(f); };
    this.done = saved?.done?.length === n ? saved.done.slice() : Array(n).fill(false); this.hints = Array.from({ length: n }, (_, i) => saved?.hints?.[i] ?? 0); this.looks = Array.from({ length: n }, (_, i) => !!saved?.looks?.[i]); this.secs = saved?.secs ?? 0; this.i = Math.max(0, this.done.indexOf(false)); this.resumed = this.done.some(Boolean);
    let h = 0; for (const c of mission.id) h = h * 31 + c.charCodeAt(0) | 0; this.say = { kind: "hello", text: this.resumed ? "Welcome back. The finished steps are already done on this machine." : again ? ONCE_MORE[Math.abs(h) % ONCE_MORE.length] : mission.id === "a1" ? teach ? "The card marked New explains the command. Type it into the terminal, and press Enter." : "Type a command into the terminal, and press Enter. For a hint there is F1." : HELLO[Math.abs(h) % HELLO.length] }; this.mood = "idle"; this.hit = 0; this.ready = false; this.won = false; this.desk = null; this.misses = 0; this.typed = false;
  }
  touch() { this.v++; for (const f of this.subs) f(); }
  get step() { return this.m.steps[this.i] ?? null; }
  get left() { return this.done.filter(d => !d).length; }
  /** Prepare the machine and sit down. Also used to rewind: it starts again at the current step. */
  async open() {
    this.closed = false; const mine = this.run = new MissionRun(this.m, { pass: (i, s, gone) => this.passed(i, s, gone), near: (t, harm) => this.missed(t, harm), win: () => { this.won = true; }, bug: e => this.desk?.bug(e) }); this.ready = false; this.desk?.close(); this.desk = null; this.lost = false; this.touch();
    const p = await mine.start(this.done); if (this.closed || this.run !== mine) return; const steps = this.done.filter(Boolean).length;
    const desk = new Desk({ after: async (r, sys) => { if (!this.typed) { this.typed = true; this.touch(); } this.lines = []; this.moot = false; await mine.after(r, sys); this.settle(sys); }, booted: async (r, sys) => { this.lines = []; this.moot = false; await mine.after(null, sys); this.settle(sys); }, hint: () => this.hint(), broken: () => { this.lost = true; this.touch(); } }, { calm: this.calm, size: this.size }); this.desk = desk;
    const last = "Last login: Sun Jun 21 01:55:12 2026 from 10.40.0.31\n"; await desk.open({ ...p, hello: steps ? `${last}\x1b[2m(${steps} step${steps > 1 ? "s" : ""} replayed for you)\x1b[0m\n` : last }); if (this.closed || this.desk !== desk) { desk.close(); return; }
    this.ready = true; this.began = Date.now(); clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 1000); this.timer.unref?.(); this.touch(); return this;
  }
  close() { this.closed = true; clearInterval(this.timer); this.desk?.close(); }
  /** The clock counts only while you are typing or thinking, not while you are away. */
  tick() {
    if (this.won || !this.desk) return; const quiet = Date.now() - this.desk.last; if (typeof document !== "undefined" && document.hidden) return; if (quiet < 9e4) this.secs++;
    if (quiet > IDLE && quiet < IDLE + 2e4 && !this.offered && this.say.kind !== "hint") { this.offered = true; this.speak({ kind: "offer", text: "Stuck? I can ask you a question. It costs nothing." }, "think"); }
  }
  speak(say, mood = "talk") { this.say = say; this.mood = mood; this.touch(); }
  save() { this.onSave?.({ done: this.done.slice(), hints: this.hints.slice(), looks: this.looks.slice(), secs: this.secs }); }
  /** The player opened a card of the command book. The first time that is part of the lesson, later it counts as help. */
  look() { if (!this.again || this.won || this.looks[this.i]) return; this.looks[this.i] = true; this.save(); }
  passed(i, s, gone) { this.done[i] = true; if (gone) { this.lines.unshift(s); this.moot = true; } else this.lines.push(s); }
  /** After every command: tell what happened, in one go. */
  settle(sys) {
    const L = this.lines ?? []; if (sys && wrecked(sys)) { this.lost = true; play("bad"); this.speak({ kind: "lost", text: LOST }, "ouch"); return; }
    if (L.length) {
      this.misses = 0; this.offered = false; this.hit++; if (this.done[this.i] || !this.m.boss) this.i = Math.max(0, this.done.indexOf(false)); this.save();
      const why = L[L.length - 1].why, taunt = this.m.boss ? this.m.taunts[Math.min(this.done.filter(Boolean).length, this.m.taunts.length) - 1] : null; this.taunt = taunt ?? this.taunt; play(this.won ? "pass" : this.m.boss ? "hit" : "pass"); this.speak({ kind: "why", text: why, n: L.length, moot: this.moot }, "happy");
      if (this.won) { clearInterval(this.timer); this.onWin?.({ hints: this.hints.slice(), looks: this.looks.slice(), secs: this.secs }); }
    }
  }
  /** harm: the text is about something that broke on the way, not about how close the answer was. */
  missed(text, harm = false) {
    this.misses++; const again = text && this.say.text === text && this.misses >= MISSES; // the same sentence three times helps nobody
    if (text && !again) { play("near"); this.speak({ kind: harm ? "harm" : "near", text }, harm ? "ouch" : "think"); return; }
    if (this.misses >= MISSES && this.hints[this.i] === 0 && !this.offered) { this.offered = true; this.speak({ kind: "offer", text: "Want a nudge? F1, or type hint. Nobody is counting." }, "think"); }
  }
  /** Open the next hint of the current step: question, tool, option, then the answer. */
  hint() { const i = this.i; if (this.won || !this.step) return; const max = this.step.hints.length + 1; if (this.hints[i] < max) { this.hints[i]++; play("hint"); this.save(); } this.speak({ kind: "hint", level: this.hints[i] }, this.hints[i] < 3 ? "think" : "talk"); }
  /** Bosses: look at another problem. */
  pick(i) { if (this.done[i] || i === this.i) return; this.i = i; this.misses = 0; this.speak(this.hints[i] ? { kind: "hint", level: this.hints[i] } : { kind: "hello", text: "This one next? Fine by me." }, "idle"); }
  async rewind() { play("warp"); this.resumed = true; await this.open(); this.speak({ kind: "hello", text: "Rewound to the start of this step. Clean machine, same you." }, "idle"); }
}
