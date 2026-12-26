/** The words under the prompt: everything that the course teaches is explained, and nothing is touched. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARDS } from "../src/game/book.js";
import { explain } from "../src/game/explain.js";
import { ALL } from "../src/game/missions/index.js";
import { Bench } from "../src/sim/headless.js";

const flat = x => [x].flat(5).map(y => y?.say ?? y).filter(y => typeof y === "string");
const answers = [...new Set(ALL.flatMap(m => m.steps.flatMap(s => flat(s.fix))))], said = (sh, l, before) => explain(l, sh, before).words.map(w => [w.w, w.says]);
/** Every fourth letter, and another start for every line: together that is every place where a word can stop. */
const steps = l => Array.from({ length: Math.ceil(Math.min(l.length, 90) / 4) }, (_, k) => k * 4 + 1 + l.length % 4);
/** Answers to a question of a program, not commands. */
const REPLY = /^(?:[a-z]|\d+|quit|[A-Z][\w#-]*\d+|mklabel .*|mkpart .*|heatmon|penguin)$|^:|Escape|:wq/;

test("every word of every model answer has a meaning", async () => {
  const { sh } = await Bench.fresh(), bad = []; for (const l of answers) if (!REPLY.test(l)) for (const w of explain(`${l} `, sh).words) if (!w.says || /undefined|null|\[object|NaN/.test(w.says)) bad.push(`${w.w}   in   ${l}`); assert.deepEqual(bad, []);
});
test("typing letter by letter never fails, and never changes the machine", async () => {
  const b = await Bench.fresh(), look = () => JSON.stringify([b.sys.s, b.sh.cwd, b.io.text], (k, v) => v instanceof Map || v instanceof Set ? [...v] : v), was = look(); assert.ok(was.length > 1000);
  for (const l of answers) for (const i of steps(l)) explain(l.slice(0, i), b.sh); assert.ok(look() === was, "the machine is not the same any more");
});
test("the examples of the command book are explained too", async () => { const { sh } = await Bench.fresh(); for (const c of CARDS) for (const e of c.examples ?? []) for (const l of flat([e.cmd])) assert.ok(explain(`${l} `, sh).words.length, l); });
test("letters that stand together are explained one by one", async () => { const { sh } = await Bench.fresh(), W = said(sh, "ls -la /etc"); assert.deepEqual(W.map(w => w[0]), ["ls", "-l", "a", "/etc"]); assert.equal(W[3][1], "a folder"); });
test("an unfinished word shows what it can become", async () => { const { sh } = await Bench.fresh(), r = explain("cat /etc/hostn", sh); assert.equal(r.words.at(-1).open, true); assert.deepEqual(r.could.map(c => c.w), ["hostname"]); });
test("a word that nobody knows is not guessed", async () => { const { sh } = await Bench.fresh(), r = explain("heatmon ", sh); assert.equal(r.words[0].says, null); assert.equal(r.words[0].open, false); });
test("a command over several lines goes on where it was", async () => { const { sh } = await Bench.fresh(); assert.deepEqual(said(sh, "/etc", "ls \\\n"), [["/etc", "a folder"]]); assert.equal(said(sh, "rm -rf /", "cat > a.txt <<EOF\n")[0][1], "a line of the text"); });
test("the name in a loop is the one you are at, not what it was before", async () => { const { sh } = await Bench.fresh(); assert.match(said(sh, "for i in 1 2; do echo $i ").at(-1)[1], /^the one you are at/); assert.match(said(sh, "echo $i ", "for i in 1 2; do\n").at(-1)[1], /^the one you are at/); });
