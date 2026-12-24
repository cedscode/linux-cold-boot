/** Portraits of the people on the station, 24 by 24, head and shoulders. */
import { C, Pix, lit } from "./pix.js";

const base = (skin, shade, coat, coatd) => {
  const p = new Pix(24, 24);
  p.ell(11.5, 25, 10.5, 6.5, lit([coat, coat, coatd], 0.5)); p.rect(9, 16, 6, 4, shade);
  p.ell(11.5, 11, 6, 7, lit([skin, skin, skin, shade], 0.4)); p.px(5, 11, shade).px(5, 12, shade).px(18, 11, shade).px(18, 12, shade); return p;
};
const face = (p, { eye = C.ink, y = 11, brow = null, mouth = "smile", lip = "#a2543f" } = {}) => {
  p.px(8, y, eye).px(9, y, eye).px(14, y, eye).px(15, y, eye).px(8, y + 1, eye).px(15, y + 1, eye).px(9, y + 1, C.s0).px(14, y + 1, C.s0);
  if (brow) p.rect(7, y - 2, 3, 1, brow).rect(14, y - 2, 3, 1, brow);
  if (mouth === "smile") p.px(9, 15, lip).rect(10, 16, 4, 1, lip).px(14, 15, lip); else if (mouth === "flat") p.rect(9, 16, 6, 1, lip); else if (mouth === "open") p.rect(9, 15, 6, 1, lip).rect(10, 16, 4, 1, C.s0).rect(10, 17, 4, 1, lip); else if (mouth === "smirk") p.rect(10, 16, 4, 1, lip).px(14, 15, lip);
  return p;
};
const made = {};
const DRAW = {
  /** Mags, the cook. White hat, grey hair, dry smile. */
  Mags() { const p = base(C.skin, C.skind, C.s1, C.s3); p.rect(5, 7, 2, 7, C.grey).rect(17, 7, 2, 7, C.grey); face(p, { brow: C.greyd, mouth: "smirk" }); p.rows(4, 0, [".WWWW.WWWWWWW...", "WWWWWWWWWWWWWWWW", "WWgWWWWgWWWWgWWW", ".WWWWWWWWWWWWWW.", ".gWWWWWWWWWWWWg.", "..gggggggggggg.."], { W: C.s0, g: C.s3 }); p.rect(9, 20, 6, 1, C.red).rect(10, 21, 4, 1, C.redd); return p; },
  /** Boz, the mechanic. Yellow hard hat, big beard. */
  Boz() { const p = base(C.skin2, C.skin2d, C.red, C.redd); face(p, { brow: C.brownd, mouth: "none" }); p.ell(11.5, 17, 6, 4.5, lit([C.brown, C.brown, C.brownd], 0.5)).rect(9, 15, 6, 1, C.brownd); p.rows(4, 1, ["....yyyyyyyy....", "...yyyYYYYyyy...", "..yyyyYYYYyyyy..", "..yyyyYYYYyyyy..", "..YYYYYYYYYYYY..", "YYYYYYYYYYYYYYYY"], { y: C.lamp, Y: C.lampd }); p.rect(4, 21, 3, 3, C.lamp).rect(17, 21, 3, 3, C.lamp); return p; },
  /** Dr. Ines. Round glasses, dark bun, lab coat. */
  Ines() { const p = new Pix(24, 24); p.ell(11.5, 3.5, 3.5, 3, C.brownd).ell(11.5, 9.5, 8, 7.5, lit([C.brown, C.brownd, C.brownd], 0.4)); p.stamp(base("#d99b6c", "#b2764c", C.s1, C.s2), 0, 0); p.ell(11.5, 6, 6, 3, C.brownd); face(p, { y: 11, mouth: "flat" }); for (const x of [6, 13]) { p.rect(x, 9, 5, 1, C.lamp).rect(x, 13, 5, 1, C.lamp).rect(x, 10, 1, 3, C.lamp).rect(x + 4, 10, 1, 3, C.lamp); } p.rect(11, 10, 2, 1, C.lamp).rect(9, 20, 6, 4, C.iced).px(8, 20, C.s0).px(15, 20, C.s0); return p; },
  /** Pip, the intern. Ginger hair everywhere, headphones. */
  Pip() { const p = base(C.skin, C.skind, C.aud, "#1f7567"); p.ell(11.5, 6, 7.5, 5, lit([C.redl, C.red, C.redd], 0.6)); p.rows(3, 0, ["...o...o....o.....", "..oo..ooo..ooo.o..", ".ooo.ooooooooooo.."], { o: C.red }); face(p, { y: 11, mouth: "open" }); p.px(7, 14, C.redl).px(16, 14, C.redl).px(6, 13, C.redl).px(17, 13, C.redl); p.rect(3, 9, 3, 6, C.violet).rect(18, 9, 3, 6, C.violet).rect(4, 5, 1, 4, C.violetd).rect(19, 5, 1, 4, C.violetd); return p; },
  /** Chief Yun. Fur hood, straight face. */
  Yun() { const p = new Pix(24, 24); p.ell(11.5, 11, 10.5, 10.5, lit([C.tan, C.brownl, C.brown], 1)).ell(11.5, 11.5, 8, 8.5, C.n1); p.stamp(base("#e8b98a", "#bd8a5f", C.n3, C.n2), 0, 0); p.ell(11.5, 5.5, 6, 2.5, C.ink).rect(5, 6, 2, 4, C.ink).rect(17, 6, 2, 4, C.ink); face(p, { y: 11, brow: C.ink, mouth: "flat" }); p.rect(10, 20, 4, 1, C.lamp).rect(11, 21, 2, 1, C.lamp); return p; },
  /** The radio itself, for messages without a person. */
  Radio() { const p = new Pix(24, 24); p.rect(3, 9, 18, 12, lit([C.greyl, C.grey, C.greyd], 0.5)).rect(5, 11, 8, 8, C.ink); for (let i = 0; i < 4; i++) p.rect(6, 12 + i * 2, 6, 1, C.greyd); p.rect(15, 11, 4, 3, C.lamp).ell(16.5, 17, 1.6, 1.6, C.red); p.line(6, 8, 3, 1, C.greyl).px(3, 0, C.alarm); return p; }
};
const NAME = { mags: "Mags", boz: "Boz", ines: "Ines", "dr. ines": "Ines", pip: "Pip", yun: "Yun", "chief yun": "Yun" };
export const crewKey = from => NAME[String(from).toLowerCase()] ?? NAME[String(from).toLowerCase().split(/[ ,]/)[0]] ?? "Radio";
/** A portrait for whoever is talking. */
export function portrait(from) { const k = crewKey(from); return made[k] ??= DRAW[k]().outline(C.ink); }
