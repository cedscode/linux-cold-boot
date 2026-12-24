/** Kernel Point Station: eleven pods on stilts, sky, mountains and snow. Pure pictures; the moving parts are in StationScene. */
import { C, Pix, ramp, rnd } from "./pix.js";

export const PITCH = 38, POD_H = 96, SNOW = 38;
const hull = (a, b, c) => (nx, ny, x, y) => ramp([a, b, c], 0.5 + ny * 0.42 + nx * 0.12, x, y, 0.35);
const LOOK = {
  airlock: [C.redl, C.red, C.redd], radio: [C.icel, C.ice, C.iced], bunk: ["#b79be8", C.violet, C.violetd], lockers: [C.s1, C.s2, C.s3], engine: [C.lampl, C.lamp, C.lampd], depot: [C.tan, C.brownl, C.brown],
  cargo: [C.aul, C.au, C.aud], mast: [C.icel, C.ice, C.iced], guard: [C.redl, C.red, C.redd], desk: ["#b79be8", C.violet, C.violetd], night: [C.n4, C.n3, C.n2]
};
/** What makes each pod itself: roof and yard, drawn around a standard body. B = top of the body. */
const EXTRA = {
  airlock(p, B) { p.ell(18, B + 16, 6, 6, C.greyd).ell(18, B + 16, 4.6, 4.6, C.greyl).ell(18, B + 16, 2, 2, C.ice).rect(12, B - 3, 13, 3, C.greyd).rect(14, B - 5, 9, 2, C.lamp).rect(9, B + 26, 19, 2, C.greyl).rect(6, B + 29, 25, 2, C.grey); },
  radio(p, B) { p.rect(17, B - 9, 2, 9, C.greyl).poly([[8, B - 20], [27, B - 11], [14, B - 6]], C.s1).poly([[11, B - 18], [25, B - 11], [15, B - 8]], C.s3).line(17, B - 12, 24, B - 20, C.greyl).ell(24, B - 20, 1.3, 1.3, C.alarm).line(30, B - 1, 30, B - 13, C.greyl).rect(28, B - 11, 5, 1, C.greyl).rect(29, B - 8, 3, 1, C.greyl); },
  bunk(p, B) { p.poly([[2, B + 1], [18.5, B - 12], [35, B + 1]], (a, b, x, y) => ramp([C.s0, C.s1, C.s2], 0.4 + b * 0.4, x, y, 0.4)).rect(26, B - 13, 4, 9, C.brown).rect(25, B - 14, 6, 2, C.brownl).ell(18.5, B - 4, 2.4, 2.4, C.brownd).ell(18.5, B - 4, 1.4, 1.4, C.lamp); },
  lockers(p, B) { p.rect(4, B - 4, 29, 4, C.s2).rect(4, B - 4, 29, 1, C.s0); for (let i = 0; i < 5; i++) p.rect(5 + i * 6, B + 14, 5, 9, C.iced).rect(5 + i * 6, B + 14, 5, 1, C.ice).px(8 + i * 6, B + 18, C.lamp); },
  engine(p, B) { p.rect(5, B - 17, 6, 17, (a, b, x, y) => ramp([C.greyl, C.grey, C.greyd], 0.5 + a * 0.5, x, y, 0.3)).rect(4, B - 18, 8, 3, C.greyd).rect(14, B - 11, 5, 11, C.greyd).rect(13, B - 12, 7, 2, C.grey).ell(27, B - 3, 6, 6, C.grey).ell(27, B - 3, 2, 2, C.ink); for (const [x, y] of [[27, -11], [27, 4], [35, -3], [20, -3], [32, -9], [22, -9]]) p.rect(x - 1, B + y, 3, 3, C.grey); },
  depot(p, B) { const box = (x, y, w, h) => p.rect(x, y, w, h, C.brownl).rect(x, y, w, 1, C.tan).rect(x + w - 1, y, 1, h, C.brown).rect(x, y + h - 1, w, 1, C.brown).rect(x + Math.floor(w / 2), y, 1, h, C.lampd); box(3, B - 9, 11, 9); box(15, B - 8, 9, 8); box(7, B - 17, 10, 8); box(25, B + 26, 11, 9); box(27, B + 18, 8, 8); },
  cargo(p, B) { p.rect(8, B + 10, 21, 13, C.greyd); for (let i = 0; i < 6; i++) p.rect(9, B + 11 + i * 2, 19, 1, C.greyl); p.rect(29, B - 22, 3, 22, C.lampd).line(30, B - 21, 7, B - 16, C.lampd, 2).line(10, B - 16, 10, B - 8, C.greyl).rect(7, B - 8, 7, 5, C.alarm).rect(7, B - 8, 7, 1, C.redl); },
  mast(p, B) { for (let y = B - 58; y < B; y++) { const w = 1 + (y - (B - 58)) / 58 * 6; p.px(18.5 - w, y, C.greyl).px(18.5 + w, y, C.greyl); if ((y - B) % 8 === 0) p.line(18.5 - w, y, 18.5 + w, y, C.grey); if ((y - B) % 8 === 4) p.line(18.5 - w, y - 4, 18.5 + w, y + 4, C.greyd); } p.rect(12, B - 46, 13, 1, C.greyl).rect(14, B - 40, 9, 1, C.greyl).ell(18.5, B - 59, 1.6, 1.6, C.alarm); },
  guard(p, B) { p.rect(10, B - 9, 17, 9, C.greyd).rect(8, B - 20, 21, 11, C.n2).rect(9, B - 18, 19, 7, C.lampl).rect(14, B - 18, 1, 7, C.n2).rect(22, B - 18, 1, 7, C.n2).poly([[6, B - 20], [18.5, B - 27], [31, B - 20]], C.redd).rect(30, B - 17, 4, 4, C.greyl); },
  desk(p, B) { p.ell(18.5, B - 1, 12, 13, (a, b, x, y) => ramp([C.s0, C.s1, C.s2, C.s3], 0.5 + a * 0.3 + b * 0.4, x, y, 0.5)).rect(5, B - 1, 28, 2, C.greyd).rect(17, B - 13, 4, 12, C.n1).line(19, B - 7, 26, B - 17, C.lampd, 2.4); },
  night(p, B) { p.poly([[4, B + 1], [9, B - 25], [28, B - 25], [33, B + 1]], (a, b, x, y) => ramp([C.n3, C.n2, C.n1], 0.5 + a * 0.4, x, y, 0.5)).rect(9, B - 27, 20, 3, C.greyd); for (let i = 0; i < 4; i++) p.rect(12, B - 20 + i * 5, 13, 1, C.n0); }
};
/** One pod. lit: list of true/false, one per mission. won: boss beaten. */
export function podPix(key, { lit = [], won = false } = {}) {
  const p = new Pix(PITCH, POD_H), B = POD_H - 34, [a, b, c] = LOOK[key], dark = key === "night" && !won;
  for (const x of [7, 28]) p.rect(x, B + 22, 3, 11, C.greyd).rect(x, B + 22, 1, 11, C.grey).rect(x - 2, B + 33, 7, 1, C.greyl); p.line(9, B + 31, 29, B + 24, C.n3);
  p.rect(0, B + 9, PITCH, 8, (nx, ny, x, y) => ramp([C.greyl, C.grey, C.greyd], 0.5 + ny * 0.5, x, y, 0.3));
  if (["depot", "night", "bunk", "mast", "desk", "guard", "engine", "radio"].includes(key)) EXTRA[key](p, B);
  p.poly([[5, B], [33, B], [36, B + 4], [36, B + 19], [32, B + 24], [6, B + 24], [2, B + 19], [2, B + 4]], hull(a, b, c)); p.rect(4, B + 1, 29, 1, a).rect(4, B + 11, 31, 1, c);
  if (["airlock", "lockers", "cargo"].includes(key)) EXTRA[key](p, B); if (key === "depot") EXTRA.depot(p, B);
  const n = lit.length, w = n > 5 ? 3 : 4, step = n > 5 ? 5 : 6, x0 = Math.round(19 - (n * step - (step - w)) / 2), y = B + 4;
  for (let i = 0; i < n; i++) p.rect(x0 + i * step - 1, y - 1, w + 2, 7, c).rect(x0 + i * step, y, w, 5, lit[i] ? C.lamp : C.n0).rect(x0 + i * step, y, w, 1, lit[i] ? C.lampl : C.n2);
  const lx = { mast: 31, guard: 5, desk: 33, night: 18, bunk: 6, radio: 7, engine: 33, depot: 32, cargo: 20, lockers: 18, airlock: 30 }[key], ly = B - (key === "night" ? 31 : 4) - (key === "lockers" ? 4 : 0);
  p.rect(lx, ly + 2, 1, 4, C.greyl).ell(lx, ly, 1.4, 1.4, won ? C.au : C.greyd).px(lx, ly, won ? C.aul : C.grey);
  if (dark) for (let i = 0; i < 3; i++) p.rect(8 + i * 8, B + 6, 5, 4, C.n0); return p.outline(C.ink);
}
/** Where the lamp and chimney of each pod are, for lights and smoke. */
export const POINTS = { engine: { smoke: [8, POD_H - 54] }, bunk: { smoke: [28, POD_H - 50] }, mast: { blink: [18, POD_H - 93] }, guard: { beam: [32, POD_H - 49] } };

