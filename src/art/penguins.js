/** Penguins: the colony birds with their hats and scarves, and Dash. */
import { C, Pix, lit } from "./pix.js";

const M = { k: "#34497a", K: "#2a3c66", h: "#6480b8", w: C.s1, W: C.s0, g: C.s2, o: C.red, O: C.redd, e: C.ink, p: C.pink, y: C.lamp, Y: C.lampd, r: C.alarm, R: C.alarmd, a: C.au, A: C.aud, b: C.ice, B: C.iced, v: C.violet, V: C.violetd, t: C.brownl, T: C.brown, l: C.lampl };
const BODY = [
  "......kkkk......",
  "....kkkkkkkk....",
  "...kkhkkkkkkk...",
  "...kwwwkkwwwk...",
  "..kkwewwwwewkk..",
  "..kkwwwoowwwkk..",
  "..kkwwOooOwwkk..",
  "..kkgwwwwwwgkk..",
  ".kkkwwwwwwwwkkk.",
  ".kkwwwwwwwwwwkk.",
  "kkkwwwwwwwwwwkkk",
  "kkkwwwwwwwwwwkkk",
  "kk.gwwwwwwwwg.kk",
  "...ggwwwwwwgg...",
  "...kggwwwwggk...",
  "....kkkggkkk....",
  "...oooo..oooo..."
];
/** Each wearable: [name, x, y, rows]. Birds are 16 wide and stand 4 rows below the top of the tile. */
export const WEAR = {
  hat: [
    ["beanie", 2, 1, ["......bb....", "....bbbbbb..", "...bbbbbbbb.", "..BBBBBBBBBB"]], ["tophat", 3, 0, ["..eeeeee..", "..eeeeee..", "..eeeeee..", "..rrrrrr..", "eeeeeeeeee"]], ["chef", 3, 0, [".WWWWWWWW.", "WWWWWWWWWW", "WWWgWWgWWW", ".WWWWWWWW.", ".gggggggg."]],
    ["hardhat", 3, 1, ["...yyyy...", ".yyyYYyyy.", ".yyyYYyyy.", "YYYYYYYYYY"]], ["party", 6, 0, [".rr.", ".aa.", "rrrr", "aaaa", "rrrr"]], ["crown", 4, 2, ["y..yy..y", "yyyyyyyy", "yryaayry"]], ["antenna", 4, 0, ["r......r", "e......e", ".e....e.", "..e..e.."]], ["flower", 9, 2, [".r.", "ryr", ".r."]],
    ["ushanka", 1, 1, ["....TTTTTT....", "..tTTTTTTTTt..", ".tttttttttttt.", ".tt........tt.", ".tt........tt."]], ["cap", 3, 2, ["...rrrrr..", "..rrrrrrr.", "rrrrRRRRR."]], ["bow", 5, 2, ["vv..vv", "vVvvVv", "vv..vv"]], ["egg", 4, 1, ["..WWWW..", ".WWWWWW.", ".WWWWWWg", "gWgWWgWg"]]
  ],
  face: [["goggles", 3, 7, ["TaaaTTaaaT", "TaeaTTaeaT", ".TTT..TTT."]], ["glasses", 3, 7, ["eeeeeeeeee", "ebebeebebe", ".eee..eee."]], ["patch", 3, 6, ["ee........", "..eeee....", "..eeee....", "...ee....."]], ["shades", 3, 7, ["eeeeeeeeee", "eeeeeeeeee", ".ee....ee."]], ["blush", 3, 9, ["pp......pp"]], ["moustache", 4, 10, [".TT..TT.", "TTTTTTTT"]]],
  neck: [["bowtie", 5, 11, ["r....r", "rrRRrr", "r....r"]], ["tie", 7, 11, ["bb", "bb", "BB", "bb", "BB"]], ["bell", 6, 11, ["rrrr", ".yy.", ".YY."]], ["badge", 10, 13, ["yy", "yy"]], ["medal", 7, 11, ["bb", "yy", "yy"]]]
};
const SCARF = [["r", "R"], ["a", "A"], ["b", "B"], ["y", "Y"], ["v", "V"], ["o", "O"]];
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const made = new Map();
/** A colony penguin, 18 by 24. The same id always looks the same. scarf = remembered after 48 hours. */
export function penguin(id, { scarf = false, blink = false, hop = 0, plain = false } = {}) {
  const key = `${id}|${scarf}|${blink}|${hop}|${plain}`; if (made.has(key)) return made.get(key);
  const p = new Pix(18, 24), h = hash(id), y = 6 - hop; p.rows(1, y, blink ? BODY.map((r, i) => i === 4 ? r.replace(/e/g, "g") : r) : BODY, M);
  if (hop) p.rows(1, y + 16, ["...oo......oo..."], M);
  if (!plain) {
    const put = ([, x, dy, rows]) => p.rows(x + 1, dy + 2 - hop, rows, M), kind = h % 10; if (kind < 7) put(WEAR.hat[(h >>> 4) % WEAR.hat.length]); if (kind > 4) put(WEAR.face[(h >>> 9) % WEAR.face.length]); if (kind % 3 === 0 && !scarf) put(WEAR.neck[(h >>> 14) % WEAR.neck.length]);
  }
  if (scarf) { const [a, b] = SCARF[(h >>> 18) % SCARF.length]; p.rows(3, y + 7, [a.repeat(12), `.${(a + a + b).repeat(4).slice(0, 10)}.`, `.......${a}${a}...`, `.......${a}${b}...`, `.......${b}${a}...`], M); }
  made.set(key, p.outline(C.ink)); return p;
}
/** An egg, whole or cracking. stage 0..2 */
export function egg(stage = 0) {
  const key = `egg${stage}`; if (made.has(key)) return made.get(key); const p = new Pix(18, 24); p.ell(8.5, 15, 5.5, 7, lit([C.s0, C.s1, C.s2, C.s3], 0.6)); p.rows(6, 11, ["b.....", "....b.", ".b....", "...b.."], { b: C.ice });
  if (stage) p.rows(3, 14, ["e..e..e..e..", ".ee.ee.ee.e."], M); if (stage > 1) p.rows(7, 12, [".ee.", "eooe"], M); made.set(key, p.outline(C.n3)); return p;
}

