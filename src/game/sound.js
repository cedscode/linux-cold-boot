/** All sounds are made here, from oscillators and noise. No audio files. */
let ctx = null, out = null, windNode = null, S = { sound: true, volume: 0.5, keys: false, wind: false };

function on() {
  if (typeof AudioContext === "undefined") return null; if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = S.volume; const lim = ctx.createDynamicsCompressor(); out.connect(lim).connect(ctx.destination); }
  if (ctx.state === "suspended") ctx.resume().catch(() => {}); return ctx;
}
/** One note. slide = frequency at the end. */
function tone(f, at, len, { type = "square", vol = 0.12, slide = null, attack = 0.004 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.03);
}
let white = null;
function noise(at, len, { vol = 0.12, freq = 1200, q = 0.8, type = "bandpass", slide = null } = {}) {
  if (!white) { white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + at, n = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); n.buffer = white; n.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + len); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); n.connect(f).connect(g).connect(out); n.start(t, Math.random() * 0.5); n.stop(t + len + 0.03);
}
const run = (notes, gap, len, o) => notes.forEach((f, i) => tone(f, i * gap, len, o));
const BANK = {
  key: () => noise(0, 0.018, { vol: 0.035, freq: 2600 + Math.random() * 900, q: 1.4 }), enter: () => { noise(0, 0.03, { vol: 0.05, freq: 900, q: 1 }); }, tab: () => noise(0, 0.015, { vol: 0.04, freq: 3800 }), bell: () => tone(330, 0, 0.07, { vol: 0.05, type: "triangle" }),
  pass: () => { tone(659, 0, 0.09, { vol: 0.07 }); tone(988, 0.08, 0.2, { vol: 0.07 }); }, near: () => { tone(294, 0, 0.12, { type: "triangle", vol: 0.1 }); tone(277, 0.1, 0.16, { type: "triangle", vol: 0.08 }); }, hint: () => { tone(740, 0, 0.05, { type: "triangle", vol: 0.1 }); tone(880, 0.05, 0.08, { type: "triangle", vol: 0.09 }); }, click: () => tone(520, 0, 0.035, { type: "triangle", vol: 0.08 }),
  win: () => { run([523, 659, 784, 1047], 0.09, 0.22, { vol: 0.08 }); tone(1319, 0.38, 0.5, { vol: 0.06 }); tone(262, 0, 0.55, { type: "triangle", vol: 0.12 }); }, hatch: () => { noise(0, 0.04, { vol: 0.12, freq: 1800 }); tone(1200, 0.03, 0.07, { slide: 1900, type: "sine", vol: 0.1 }); tone(1500, 0.12, 0.08, { slide: 2200, type: "sine", vol: 0.08 }); },
  hit: () => { noise(0, 0.16, { vol: 0.24, freq: 900, slide: 160 }); tone(220, 0, 0.2, { slide: 70, vol: 0.12 }); }, taunt: () => { tone(98, 0, 0.18, { type: "sawtooth", vol: 0.07, slide: 82 }); tone(82, 0.14, 0.26, { type: "sawtooth", vol: 0.06, slide: 58 }); },
  down: () => { noise(0, 0.7, { vol: 0.28, freq: 700, slide: 60, type: "lowpass" }); tone(330, 0, 0.7, { slide: 40, vol: 0.12 }); run([392, 523, 659, 784, 1047, 1319], 0.08, 0.26, { vol: 0.07 }); tone(1568, 0.6, 0.7, { vol: 0.05 }); }, bad: () => { tone(196, 0, 0.14, { type: "triangle", vol: 0.12 }); tone(156, 0.12, 0.24, { type: "triangle", vol: 0.1 }); },
  off: () => { tone(420, 0, 0.45, { slide: 36, type: "sawtooth", vol: 0.07 }); noise(0, 0.12, { vol: 0.1, freq: 400 }); }, boot: () => { tone(988, 0, 0.09, { vol: 0.07 }); tone(60, 0.05, 1.1, { slide: 128, type: "sawtooth", vol: 0.03, attack: 0.3 }); }, warp: () => { tone(180, 0, 0.6, { slide: 1500, type: "sine", vol: 0.09 }); noise(0, 0.6, { vol: 0.06, freq: 400, slide: 3000 }); },
  train: () => { for (let i = 0; i < 12; i++) noise(i * 0.3, 0.13, { vol: 0.12, freq: 300 + (i % 2) * 120, q: 0.6 }); tone(622, 0.3, 0.5, { vol: 0.05 }); tone(740, 0.3, 0.5, { vol: 0.05 }); tone(622, 1, 0.9, { vol: 0.05 }); tone(740, 1, 0.9, { vol: 0.05 }); }, unlock: () => { noise(0, 0.03, { vol: 0.11, freq: 3200, q: 2 }); tone(1047, 0.05, 0.07, { type: "triangle", vol: 0.08 }); tone(1568, 0.11, 0.18, { type: "triangle", vol: 0.07 }); }, lamp: () => { tone(880, 0, 0.06, { vol: 0.05 }); tone(1175, 0.06, 0.14, { vol: 0.05 }); }, alarm: () => { for (let i = 0; i < 3; i++) { tone(622, i * 0.26, 0.11, { vol: 0.05 }); tone(466, i * 0.26 + 0.12, 0.11, { vol: 0.05 }); } }
};
export function play(name) { if (!S.sound || (name === "key" || name === "enter") && !S.keys || !BANK[name]) return; try { if (on()) BANK[name](); } catch { /* sound is never worth an error */ } }

/** Brown noise with a slow gust. Runs only while switched on. */
function wind(want) {
  if (!want) { windNode?.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4); const w = windNode; windNode = null; if (w) setTimeout(() => { w.n.stop(); w.l.stop(); }, 500); return; }
  if (windNode || !on()) return; const buf = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), d = buf.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.2; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[d.length - 4000 + i] * (1 - i / 4000);
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); n.buffer = buf; n.loop = true; n.loopEnd = 6 - 4000 / ctx.sampleRate; f.type = "lowpass"; f.frequency.value = 420; l.frequency.value = 0.07; lg.gain.value = 190; l.connect(lg).connect(f.frequency); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 1.5); n.connect(f).connect(g).connect(out); n.start(); l.start(); windNode = { n, g, l };
}
/** Apply the settings. Wind needs one click or key press on the page before the browser allows it. */
export function setSound(settings) { S = { ...S, ...settings }; if (out) out.gain.value = S.volume; if (ctx || (S.wind && S.sound)) wind(S.wind && S.sound); }
