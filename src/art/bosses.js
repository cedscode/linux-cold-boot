/** The eleven monsters. Each is 72 by 60 and drawn in code. mood: idle, hurt, down. */
import { C, Pix, lit, ramp, rnd } from "./pix.js";

const W = 72, H = 60, X = 36;
const eyesOf = (p, list, mood, { white = C.s0, iris = C.ink, r = 4 } = {}) => {
  for (const [x, y, rr = r] of list) {
    if (mood === "down") { p.line(x - rr + 1, y - rr + 1, x + rr - 1, y + rr - 1, iris === C.ink ? C.ink : white, 1.6).line(x + rr - 1, y - rr + 1, x - rr + 1, y + rr - 1, iris === C.ink ? C.ink : white, 1.6); continue; }
    if (mood === "hurt") { p.line(x - rr, y - 1, x + rr, y + 1, iris === C.ink ? C.ink : white, 2); continue; }
    p.ell(x, y, rr, rr, white).ell(x + 0.6, y + 0.8, rr * 0.45, rr * 0.55, iris).px(x - 1, y - 1, white === C.s0 ? C.s0 : white);
  }
};
const teeth = (p, x, y, n, w, h, c = C.s1) => { for (let i = 0; i < n; i++) p.poly([[x + i * w, y], [x + i * w + w, y], [x + i * w + w / 2, y + h]], c).rect(x + i * w, y, w - 1, 1, c); };

