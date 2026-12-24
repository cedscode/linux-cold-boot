/** The command book: every command is explained, every example runs, and finishing things unlocks cards. */
import test from "node:test";
import assert from "node:assert/strict";
import { ALL, EGGS, PODS, byId, eggById } from "../src/game/missions/index.js";
import { CARDS, cardById, cardsOf, earned, gained, prize, search, stepCards, unlocked } from "../src/game/book.js";
import { BLANKS, pattern } from "../src/game/lessons/card.js";
import { brief, demo } from "../src/game/demo.js";
import { finish, fresh, mark } from "../src/game/progress.js";

const ONLY = process.env.ONLY?.split(","), mine = id => !ONLY || ONLY.some(x => id.startsWith(x)), norm = s => String(s).replace(/^sudo /, "").replace(/\s+/g, " ").trim(), lines = x => [x ?? []].flat().filter(y => typeof y === "string");

test("every command that will be asked for has a card with the same name, in the mission that teaches it", () => {
  assert.equal(new Set(CARDS.map(c => c.id)).size, CARDS.length, "an id is used twice"); assert.equal(new Set(CARDS.map(c => c.name)).size, CARDS.length, `a name is used twice: ${CARDS.map(c => c.name).filter((n, i, L) => L.indexOf(n) !== i)}`);
  for (const e of EGGS) { const c = cardById[e.id]; assert.ok(c, `${e.id} has no card`); assert.equal(c.name, e.name, e.id); assert.equal(c.mission, e.mission, e.id); } for (const id of Object.keys(byId)) assert.ok(!cardById[id] && !eggById[id], `${id} is a mission and a command`);
});
test("every step has a card, every card is used in its own mission, and every mission and boss brings new ones", () => {
  for (const m of ALL) { const own = cardsOf(m.id); assert.ok(own.length, `${m.id} has no card of its own`); m.steps.forEach((s, i) => { const L = stepCards(m.id, i); assert.ok(L.length, `${m.id} step ${i + 1}`); assert.ok(L.every(Boolean), `${m.id} step ${i + 1} names a card that does not exist`); assert.ok(L.length <= 3, `${m.id} step ${i + 1} has too many cards`); }); const used = new Set(m.steps.flatMap((_, i) => stepCards(m.id, i).map(c => c.id))); for (const c of own) assert.ok(used.has(c.id), `${c.id} is never shown in ${m.id}`); }
});
test("a card is taught before another mission needs it", () => { const seen = new Set(), early = []; for (const m of ALL) { cardsOf(m.id).forEach(c => seen.add(c.id)); m.steps.forEach((_, i) => { for (const c of stepCards(m.id, i)) if (!seen.has(c.id)) early.push(`${m.id} step ${i + 1} uses ${c.id} before ${c.mission} teaches it`); }); } assert.deepEqual(early, []); });
test("cards are short, plain and complete", () => {
  for (const c of CARDS) {
    const T = [c.what, c.care ?? "", ...c.parts.map(p => p[1]), ...c.examples.map(e => e.says)], at = `${c.id}: `; for (const t of [...T, c.name]) { assert.doesNotMatch(t, /\u2014|\p{Extended_Pictographic}/u, at + t); assert.equal((t.match(/`/g) ?? []).length % 2, 0, at + t); assert.doesNotMatch(t, /\s$|^\s|  /, at + t); }
    assert.match(c.what, /^[A-Z`].*[.?]$/, at + c.what); assert.ok(c.what.length <= 95, `${at}${c.what.length} letters in the first sentence`); assert.ok((c.care ?? "").length <= 190, `${at}${c.care?.length} letters under "Keep in mind"`); assert.ok(c.name.length <= 26, at + c.name); assert.ok(c.parts.length >= 1 && c.parts.length <= 8, `${at}${c.parts.length} parts`); assert.ok(c.examples.length <= 2 && (c.examples.length || c.id === "vim-quit"), `${at}${c.examples.length} examples`); // leaving vim shows nothing
    for (const e of c.examples) assert.match(e.says, /[.!?`]$/, at + e.says); for (const [piece, says] of c.parts) { assert.ok(piece && says, at + piece); assert.doesNotMatch(says, /\.$/, at + says); } if (c.file) assert.ok(c.open, `${at}how do you open that file?`); if (!c.list && !c.file) assert.ok(pattern(c).length <= 130, `${at}${pattern(c)}`);
  }
});
/** Commands that can only be typed in one way. Everywhere else the example must leave something to think about. */
const ONE_WAY = c => pattern(c).search(BLANKS) < 0 || c.list || !!c.file || c.id === "bg";
test("an example never gives the answer away", () => {
  const told = []; for (const c of CARDS) { if (ONE_WAY(c)) continue; const answers = new Set([...byId[c.mission].steps.flatMap(s => [s.fix, ...s.alt ?? []]), eggById[c.id]?.fix].flatMap(lines).map(norm)); for (const e of c.examples) if (answers.has(norm(e.cmd))) told.push(`${c.id}: ${e.cmd}`); } assert.deepEqual(told, []);
});
for (const m of ALL) if (mine(m.id)) test(`the examples of ${m.id} run as written`, async () => {
  for (const c of cardsOf(m.id)) for (const [i, e] of c.examples.entries()) {
    const R = await demo(c, i), at = `${c.id}: ${e.cmd}`, main = R.find(r => r.cmd === e.cmd); assert.ok(main, `${at} never ran`); assert.equal(main.code ?? 0, e.code ?? 0, `${at}\n${main.out}`); // null: a shell on another machine, still open assert.equal(R.length, [e.first, e.look, e.cmd, e.then, e.look].flat().filter(Boolean).length, `${at}: ${R.map(r => r.cmd).join(" | ")}`);
    if (!e.fails && !e.quiet) for (const r of R) if (r !== main) assert.equal(r.code ?? 0, 0, `${at}, around it: ${r.cmd}\n${r.out}`); for (const r of R) assert.doesNotMatch(r.out, /command not found|undefined|\[object/, at); assert.ok(R.reduce((n, r) => n + brief(r.out).lines.length, 0) <= 26, `${at} fills the screen`);
  }
});

const T0 = Date.UTC(2026, 5, 21, 12);
test("steps unlock their cards, a finished mission all of its cards, a boss its whole pod", () => {
  let p = fresh(); assert.equal(unlocked(p).size, 0); const [m] = ALL, half = mark(p, m.id, { done: m.steps.map((_, i) => i === 0), hints: [], secs: 5 }); assert.deepEqual([...unlocked(half)], stepCards(m.id, 0).map(c => c.id)); assert.deepEqual(gained(p, half).map(c => c.id), stepCards(m.id, 0).map(c => c.id)); assert.deepEqual(gained(half, half), []);
  const all = prize(p, m.id).map(c => c.id), r = finish(half, m.id, { now: T0 }); assert.deepEqual([...unlocked(r.p)].sort(), [...all].sort()); assert.deepEqual(earned(r.p, m.id).map(c => c.id).sort(), [...all].sort()); assert.equal(prize(r.p, m.id).length, 0); for (const e of m.eggs) assert.ok(all.includes(e.id), e.id);
  const pod = PODS[1], b = finish(p, pod.boss.id, { now: T0 }).p; for (const c of CARDS.filter(c => c.pod === pod.id)) assert.ok(unlocked(b).has(c.id), c.id); assert.ok(earned(b, pod.boss.id).length >= CARDS.filter(c => c.pod === pod.id).length);
  for (const m of ALL) { assert.ok(prize(p, m.id).length > 0, `${m.id} unlocks nothing`); p = finish(p, m.id, { now: T0 }).p; } assert.equal(unlocked(p).size, CARDS.length);
});
test("another round unlocks nothing and locks nothing", () => { const p = finish(fresh(), "a1", { now: T0 }).p, q = mark(p, "a1", { done: byId.a1.steps.map(() => false), hints: [], secs: 1 }); assert.equal(unlocked(q).size, unlocked(p).size); assert.deepEqual(gained(q, finish(q, "a1", { now: T0 + 5 }).p), []); });
test("commands are found by name and by what they are for", () => {
  const first = { "ls -a": "ls-a", "hidden files": "ls-a", "rename a file": "mv", "disk is full": "df-h", "how do I kill a process": "kill", "count lines": "wc-l", "add user to group": "usermod-aG", "static ip": "nmcli-add", "undo dnf": "history-undo", "change owner": "chown", "what is my ip": "ip-a", "schedule every night": "crontab-line", "ssh without password": "ssh-keygen", "which package owns a file": "rpm-qf", "chmod 640": "chmod-640", "who am i": "id" };
  for (const [q, id] of Object.entries(first)) assert.equal(search(q)[0]?.id, id, `${q}: ${search(q).slice(0, 4).map(c => c.id)}`); const near = { "copy a folder": "cp", "disk is full": "find-xdev", "delete folder": "rm-r", "open a port in the firewall": "fw-port", "restart service": "restart", "quit vim": "vim-quit", "what listens on port 80": "ss", "mount disk at boot": "fstab" };
  for (const [q, id] of Object.entries(near)) assert.ok(search(q).slice(0, 4).some(c => c.id === id), `${q}: ${search(q).slice(0, 4).map(c => c.id)}`); for (const q of ["", "   ", "xyzzy", "how do i"]) assert.deepEqual(search(q), [], q); for (const c of CARDS) assert.ok(search(c.name).slice(0, 3).includes(c), `${c.name}: ${search(c.name).slice(0, 4).map(x => x.name)}`);
});
