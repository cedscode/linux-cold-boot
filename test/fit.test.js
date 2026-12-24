/** Sizes that are measured on the page have to come to rest, in every window. */
import test from "node:test";
import assert from "node:assert/strict";
import { beside, letterSize } from "../src/components/fit.js";
import { PITCH } from "../src/art/station.js";

/** How browsers measure letters: a hair off from size to size, or in whole pixels. */
const FONTS = { "Cascadia Mono": fs => fs * [0.58594, 0.58585, 0.58578, 0.58569][Math.round(fs * 4) % 4], "Courier New": fs => fs * [0.60012, 0.60002, 0.59993, 0.59984][Math.round(fs * 4) % 4], "whole pixels": fs => Math.round(fs * 0.586) };
/** Measure and correct, the way the terminal does it, until nothing changes. */
function settle(font, room, size, from = size) { let now = from; for (let k = 0; k < 20; k++) { const want = letterSize({ room, letter: font(now), now, size, usual: 15, fresh: k === 0 }); if (want === now) return now; now = want; } return null; }

for (const [name, font] of Object.entries(FONTS)) test(`the terminal finds a letter size in every window: ${name}`, () => {
  for (const size of [13, 14, 15, 17, 20]) for (let room = 300; room <= 1500; room++) { const fs = settle(font, room, size); assert.ok(fs !== null, `flips for ever at ${room} px, size ${size}`); if (size > 15) assert.equal(fs, size); else { assert.ok(fs >= 13 && fs <= size); if (fs > 13) assert.ok(room / font(fs) >= 80, `${room} px: only ${room / font(fs)} columns`); } }
});
test("letters grow back when the window does", () => { const font = FONTS["Cascadia Mono"], small = settle(font, 656, 15); assert.ok(small < 15); assert.equal(settle(font, 900, 15, small), 15); });
test("a scrollbar never changes the size of the station picture", () => {
  const row = 11 * PITCH + 6; for (const dpr of [1, 1.25, 1.5, 1.75, 2, 3]) for (let w = 600; w <= 3000; w++) for (const bar of [10, 15, 17]) { const scale = width => Math.floor(beside(width, w) * dpr / row); assert.equal(scale(w), scale(w - bar), `${w} px at ${dpr}`); }
});
