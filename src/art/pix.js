/** A tiny painter for pixel art: shapes on a grid, and sprites written as rows of letters. No DOM in here. */
export const C = {
  n0: "#0a1222", n1: "#101b33", n2: "#1a2947", n3: "#2c3f66", n4: "#47608f", n5: "#6f8bb8",
  s0: "#ffffff", s1: "#e9f1f7", s2: "#c7d6e4", s3: "#9db4cb", s4: "#6f89a6",
  ink: "#14203a", red: "#ff6b35", redd: "#c8451c", redl: "#ff9a5a", wine: "#7d2b28",
  lamp: "#ffd25e", lampl: "#fff0b8", lampd: "#d99a2b", brown: "#7a4a2b", brownd: "#4f2f22", brownl: "#a8703f", tan: "#d8a673", skin: "#f0c09a", skind: "#cf9670", skin2: "#a8714c", skin2d: "#83533a",
  au: "#5fe0b0", aud: "#2a9a86", aul: "#b2f7dc", ice: "#7cc4f0", iced: "#3f8fcb", icel: "#c9ecff", alarm: "#ff4d5e", alarmd: "#a8283f", violet: "#8a6bd6", violetd: "#4d3b8c", pink: "#ffb3b8", grey: "#8a93a6", greyd: "#5a6376", greyl: "#b9c1d0"
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Pick a colour from light to dark for v in 0..1, dithered at the borders. soft 0 = hard bands. */
export function ramp(colors, v, x, y, soft = 0.5) { const t = v * colors.length - 0.5 + ((BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * soft; return colors[Math.max(0, Math.min(colors.length - 1, Math.round(t)))]; }
/** Fill for round things, lit from the upper left. */
export const lit = (colors, soft = 0.5) => (nx, ny, x, y) => ramp(colors, Math.max(0, Math.min(0.999, 0.5 + nx * 0.28 + ny * 0.42 + (nx * nx + ny * ny) * 0.12)), x, y, soft);
/** Repeatable noise in 0..1. */
export const rnd = (x, y = 0, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); }
  px(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; return this; }
  at(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : null; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, typeof c === "function" ? c(i / w * 2 - 1, j / h * 2 - 1, x + i, y + j) : c); return this; }
  ell(cx, cy, rx, ry, c) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const nx = (x - cx) / (rx + 0.35), ny = (y - cy) / (ry + 0.35); if (nx * nx + ny * ny <= 1) this.px(x, y, typeof c === "function" ? c(nx, ny, x, y) : c); } return this; }
  poly(P, c) {
    const ys = P.map(p => p[1]), a = Math.floor(Math.min(...ys)), b = Math.ceil(Math.max(...ys)), xs = P.map(p => p[0]), l = Math.min(...xs), r = Math.max(...xs);
    for (let y = a; y <= b; y++) for (let x = Math.floor(l); x <= Math.ceil(r); x++) { let inside = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } if (inside) this.px(x, y, typeof c === "function" ? c((x - l) / (r - l || 1) * 2 - 1, (y - a) / (b - a || 1) * 2 - 1, x, y) : c); } return this;
  }
  line(x0, y0, x1, y1, c, t = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (t <= 1) this.px(x, y, c); else this.ell(x, y, t / 2, t / 2, c); } return this; }
  /** Rows of letters. Space and dot are see-through. map: letter -> colour. */
  rows(x, y, rows, map) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== " " && ch !== "." && map[ch]) this.px(x + i, y + j, map[ch]); })); return this; }
  /** Draw a one-pixel line around everything that is there. */
  outline(c = C.ink) { const add = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.at(x, y) && (this.at(x - 1, y) || this.at(x + 1, y) || this.at(x, y - 1) || this.at(x, y + 1))) add.push([x, y]); for (const [x, y] of add) this.px(x, y, c); return this; }
  stamp(p, x, y, { flip = false, tint = null } = {}) { for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) { const c = p.d[j * p.w + (flip ? p.w - 1 - i : i)]; if (c) this.px(x + i, y + j, tint ?? c); } return this; }
  /** Copy the left half onto the right. */
  mirror() { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w / 2; x++) this.d[y * this.w + this.w - 1 - x] = this.d[y * this.w + x]; return this; }
  copy() { const p = new Pix(this.w, this.h); p.d = this.d.slice(); return p; }
}

const cache = new WeakMap();
/** The same picture as a small canvas, made once. Browser only. */
export function canvasOf(p) {
  let c = cache.get(p); if (c) return c; c = document.createElement("canvas"); c.width = p.w; c.height = p.h; const g = c.getContext("2d"), im = g.createImageData(p.w, p.h);
  p.d.forEach((col, i) => { if (!col) return; const n = parseInt(col.slice(1), 16); im.data[i * 4] = n >> 16; im.data[i * 4 + 1] = (n >> 8) & 255; im.data[i * 4 + 2] = n & 255; im.data[i * 4 + 3] = 255; });
  g.putImageData(im, 0, 0); cache.set(p, c); return c;
}
