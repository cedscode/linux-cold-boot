/** A terminal that only looks frozen says what it waits for: once, after a few quiet seconds. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Desk, STUCK, waiting } from "../src/game/desk.js";

const nap = ms => new Promise(r => setTimeout(r, ms));
/** Type a line at a desk of its own. Gives the desk, and the notes that it has shown. */
async function sit(t, line) { const d = new Desk({}, { calm: true }); t.after(() => d.close()); await d.open(); while (!d.tty.input) await nap(5); for (const k of line) d.tty.key(k); d.tty.key("Enter"); await nap(60); return { d, notes: () => d.tty.lines.filter(l => l.kind === "note").map(l => l.parts.map(p => p.t).join("")) }; }

for (const [line, kind] of [["sleep 3600", "busy"], ["tail -f welcome.txt", "busy"], ["tail -f /var/log/messages", null], ["cat", "read"], ["cat > note.txt", "read"], ["grep yun", "read"], ["echo 'open", "more"], ["for i in 1 2; do", "more"], ["cat << END", "more"], ["passwd", "hidden"], ["ls", null], ["man ls", null], ["vim x", null], ["top", null], ["sleep 3", null]]) test(`${line}: ${kind ?? "nothing to explain"}`, async t => {
  const { d, notes } = await sit(t, line); assert.equal(waiting(d.tty), kind); d.look(d.last + 2000); assert.deepEqual(notes(), [], "too early"); d.look(d.last + 6000); d.look(d.last + 9000); assert.deepEqual(notes(), kind ? [STUCK[kind]] : []);
});
test("somebody who types an answer already knows", async t => { const { d, notes } = await sit(t, "cat > note.txt"); for (const k of "hello") d.tty.key(k); d.look(d.last + 9000); assert.deepEqual(notes(), []); });
test("the way out that the sentence names works", async t => {
  const { d } = await sit(t, "cat"); d.look(d.last + 6000); d.tty.key("Ctrl+c"); await nap(40); assert.equal(d.tty.input?.kind, "command"); assert.equal(waiting(d.tty), null); for (const k of "echo 'x") d.tty.key(k); d.tty.key("Enter"); await nap(40); d.tty.key("Ctrl+c"); await nap(40); assert.equal(waiting(d.tty), null);
});