/** Dash. mood: idle, talk, happy, think, sleep, ouch. wing: 0 down, 1 raised. night: a light outline, for dark backgrounds. */
export function dash({ mood = "idle", wing = 0, blink = false, night = false } = {}) {
  const key = `dash${mood}${wing}${blink}${night}`; if (made.has(key)) return made.get(key); const p = new Pix(36, 40), dark = lit([C.n4, C.n3, C.n2, C.n1], 0.6);
  p.ell(12, 37, 4, 1.6, C.redd).ell(23, 37, 4, 1.6, C.redd).rect(9, 35, 7, 2, C.red).rect(20, 35, 7, 2, C.red);
  p.ell(17.5, 25, 11, 11.5, dark).ell(17.5, 13, 9.5, 9, dark);
  p.ell(17.5, 27, 7.6, 9, lit([C.s0, C.s1, C.s1, C.s2, C.s3], 0.7)).ell(13.5, 14.5, 4.4, 5, C.s1).ell(21.5, 14.5, 4.4, 5, C.s1).rect(13, 15, 9, 5, C.s1);
  if (wing) p.poly([[27, 22], [35, 9], [35, 13], [30, 27]], dark).poly([[8, 22], [3, 31], [6, 34], [10, 29]], dark); else p.poly([[27, 20], [32, 31], [29, 33], [26, 28]], dark).poly([[8, 20], [3, 31], [6, 33], [9, 28]], dark);
  const eyes = (l, r = l) => { p.rows(12, 12, l, M); p.rows(20, 12, r, M); };
  if (blink || mood === "sleep") eyes(["...", "...", "eee"]); else if (mood === "happy") eyes([".e.", "e.e", "..."]); else if (mood === "ouch") eyes(["e.e", ".e.", "e.e"]); else if (mood === "think") eyes(["ee.", "ee.", "..."]); else eyes(["ee.", "eee", "eee"].map((r, i) => i === 0 ? "Wee" : r));
  p.rows(15, 16, mood === "talk" || mood === "happy" ? ["yooooo", "oooooO", ".RRRR.", ".oooO."] : [".yooo.", "yooooO", ".OOOO."], M); p.rows(10, 17, ["pp"], M).rows(24, 17, ["pp"], M);
  p.rows(8, 21, ["ooooooooooooooooooo", "OooooooooooooooooOO", ".OOOooooooooooOOOO."], M).rows(22, 23, ["ooo", "ooO", "ooO", "ooO", "oOO", "o.O"], M);
  p.rows(9, 4, ["TTTTTTTTTTTTTTTTT"].map(r => r), M).rows(15, 2, [".llll.", "lyyyyl", "lyyyyl", ".YYYY."], M);
  if (mood === "sleep") p.rows(29, 1, ["bbb", "..b", ".b.", "b..", "bbb"], M); made.set(key, p.outline(night ? C.n5 : C.ink)); return p;
}
