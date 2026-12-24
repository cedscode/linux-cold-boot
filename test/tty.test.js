import test from "node:test";
import assert from "node:assert/strict";
import { Tty } from "../src/term/tty.js";
import { ansi, plain, untab, wrap } from "../src/term/ansi.js";
import { Session } from "../src/sim/shell/repl.js";
import { freshMachine } from "../src/sim/image.js";

const wait = ms => new Promise(r => setTimeout(r, ms));
/** A real session on a terminal, driven only by key presses. */
async function desk(hooks = {}) {
  const tty = new Tty({ cols: 100, rows: 24, pace: 0.02 }), log = [], bugs = [], s = new Session(null, tty, { after: r => { log.push(r); }, bug: e => bugs.push(e), ...hooks });
  s.use(await freshMachine(s.con)); s.run(await s.login()); await wait(5);
  const quiet = async () => { await wait(4); for (let i = 0; i < 400 && !tty.input && !tty.screen && !tty.busy; i++) await wait(4); };
  const type = async (...keys) => { for (const k of keys) { if (k.length > 1 && !/^(Ctrl\+|Alt\+|Enter|Tab|Escape|Backspace|Arrow|Home|End|Page|F\d)/.test(k)) for (const ch of k) tty.key(ch); else tty.key(k); if (/^(Enter|Ctrl\+[czd])$/.test(k)) await quiet(); } await quiet(); };
  const text = () => [...tty.lines.map(l => plain(l.parts)), plain(tty.tail)].join("\n"); return { tty, s, log, bugs, type, text, get line() { return tty.input?.text; } };
}

