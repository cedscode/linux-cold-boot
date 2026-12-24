/** SHA-256, so checksums in the game match the ones a real machine prints. */
const H0 = [], KK = [];
for (let n = 2; KK.length < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { const f = x => ((x - Math.floor(x)) * 4294967296) | 0; if (H0.length < 8) H0.push(f(n ** (1 / 2))); KK.push(f(n ** (1 / 3))); } }
export function sha256(str) {
  const b = [...new TextEncoder().encode(str)], len = b.length * 8; b.push(0x80); while (b.length % 64 !== 56) b.push(0);
  for (let i = 7; i >= 0; i--) b.push(Math.floor(len / 2 ** (8 * i)) & 255);
  const h = H0.slice(), w = new Int32Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3] : (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, B, c, d, e, f, g, H] = h;
    for (let i = 0; i < 64; i++) { const t1 = (H + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + KK[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & B) ^ (a & c) ^ (B & c))) | 0; H = g; g = f; f = e; e = (d + t1) | 0; d = c; c = B; B = a; a = (t1 + t2) | 0; }
    [a, B, c, d, e, f, g, H].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
