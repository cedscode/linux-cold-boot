/** The training vim and nano, driven key by key. */
import test from "node:test";
import assert from "node:assert/strict";
import { Vim } from "../src/sim/vim.js";
import { Nano } from "../src/sim/nano.js";

const NAMED = { "<esc>": "Escape", "<cr>": "Enter", "<bs>": "Backspace", "<c-r>": "Ctrl+r", "<tab>": "Tab", "<down>": "ArrowDown", "<c-x>": "Ctrl+x", "<c-o>": "Ctrl+o", "<c-k>": "Ctrl+k", "<c-u>": "Ctrl+u", "<end>": "End" };
const keys = s => s.match(/<[a-z-]+>|[\s\S]/g).map(k => NAMED[k] ?? k);
const vim = (text, typed, o = {}) => { const v = new Vim({ path: "f", text, save: (t, x) => { v.disk = t; v.how = x; return o.fail ?? null; }, ...o }); for (const k of keys(typed)) v.key(k); return v; };
const T = "one two three\nfour five\n\nport = 80\nend\n";

const cases = [
  ["insert and leave", "ihello <esc>", "hello one two three\nfour five\n\nport = 80\nend\n"],
  ["append at end of line", "A!<esc>", "one two three!\nfour five\n\nport = 80\nend\n"],
  ["open below", "onew<esc>", "one two three\nnew\nfour five\n\nport = 80\nend\n"],
  ["open above", "Gonew<esc>Otop<esc>", "one two three\nfour five\n\nport = 80\nend\ntop\nnew\n"],
  ["delete word", "wdw", "one three\nfour five\n\nport = 80\nend\n"],
  ["dw on the last word keeps the line", "$bdw", "one two \nfour five\n\nport = 80\nend\n"],
  ["change word stops at the word", "wcwTWO<esc>", "one TWO three\nfour five\n\nport = 80\nend\n"],
  ["change one-letter word", "0cwx<esc>", "x\n", "a\n"],
  ["change inner word", "wciwX<esc>", "one X three\nfour five\n\nport = 80\nend\n"],
  ["dd and p", "ddp", "four five\none two three\n\nport = 80\nend\n"],
  ["3dd", "3dd", "port = 80\nend\n"],
  ["d$ and D", "wD", "one \nfour five\n\nport = 80\nend\n"],
  ["dG", "jdG", "one two three\n"],
  ["dgg", "3Gdgg", "port = 80\nend\n"],
  ["yy and P", "yyjP", "one two three\none two three\nfour five\n\nport = 80\nend\n"],
  ["undo", "ddddu", "four five\n\nport = 80\nend\n"],
  ["undo then redo", "ddu<c-r>", "four five\n\nport = 80\nend\n"],
  ["dot repeats a delete", "dd.", "\nport = 80\nend\n"],
  ["dot repeats an insert", "ix<esc>j0.", "xone two three\nxfour five\n\nport = 80\nend\n"],
  ["dot repeats a change", "cwX<esc>w.", "X X three\nfour five\n\nport = 80\nend\n"],
  ["r", "rO", "One two three\nfour five\n\nport = 80\nend\n"],
  ["x with count", "4x", "two three\nfour five\n\nport = 80\nend\n"],
  ["J", "J", "one two three four five\n\nport = 80\nend\n"],
  ["dt", "dtt", "two three\nfour five\n\nport = 80\nend\n"],
  ["ci quote", "f\"ci\"new<esc>", "a = \"new\"\n", "a = \"old\"\n"],
  ["da paren", "f(da(", "call\n", "call(a, b)\n"],
  ["visual line delete", "Vjd", "\nport = 80\nend\n"],
  ["visual delete", "wvey0Pa <esc>", "two one two three\nfour five\n\nport = 80\nend\n"],
  ["search and change", "/80<cr>cw8080<esc>", "one two three\nfour five\n\nport = 8080\nend\n"],
  ["n goes on", "/e<cr>nx", "one two thre\nfour five\n\nport = 80\nend\n"],
  [":s first match only", ":s/e/E/<cr>", "onE two three\nfour five\n\nport = 80\nend\n"],
  [":%s everywhere", ":%s/e/E/g<cr>", "onE two thrEE\nfour fivE\n\nport = 80\nEnd\n"],
  [":%s with groups and another separator", ":%s#\\(port\\) = \\([0-9]*\\)#\\2 \\1#<cr>", "one two three\nfour five\n\n80 port\nend\n"],
  [":2,3d", ":2,3d<cr>", "one two three\nport = 80\nend\n"],
  [":g/re/d", ":g/o/d<cr>", "\nend\n"],
  ["jump to line", ":4<cr>dd", "one two three\nfour five\n\nend\n"],
  ["indent", ">>", "\tone two three\nfour five\n\nport = 80\nend\n"],
  ["insert keys", "ia<tab>b<cr>c<bs>d<esc>", "a\tb\ndone two three\nfour five\n\nport = 80\nend\n"],
  ["~", "~", "One two three\nfour five\n\nport = 80\nend\n"]
];
for (const [name, typed, want, text = T] of cases) test(`vim: ${name}`, () => assert.equal(vim(text, typed).text, want));

test("vim: :wq saves and leaves", () => { const v = vim(T, "x:wq<cr>"); assert.equal(v.exit, 0); assert.ok(v.disk.startsWith("ne two")); });
test("vim: :q refuses to lose changes", () => { const v = vim(T, "x:q<cr>"); assert.equal(v.exit, null); assert.match(v.msg, /E37/); v.key(":"); for (const k of ["q", "!", "Enter"]) v.key(k); assert.equal(v.exit, 0); assert.equal(v.disk, undefined); });
test("vim: ZZ", () => assert.equal(vim(T, "xZZ").exit, 0));
test("vim: a failed save keeps you in the editor", () => { const v = vim(T, "x:wq<cr>", { fail: "E212: Can't open file for writing" }); assert.equal(v.exit, null); assert.match(v.msg, /E212/); });
test("vim: unknown command", () => assert.match(vim(T, ":frobnicate<cr>").msg, /E492/));
test("vim: missing pattern", () => assert.match(vim(T, "/nothing<cr>").msg, /E486/));
test("vim: the view keeps the cursor on screen", () => { const v = vim(Array.from({ length: 90 }, (_, i) => `line ${i}`).join("\n"), "G"), s = v.view(20, 60); assert.equal(s.rows.length, 19); assert.ok(s.cursor.row < 19); assert.match(s.rows[s.cursor.row].text, /line 89/); });
test("vim: long lines wrap", () => { const v = vim("x".repeat(100) + "\nend\n", "$"), s = v.view(10, 40); assert.equal(s.cursor.row, 2); assert.equal(s.cursor.col, 19); });

const nano = (text, typed) => { const n = new Nano({ path: "f", text, save: t => { n.disk = t; return null; } }); for (const k of keys(typed)) n.key(k); return n; };
test("nano: type, save, exit", () => { const n = nano("a\n", "b<c-x>y<cr>"); assert.equal(n.disk, "ba\n"); assert.equal(n.exit, 0); });
test("nano: discard", () => { const n = nano("a\n", "b<c-x>n"); assert.equal(n.disk, undefined); assert.equal(n.exit, 0); });
test("nano: cut and paste lines", () => assert.equal(nano("a\nb\nc\n", "<c-k><c-k><c-u><c-u>").text, "a\nb\na\nb\nc\n"));