const DRAW = {
  yeti(p, m) {
    const fur = lit([C.s0, C.s1, C.s2, C.s3, C.s4], 0.9), tuft = (cx, cy, rx, ry, n, s) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = rnd(i, s) * 1.6; p.ell(cx + Math.cos(a) * (rx + k), cy + Math.sin(a) * (ry + k), 2.6, 3, (nx, ny, x, y) => ramp([C.s0, C.s1, C.s2, C.s3, C.s4], 0.5 + Math.sin(a) * 0.38 + Math.cos(a) * 0.12, x, y, 0.9)); } };
    p.poly([[20, 12], [12, 1], [25, 7]], C.tan).poly([[52, 12], [60, 1], [47, 7]], C.tan);
    tuft(X, 35, 22, 18, 34, 3); p.ell(X, 36, 22, 19, fur); tuft(X, 19, 16, 12, 26, 5); p.ell(X, 19, 16, 13, fur);
    p.ell(X, 20, 11.5, 9, lit([C.ice, C.iced, "#2c6ea3"], 0.6)); eyesOf(p, [[30, 17], [42, 17]], m, { white: C.lamp }); p.rect(26, 11, 8, 2, C.s3).rect(38, 11, 8, 2, C.s3);
    p.rect(28, 24, 17, 5, C.ink); teeth(p, 29, 24, 5, 3, 3); if (m !== "down") p.rect(33, 28, 6, 1, C.alarm);
    p.ell(9, 39, 6, 11, fur).ell(63, 39, 6, 11, fur).ell(10, 48, 5, 4, C.iced).ell(62, 48, 5, 4, C.iced);
    p.rect(2, 47, 15, 11, C.brownl).rect(2, 47, 15, 2, C.tan).rect(8, 47, 3, 11, C.lampd).poly([[52, 50], [66, 46], [70, 56], [56, 59]], C.s0).line(56, 52, 65, 49, C.s3).line(57, 54, 66, 51, C.s3).line(58, 56, 64, 54, C.s3);
    p.rect(24, 51, 24, 8, (a, b, x, y) => y % 2 ? C.s1 : C.s2).rect(28, 48, 18, 3, C.lamp);
  },
  static(p, m) {
    for (let y = 26; y < 58; y++) { const w = 20 - Math.abs(y - 36) * 0.35 + Math.sin(y * 0.9) * 4 + rnd(y, 7) * 4; for (let x = X - w; x <= X + w; x++) { const n = rnd(Math.round(x), y, 2); if (n > 0.12 + Math.max(0, y - 46) * 0.055) p.px(x, y, n > 0.82 ? C.s0 : n > 0.6 ? C.greyl : n > 0.38 ? C.grey : n > 0.2 ? C.greyd : C.n2); } }
    p.line(28, 6, 18, 0, C.greyl, 1.6).line(44, 6, 54, 0, C.greyl, 1.6).ell(18, 1, 1.5, 1.5, C.alarm).ell(54, 1, 1.5, 1.5, C.alarm);
    p.rect(13, 6, 46, 31, lit([C.brownl, C.brown, C.brownd], 0.6)).rect(16, 9, 34, 25, C.ink).rect(17, 10, 32, 23, (a, b, x, y) => { const n = rnd(x, y, 5); return n > 0.75 ? C.s2 : n > 0.5 ? C.grey : n > 0.25 ? C.greyd : C.n1; });
    for (const y of [14, 22, 29]) p.rect(17, y, 32, 1, C.s1); p.rect(52, 11, 5, 5, C.lampd).rect(53, 12, 3, 3, C.lamp).rect(52, 19, 5, 5, C.lampd).rect(53, 20, 3, 3, C.lamp); for (let i = 0; i < 4; i++) p.rect(52, 26 + i * 2, 5, 1, C.brownd);
    p.rect(20, 13, 10, 9, C.ink).rect(36, 13, 10, 9, C.ink).rect(21, 24, 24, 7, C.ink); if (m === "down") { p.line(22, 15, 28, 20, C.s1, 1.5).line(28, 15, 22, 20, C.s1, 1.5).line(38, 15, 44, 20, C.s1, 1.5).line(44, 15, 38, 20, C.s1, 1.5).rect(23, 27, 20, 1, C.s1); }
    else { p.rect(22, 15, 6, m === "hurt" ? 1 : 5, C.alarm).rect(38, 15, 6, m === "hurt" ? 1 : 5, C.alarm); let y0 = 27; for (let x = 23; x < 44; x++) { const y1 = 27 + Math.round(Math.sin(x * 1.7) * 2.4); p.line(x - 1, y0, x, y1, C.au); y0 = y1; } }
    for (const [x, y, w] of [[3, 30, 8], [60, 24, 9], [2, 44, 10], [58, 47, 11], [6, 53, 6]]) p.rect(x, y, w, 1, C.greyl).rect(x + 2, y + 2, w - 3, 1, C.greyd);
  },
  imposter(p, m) {
    const body = lit([C.violet, C.violetd, "#33276b", C.n1], 0.8); p.ell(X, 38, 21, 20, body).ell(X, 20, 16, 15, body); p.ell(X, 43, 13, 13, lit([C.s2, C.s3, C.s4], 0.7));
    p.poly([[17, 28], [6, 46], [11, 49], [22, 40]], body).poly([[55, 28], [66, 46], [61, 49], [50, 40]], body); p.ell(26, 58, 7, 2, C.redd).ell(46, 58, 7, 2, C.redd);
    p.rect(17, 17, 38, 1, C.brownd); // the elastic
    if (m === "down") { p.ell(X, 20, 11, 10, C.n1).ell(31, 19, 2.4, 2.4, C.s1).ell(42, 19, 2.4, 2.4, C.s1).rect(33, 26, 8, 1, C.s1); p.ell(56, 51, 11, 7, C.s1).ell(52, 50, 1.6, 1.6, C.ink).ell(60, 50, 1.6, 1.6, C.ink).rect(54, 53, 5, 2, C.red); return; }
    const mask = (dx, dy, c, d) => { p.ell(X + dx, 19 + dy, 13, 12, c).rect(X - 8 + dx, 7 + dy, 17, 2, d); };
    mask(4, 3, C.s3, C.s4); mask(0, 0, C.s1, C.s2); const h = m === "hurt" ? 1 : 0;
    p.poly([[X, 6], [X - 5, 12], [X + 5, 12]], C.n2); p.ell(30, 18, 3.6, h ? 1 : 3.6, C.ink).ell(42, 18, 3.6, h ? 1 : 3.6, C.ink); if (!h) p.rect(29, 17, 2, 2, C.alarm).rect(41, 17, 2, 2, C.alarm);
    p.poly([[31, 23], [42, 23], [36.5, 28]], C.red).rect(32, 23, 9, 1, C.redl); p.line(24, 25, 29, 28, C.ink).line(48, 25, 43, 28, C.ink).ell(26, 23, 1.6, 1, C.pink).ell(47, 23, 1.6, 1, C.pink);
    p.rect(26, 40, 20, 12, C.s0).rect(26, 40, 20, 3, C.alarm).rows(29, 45, ["eee.e.eee.eee", "e.e.e.e.e...e", "eee.e.eee..ee", "e...e.e......", "e...e.e....e."], { e: C.ink });
  },
  frost(p, m) {
    const ice = (a, b, c) => (nx, ny, x, y) => ramp([a, b, c], 0.5 + nx * 0.25 + ny * 0.35, x, y, 0.35);
    p.poly([[14, 58], [8, 36], [18, 22], [30, 58]], ice(C.ice, C.iced, "#2c6ea3")).poly([[58, 58], [65, 34], [54, 20], [42, 58]], ice(C.iced, "#2c6ea3", "#214f7d"));
    p.poly([[18, 58], [14, 30], [24, 14], [48, 14], [58, 30], [54, 58]], ice(C.icel, C.ice, C.iced)).poly([[22, 16], [27, 2], [33, 15]], ice(C.s0, C.icel, C.ice)).poly([[33, 14], [39, 0], [45, 15]], ice(C.icel, C.ice, C.iced)).poly([[45, 16], [53, 6], [54, 24]], ice(C.ice, C.iced, C.iced));
    p.poly([[24, 16], [34, 16], [28, 34], [18, 32]], C.s0).poly([[36, 16], [40, 16], [36, 28], [33, 28]], C.icel).line(48, 20, 53, 34, C.s0).line(20, 38, 24, 56, C.icel).line(30, 40, 26, 57, C.icel);
    p.poly([[23, 23], [34, 26], [33, 30], [24, 28]], C.ink).poly([[50, 23], [39, 26], [40, 30], [49, 28]], C.ink); if (m === "idle") p.rect(28, 26, 3, 2, C.au).rect(43, 26, 3, 2, C.au); else if (m === "down") p.rect(24, 25, 9, 2, C.ice).rect(40, 25, 9, 2, C.ice);
    p.rect(28, 34, 17, 4, C.ink); teeth(p, 28, 34, 4, 4, 3, C.icel);
    p.rect(30, 44, 13, 10, C.lampd).rect(31, 45, 11, 8, C.lamp).rect(35, 47, 3, 2, C.ink).rect(36, 48, 1, 4, C.ink).rect(32, 39, 2, 5, C.greyl).rect(39, 39, 2, 5, C.greyl).rect(33, 38, 7, 2, C.greyl); if (m === "down") p.line(33, 38, 40, 33, C.greyl, 2);
    p.poly([[4, 58], [9, 48], [13, 58]], C.icel).poly([[60, 58], [66, 46], [70, 58]], C.icel);
  },
  hydra(p, m) {
    const sc = lit([C.aul, C.au, C.aud, "#1d6b60"], 0.8), neck = (a, b, c, w = 8) => { for (let i = 0; i <= 24; i++) { const t = i / 24, u = 1 - t; p.ell(u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], w / 2 + u * 2, w / 2 + u * 2, (nx, ny, x, y) => ramp([C.au, C.aud, "#1d6b60"], 0.5 + nx * 0.4, x, y, 0.6)); } };
    const head = (x, y, f, mood) => { p.ell(x, y, 8, 6, sc).ell(x + f * 7, y + 2, 6, 4, sc); p.rect(f > 0 ? x + 4 : x - 12, y + 3, 9, 2, C.ink); for (let i = 0; i < 3; i++) p.px(x + f * (5 + i * 3), y + 3, C.s0).px(x + f * (6 + i * 3), y + 4, C.s0); eyesOf(p, [[x + f * 1, y - 2, 2.6]], mood, { white: C.lamp }); p.poly([[x - f * 5, y - 4], [x - f * 9, y - 10], [x - f * 1, y - 6]], C.red).px(x + f * 12, y, C.ink); };
    neck([28, 46], [6, 38], [14, 18]); neck([44, 46], [66, 38], [58, 16]); neck([X, 44], [30, 26], [35, 10], 9); p.ell(X, 48, 23, 11, sc).ell(X, 52, 14, 7, lit([C.lampl, C.lamp, C.lampd], 0.6));
    for (let y = 47; y < 58; y += 3) p.rect(26, y, 21, 1, C.lampd); head(15, 17, -1, m); head(57, 15, 1, m); head(37, 9, 1, m === "idle" ? "idle" : m);
    p.rect(12, 55, 9, 4, C.aud).rect(51, 55, 9, 4, C.aud); for (const x of [13, 16, 19, 52, 55, 58]) p.px(x, 58, C.s0);
    p.ell(X, 45, 4, 4, C.grey).ell(X, 45, 1.6, 1.6, C.ink); for (const [a, b] of [[0, -6], [0, 6], [6, 0], [-6, 0], [4, 4], [-4, 4], [4, -4], [-4, -4]]) p.rect(X + a - 1, 45 + b * 0.9 - 1, 2, 2, C.grey);
  },
  mimic(p, m) {
    const wood = (nx, ny, x, y) => y % 7 === 0 ? C.brownd : ramp([C.tan, C.brownl, C.brown], 0.35 + rnd(Math.floor(x / 5), Math.floor(y / 7), 4) * 0.4, x, y, 0.3), open = m === "down" ? 6 : m === "hurt" ? 3 : 0;
    p.poly([[10, 22 + open], [14, 4 + open], [60, 2 + open], [63, 20 + open]], wood).line(10, 22 + open, 14, 4 + open, C.brownd, 2).line(63, 20 + open, 60, 2 + open, C.brownd, 2).line(14, 4 + open, 60, 2 + open, C.tan, 2);
    p.rect(11, 20, 52, 14, C.n0); p.rect(9, 33, 56, 25, wood).rect(9, 33, 4, 25, C.brown).rect(61, 33, 4, 25, C.brown).rect(9, 33, 56, 2, C.tan).rect(9, 56, 56, 2, C.brownd);
    if (m !== "down") { eyesOf(p, [[27, 25, 4], [47, 25, 4]], m, { white: C.lamp, iris: C.alarmd }); }
    else p.line(24, 27, 30, 27, C.lamp, 1.5).line(44, 27, 50, 27, C.lamp, 1.5);
    for (let i = 0; i < 9; i++) p.poly([[12 + i * 5.6, 20 + open], [17 + i * 5.6, 20 + open], [14.5 + i * 5.6, 25 + open]], C.s1); for (let i = 0; i < 9; i++) p.poly([[12 + i * 5.6, 34], [17.4 + i * 5.6, 34], [14.8 + i * 5.6, 28]], C.s1);
    p.poly([[30, 32], [42, 32], [45, 49], [41, 54], [35, 54], [31, 48]], C.alarm).line(37, 33, 38, 50, C.alarmd, 1.5); p.poly([[13, 40], [27, 38], [28, 50], [14, 52]], C.s1).rows(15, 42, ["ee..eee.e...e", "e.e.e.e.ee.ee", "ee..ee..e.e.e", "e.e.e...e...e", "e.e.e...e...e"], { e: C.ink });
    p.rect(48, 41, 12, 9, C.lampd).rows(50, 43, ["e..e..e.", ".ee.ee.e", "e..e..e."], { e: C.brownd }); p.ell(8, 57, 4, 2, C.brown).ell(66, 57, 4, 2, C.brown);
  },
  walrus(p, m) {
    const hide = lit(["#b58d7c", "#94695c", "#73493f", "#54332e"], 0.9);
    p.ell(X, 53, 32, 6, C.greyl).ell(X, 52, 32, 5.5, C.grey).ell(X, 52, 27, 4, C.greyl).ell(X, 52, 8, 1.6, C.greyd); p.ell(58, 44, 13, 9, hide).poly([[62, 44], [72, 33], [71, 45], [66, 50]], hide); p.ell(38, 35, 26, 17, hide).ell(30, 20, 19, 16, hide);
    for (const [x, y] of [[50, 27], [55, 32], [47, 33], [57, 39], [51, 39]]) p.px(x, y, "#54332e").px(x + 1, y, "#54332e"); p.ell(20, 26, 9, 7, lit(["#d3b1a2", "#b58d7c", "#94695c"], 0.6)).ell(37, 26, 9, 7, lit(["#d3b1a2", "#b58d7c", "#94695c"], 0.6)); p.ell(28.5, 20, 4, 2.6, C.ink).px(27, 19, C.greyl);
    p.poly([[17, 31], [23, 31], [22, 50], [20, 50]], C.lampl).poly([[34, 31], [40, 31], [38, 50], [36, 50]], C.lampl).line(22, 32, 21, 48, C.lampd).line(39, 32, 37, 48, C.lampd); p.rect(24, 32, 10, m === "down" ? 2 : 4, C.wine);
    for (const [x, y] of [[14, 24], [17, 28], [21, 24], [25, 28], [33, 28], [37, 24], [41, 28], [44, 24]]) p.px(x, y, "#54332e"); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.line(28 + s * 13, 27 + i * 2, 28 + s * 22, 25 + i * 4, C.s2);
    if (m === "idle") p.ell(19, 13, 3, 3, C.s0).ell(38, 13, 3, 3, C.s0).ell(19.6, 13.8, 1.4, 1.4, C.ink).ell(38.6, 13.8, 1.4, 1.4, C.ink).rect(15, 9, 9, 3, "#73493f").rect(34, 9, 9, 3, "#73493f"); else if (m === "hurt") p.rect(15, 12, 8, 2, C.ink).rect(35, 12, 8, 2, C.ink); else p.line(16, 14, 22, 14, C.ink, 1.5).line(35, 14, 41, 14, C.ink, 1.5).rows(52, 2, ["bbbb...", "..b.bbb", ".b...b.", "bbbb.bbb"], { b: C.icel });
    p.ell(16, 47, 9, 4, hide).ell(45, 48, 9, 4, hide); p.rect(50, 47, 8, 6, C.au).rect(51, 48, 6, 1, C.aud).rect(51, 50, 6, 1, C.aud);
  },
  whiteout(p, m) {
    for (let i = 0; i < 460; i++) { const t = i / 460, a = t * Math.PI * 9 + 0.6, r = 4 + t * 29; const x = X + Math.cos(a) * r * 1.08, y = 30 + Math.sin(a) * r * 0.86; p.ell(x, y, 2.4 - t * 0.6, 2.2 - t * 0.6, (nx, ny, xx, yy) => ramp([C.s0, C.s1, C.s2, C.s3], 0.15 + t * 0.65 + ny * 0.25, xx, yy, 0.7)); }
    p.ell(X, 30, 19, 17, lit([C.s0, C.s0, C.s1, C.s2], 0.7)); for (let i = 0; i < 26; i++) { const y = 4 + Math.floor(rnd(i, 1) * 52), x = Math.floor(rnd(i, 2) * 70), w = 2 + Math.floor(rnd(i, 3) * 7); if (Math.hypot(x - X, y - 30) > 24) p.rect(x, y, w, 1, rnd(i, 4) > 0.5 ? C.s1 : C.s3); }
    const e = m === "down" ? 1.2 : m === "hurt" ? 2 : 5.6; p.ell(28, 26, 4.4, e, C.n1).ell(45, 26, 4.4, e, C.n1); if (m === "idle") p.rect(27, 25, 2, 3, C.ice).rect(44, 25, 2, 3, C.ice);
    if (m === "down") p.rect(31, 38, 11, 1, C.n3); else p.ell(36.5, 39, 6, m === "hurt" ? 3 : 5, C.n1).ell(36.5, 41, 3.4, 2, C.n3);
    for (const [x, y] of [[8, 10], [64, 8], [5, 40], [67, 46], [60, 56], [14, 55]]) p.px(x, y, C.s0).px(x - 1, y, C.s1).px(x + 1, y, C.s1).px(x, y - 1, C.s1).px(x, y + 1, C.s1);
  },
  stowaway(p, m) {
    p.rect(9, 41, 54, 17, lit([C.greyl, C.greyd, C.n3], 0.6)).rect(9, 41, 54, 2, C.greyl); for (let i = 0; i < 6; i++) p.rect(12 + i * 5, 46, 3, 8, C.ink); for (let i = 0; i < 4; i++) p.rect(44 + i * 4, 46, 2, 2, i === 2 ? C.lamp : C.alarm); p.rect(43, 51, 17, 3, C.alarmd).rect(43, 51, 13, 3, C.red);
    for (const x of [14, 26, 50, 58]) for (let i = 0; i < 5; i++) p.px(x + Math.round(Math.sin(i * 1.4 + x) * 1.6), 39 - i * 2, i < 3 ? C.red : C.redl);
    const cloak = lit([C.n4, C.n3, C.n2, C.n1], 0.9); p.poly([[X, 1], [18, 20], [13, 42], [59, 42], [54, 20]], cloak).ell(X, 18, 16, 15, cloak).poly([[X - 2, 0], [X + 9, 5], [X + 2, 9]], C.n3); p.ell(X, 20, 11, 10, C.n0);
    if (m === "down") p.line(28, 18, 33, 21, C.au, 1.5).line(33, 18, 28, 21, C.au, 1.5).line(39, 18, 44, 21, C.au, 1.5).line(44, 18, 39, 21, C.au, 1.5); else if (m === "hurt") p.rect(28, 19, 6, 1, C.au).rect(39, 19, 6, 1, C.au); else p.ell(31, 19, 3, 2.6, C.au).ell(42, 19, 3, 2.6, C.au).rect(31, 18, 1, 3, C.n0).rect(42, 18, 1, 3, C.n0);
    if (m !== "down") { p.rect(31, 25, 11, 1, C.s1); for (let i = 0; i < 5; i++) p.px(31 + i * 2.5, 26, C.s1); } p.ell(20, 38, 5, 3.4, C.aud).ell(52, 38, 5, 3.4, C.aud); for (const x of [17, 20, 23, 49, 52, 55]) p.px(x, 41, C.aul);
    p.line(52, 38, 66, 8, C.brown, 2).ell(64, 12, 7.5, 7, lit([C.alarm, C.alarm, C.alarmd], 0.6)).px(61, 9, C.s0).px(66, 13, C.s0).px(62, 15, C.s0).px(67, 8, C.s0).rect(62, 5, 4, 2, C.alarmd);
    p.line(18, 38, 8, 22, C.lampd, 1.4).ell(7, 20, 3, 3, C.lamp).ell(7, 20, 1, 1, C.n1).rect(9, 24, 3, 1, C.lamp);
  },
  cuckoo(p, m) {
    p.line(24, 50, 24, 58, C.lampd).line(48, 50, 48, 58, C.lampd).ell(24, 58, 2, 1.6, C.brownd).ell(48, 58, 2, 1.6, C.brownd);
    p.poly([[X, 14], [8, 32], [64, 32]], lit([C.redl, C.red, C.redd], 0.8)).rect(14, 31, 45, 22, (a, b, x, y) => x % 6 === 0 ? C.brownd : ramp([C.brownl, C.brown], 0.5 + a * 0.3, x, y, 0.4)).line(8, 32, X, 14, C.redl, 1.6); p.rect(12, 52, 49, 3, C.brownd);
    p.ell(X, 42, 9.5, 9.5, C.brownd).ell(X, 42, 8.4, 8.4, C.lampl); for (let i = 0; i < 12; i++) p.px(X + Math.sin(i / 6 * Math.PI) * 7, 42 - Math.cos(i / 6 * Math.PI) * 7, C.ink); p.line(X, 42, X, 36, C.ink, 1.4).line(X, 42, X + 4, 44, C.alarm, 1.4);
    const drop = m === "down" ? 9 : 0, lean = m === "hurt" ? 3 : 0; for (let i = 0; i < 6; i++) p.line(X - 4, 24 - i * 2 + drop, X + 4, 23 - i * 2 + drop, i % 2 ? C.greyl : C.grey, 1.4);
    const bird = lit([C.lampl, C.lamp, C.lampd], 0.7); p.ell(X + lean, 9 + drop, 10, 8, bird); p.poly([[X + 8 + lean, 5 + drop], [X + 24 + lean, m === "down" ? 10 + drop : 1 + drop], [X + 10 + lean, 9 + drop]], C.red).poly([[X + 8 + lean, 10 + drop], [X + 21 + lean, 13 + drop], [X + 8 + lean, 13 + drop]], C.redd);
    p.poly([[X - 8 + lean, 4 + drop], [X - 15 + lean, drop], [X - 6 + lean, 1 + drop]], C.lampd).poly([[X - 9 + lean, 9 + drop], [X - 17 + lean, 9 + drop], [X - 8 + lean, 12 + drop]], C.lampd); eyesOf(p, [[X + 3 + lean, 7 + drop, 3.2]], m, {});
    for (const [x, y] of [[4, 44], [67, 40]]) p.ell(x, y, 3, 3.6, C.s1).px(x - 1, y - 1, C.ice).px(x + 1, y + 1, C.ice);
  },
  panic(p, m) {
    const cloud = lit([C.n4, C.n3, C.n2, C.n1, C.n0], 1); for (const [x, y, rx, ry] of [[14, 30, 13, 11], [58, 30, 13, 11], [24, 17, 14, 12], [49, 16, 14, 12], [X, 13, 14, 12], [X, 33, 24, 16], [20, 41, 12, 9], [53, 41, 12, 9]]) p.ell(x, y, rx, ry, cloud);
    const bolt = (x, y, s = 1) => p.poly([[x, y], [x + 6 * s, y], [x + 3 * s, y + 6], [x + 7 * s, y + 6], [x - 2 * s, y + 16], [x + 1 * s, y + 8], [x - 3 * s, y + 8]], m === "down" ? C.greyd : C.lamp); bolt(14, 44); bolt(56, 44, -1); bolt(33, 47); 
    p.rect(17, 14, 39, 27, lit([C.greyl, C.grey, C.greyd], 0.5)).rect(19, 16, 35, 21, C.n0).rect(20, 17, 33, 19, m === "down" ? (a, b, x, y) => y % 2 ? C.n1 : C.n2 : (a, b, x, y) => y % 2 ? C.alarmd : "#8c1f36").rect(46, 38, 6, 2, C.alarm).rect(20, 38, 12, 1, C.greyd);
    if (m === "down") p.line(26, 22, 31, 27, C.au, 1.5).line(31, 22, 26, 27, C.au, 1.5).line(41, 22, 46, 27, C.au, 1.5).line(46, 22, 41, 27, C.au, 1.5).rect(31, 31, 11, 1, C.au);
    else { const h = m === "hurt"; p.poly([[23, 19], [33, 23], [33, 27], [24, h ? 21 : 26]], C.s0).poly([[50, 19], [40, 23], [40, 27], [49, h ? 21 : 26]], C.s0); if (!h) p.rect(29, 23, 2, 3, C.ink).rect(42, 23, 2, 3, C.ink); p.poly([[27, 30], [46, 30], [43, 35], [30, 35]], C.n0); teeth(p, 27, 30, 5, 4, 3); }
    p.line(47, 17, 43, 21, C.s1).line(43, 21, 46, 23, C.s1).line(46, 23, 42, 29, C.s2); p.rect(2, 8, 13, 10, C.greyd).rect(3, 9, 11, 7, C.n0).rect(5, 11, 7, 1, C.alarm).rect(5, 13, 4, 1, C.alarm).rect(58, 4, 12, 10, C.greyd).rect(59, 5, 10, 7, C.n0).rows(61, 6, ["r...r", ".r.r.", "..r..", ".r.r.", "r...r"], { r: C.alarm });
  }
};
export const BOSSES = Object.keys(DRAW);
const made = new Map();
/** A monster in a mood. hurt is only shown for a moment after a hit. */
export function boss(key, mood = "idle") {
  const id = key + mood; if (made.has(id)) return made.get(id);
  const p = new Pix(W, H); DRAW[key](p, mood); if (key !== "whiteout" && key !== "static") p.outline(C.ink); made.set(id, p); return p;
}
