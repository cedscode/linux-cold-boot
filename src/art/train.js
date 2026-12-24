/** The steam train you get for typing sl. */
import { C, Pix, lit } from "./pix.js";

let made = null;
export function trainPix() {
  if (made) return made; const p = new Pix(150, 44), wheel = (x, r, c = C.grey) => p.ell(x, 40 - r + 3, r, r, C.greyd).ell(x, 40 - r + 3, r - 1.6, r - 1.6, c).ell(x, 40 - r + 3, 1, 1, C.ink);
  p.rect(8, 14, 40, 16, lit([C.greyl, C.greyd, C.n3], 0.6)).rect(48, 6, 18, 26, lit([C.redl, C.red, C.redd], 0.6)).rect(46, 4, 22, 3, C.redd).rect(52, 10, 10, 8, C.lamp).rect(12, 4, 6, 10, C.greyd).rect(10, 2, 10, 3, C.grey).rect(28, 9, 7, 5, C.lampd).rect(4, 18, 4, 6, C.lamp).poly([[8, 30], [0, 38], [10, 38]], C.redd).rect(8, 30, 60, 3, C.redd);
  for (const x of [18, 32]) wheel(x, 6); wheel(48, 4); wheel(60, 4); for (const [x, c] of [[74, [C.icel, C.ice, C.iced]], [113, [C.aul, C.au, C.aud]]]) { p.rect(x - 5, 28, 5, 2, C.greyd).rect(x, 10, 34, 20, lit(c, 0.6)).rect(x - 1, 8, 36, 3, c[2]); for (let i = 0; i < 4; i++) p.rect(x + 3 + i * 8, 14, 5, 6, C.lampl); p.rect(x, 30, 34, 3, C.greyd); wheel(x + 8, 4); wheel(x + 26, 4); }
  return made = p.outline(C.ink);
}