test("colour codes, tabs and wrapping", () => {
  assert.deepEqual(ansi("a\x1b[01;31mb\x1b[0mc"), [{ t: "a", c: "" }, { t: "b", c: "f1 bold" }, { t: "c", c: "" }]); assert.equal(untab("a\tb"), "a       b"); assert.equal(wrap([{ t: "abcdef", c: "" }], 4).length, 2);
});
test("typing, editing and running a command", async () => {
  const d = await desk(); await d.type("lz", "Backspace", "s -a", "Enter"); assert.match(d.text(), /\.breaker|\.bashrc/); assert.equal(d.log.at(-1).line, "ls -a"); assert.equal(d.log.at(-1).code, 0);
  await d.type("echo onetwo", "ArrowLeft", "ArrowLeft", "ArrowLeft", " ", "End", "!", "Home", "Ctrl+e", "Backspace", "Enter"); assert.match(d.text(), /\none two\n/);
  await d.type("echo a b c", "Ctrl+w", "x", "Ctrl+a", "Ctrl+k", "Ctrl+y", "Enter"); assert.match(d.text(), /\na b x\n/); assert.deepEqual(d.bugs, []); d.tty.stop();
});
test("history, Ctrl+R and Alt+.", async () => {
  const d = await desk(); await d.type("echo first", "Enter", "echo second", "Enter", "half", "ArrowUp", "ArrowUp"); assert.equal(d.line, "echo first"); await d.type("ArrowDown", "ArrowDown"); assert.equal(d.line, "half");
  await d.type("Ctrl+u", "Ctrl+r", "fir"); assert.equal(d.tty.input.search.hit, "echo first"); await d.type("Enter"); assert.equal(d.log.at(-1).line, "echo first"); await d.type("cat ", "Alt+."); assert.equal(d.line, "cat first"); await d.type("Alt+."); assert.equal(d.line, "cat second"); d.tty.stop();
});
test("Tab completes, and shows the choices", async () => {
  const d = await desk(); await d.type("cat /etc/hostn", "Tab"); assert.equal(d.line, "cat /etc/hostname "); await d.type("Ctrl+u", "systemctl sta", "Tab"); assert.ok(d.tty.input.options.includes("start") && d.tty.input.options.includes("status")); await d.type("r"); assert.equal(d.tty.input.options, null); d.tty.stop();
});
test("Ctrl+C at a prompt, in a half-typed block, at a question and during a wait", async () => {
  const d = await desk(); await d.type("oops", "Ctrl+c"); assert.match(d.text(), /oops\^C/); assert.equal(d.line, ""); await d.type("echo 'open", "Enter"); assert.ok(d.tty.input.cont); await d.type("Ctrl+c"); assert.ok(!d.tty.input.cont); await d.type("echo $?", "Enter"); assert.match(d.text(), /\n130\n/);
  await d.type("read -p 'name? ' x", "Enter", "ab", "Ctrl+c"); assert.match(d.text(), /name\? ab\^C/); assert.equal(d.log.at(-1).code, 130); await d.type("sleep 500", "Enter"); assert.ok(d.tty.busy); await d.type("Ctrl+c"); assert.ok(d.tty.input); assert.equal(d.log.at(-1).code, 130);
  await d.type("sleep 500", "Enter", "Ctrl+z"); assert.match(d.text(), /Stopped/); await d.type("jobs", "Enter"); assert.match(d.text(), /\[1\]\+\s+Stopped\s+sleep 500/); d.tty.stop();
});
test("Ctrl+Z pauses the command that runs, not the whole line", async () => {
  const d = await desk(); await d.type("cd /tmp; ls > /dev/null; sleep 500", "Enter", "Ctrl+z"); assert.match(d.text(), /\[1\]\+ {2}Stopped {17}sleep 500\n/); await d.type("ps", "Enter"); assert.match(d.text(), /\d+ pts\/0\s+\S+ sleep\n/); d.tty.stop();
});
test("typing ahead while a command runs", async () => { const d = await desk(); await d.type("sleep 2", "Enter"); d.tty.key("e"); for (const k of ["c", "h", "o", " ", "y", "o", "Enter"]) d.tty.key(k); await wait(80); assert.match(d.text(), /\nyo\n/); d.tty.stop(); });
test("less: scroll, search, quit", async () => {
  const d = await desk(); await d.type("man ls", "Enter"); assert.equal(d.tty.screen.kind, "page"); const top = plain(d.tty.screen.view().rows[0]); await d.type(" "); assert.notEqual(plain(d.tty.screen.view().rows[0]), top); await d.type("g", "/largest", "Enter"); assert.match(d.tty.screen.view().rows.slice(0, 2).map(plain).join(""), /largest/i); await d.type("q"); assert.equal(d.tty.screen, null); assert.ok(d.tty.input); d.tty.stop();
});
test("vim and nano write files; top quits with q", async () => {
  const d = await desk(); await d.type("vim note.txt", "Enter", "i", "hello", "Escape", ":wq", "Enter"); assert.equal(d.tty.screen, null); await d.type("cat note.txt", "Enter"); assert.match(d.text(), /\nhello\n/); await d.type("nano two.txt", "Enter", "hi", "Ctrl+o", "Enter", "Ctrl+x"); await d.type("cat two.txt", "Enter"); assert.match(d.text(), /\nhi\n/); await d.type("top", "Enter"); assert.equal(d.tty.screen.kind, "live"); await d.type("q"); assert.ok(d.tty.input); d.tty.stop();
});
test("a password is not shown, and Ctrl+D ends input", async () => {
  const d = await desk(); await d.type("read -s -p 'pw: ' x", "Enter", "secret", "Enter"); assert.doesNotMatch(d.text(), /secret/); await d.type("cat", "Enter", "one", "Enter", "Ctrl+d"); assert.match(d.text(), /\none\none/); assert.ok(d.tty.input); d.tty.stop();
});
test("a reboot comes back to a prompt, and exit is reported", async () => { let left = 0; const d = await desk({ leave: () => { left++; } }); await d.type("sudo reboot", "Enter"); for (let i = 0; i < 300 && !d.tty.input; i++) await wait(10); assert.ok(d.tty.input, "prompt after reboot"); await d.type("exit", "Enter"); assert.equal(left, 1); assert.ok(d.tty.input); assert.deepEqual(d.bugs, []); d.tty.stop(); });