/** Sky and stars. warm 0..1 brings the sun closer to the horizon. */
export function skyPix(w, h, warm = 0, clear = 0, from = 0) {
  const p = new Pix(w, h), base = h - SNOW, day = Math.max(0, warm - 0.35) / 0.65;
  const bands = ["#070d1a", C.n0, "#0d1730", C.n1, "#15244a", "#1b2f5c"].concat(day > 0.05 ? ["#2c3f74", "#5a4a86"] : []).concat(day > 0.35 ? ["#a5587c"] : []).concat(day > 0.65 ? ["#ea7a5a"] : []).concat(day > 0.9 ? ["#ffb45e", "#ffd98a"] : []);
  for (let y = 0; y < base; y++) for (let x = 0; x < w; x++) p.px(x, y, ramp(bands, Math.pow(y / base, 1.15 - 0.55 * day), x, y, 0.8));
  for (let i = 0; i < w * h / 260 * (1 - 0.8 * day); i++) { const x = Math.floor(rnd(i, 11) * w), y = Math.floor(Math.pow(rnd(i, 12), 1.6) * base * 0.8), b = rnd(i, 13); if (y >= from && Math.abs(x - w / 2) < clear) continue; p.px(x, y, b > 0.93 ? C.s0 : b > 0.6 ? C.s3 : C.n4); if (b > 0.97) p.px(x - 1, y, C.n4).px(x + 1, y, C.n4).px(x, y - 1, C.n4).px(x, y + 1, C.n4); }
  if (day > 0.9) { const cx = Math.round(w * 0.325), cy = base - 42; p.ell(cx, cy, 30, 30, (nx, ny, x, y) => { const r = Math.hypot(nx, ny); return r > 0.72 && (x + y) % 2 ? p.at(x, y) : r > 0.72 ? "#ffd98a" : "#ffe6a8"; }); p.ell(cx, cy, 20, 20, (nx, ny, x, y) => ramp([C.s0, C.lampl, C.lamp], 0.25 + (nx * nx + ny * ny) * 0.75, x, y, 0.5)); } return p;
}
/** The mountains, see-through above the ridge. */
export function ridgePix(w, h, warm = 0) {
  const p = new Pix(w, h), base = h - SNOW, day = Math.max(0, warm - 0.35) / 0.65;
  const ridge = (s, amp, lift, cols, step) => { let hgt = 0; for (let x = 0; x < w; x++) { const t = x / step, i = Math.floor(t), f = t - i, a = rnd(i, s), b = rnd(i + 1, s); hgt = lift + (a + (b - a) * f) * amp; const top = base - hgt; for (let y = Math.floor(top); y < base; y++) p.px(x, y, ramp(cols, Math.min(1, (y - top) / 16 + (b > a ? 0.25 : 0)), x, y, 0.7)); } };
  ridge(21, 34, 8, day > 0.65 ? ["#c98aa8", "#6a5a92", "#3d3f74"] : [C.n4, "#26365e", "#1a2749"], 26); ridge(33, 20, 2, day > 0.65 ? ["#8a6b9c", "#453f77"] : ["#31446f", "#1b2a4e", "#16223f"], 17); return p;
}
/** Snow in front of the station. */
export function snowPix(w, h = SNOW, warm = 0) {
  const p = new Pix(w, h), top = warm > 0.95 ? ["#fff0dc", "#f0cfc6", "#b79dbb", "#6b6c9c", "#38497a"] : ["#a9bfd8", "#7d97bb", "#566f9c", "#3b5180", "#26375f"];
  for (let x = 0; x < w; x++) { const lift = Math.round(1.5 + Math.sin(x / 31) * 1.2 + Math.sin(x / 9.3) * 0.5); for (let y = lift; y < h; y++) p.px(x, y, ramp(top, Math.pow((y - lift) / (h - 2), 0.72), x, y, 0.9)); }
  for (let i = 0; i < w / 5; i++) { const x = rnd(i, 41) * w, y = 5 + rnd(i, 42) * (h - 12); p.rect(x, y, 3 + rnd(i, 43) * 6, 1, rnd(i, 44) > 0.5 ? "#8ea8ca" : "#4a628f"); } return p;
}
