/** The living pictures: the station on the home screen, and the arena of a boss. Drawn on a small canvas, a few frames a second. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { C, Pix, canvasOf, rnd } from "../art/pix.js";
import { dash, penguin } from "../art/penguins.js";
import { boss as bossPix } from "../art/bosses.js";
import { PITCH, POD_H, POINTS, SNOW, podPix, ridgePix, skyPix, snowPix } from "../art/station.js";
import { beside } from "./fit.js";
import { snap, useDpr } from "./Sprite.jsx";

/** Calls draw(ctx, t) about `fps` times a second while the page is visible. still = one picture only. */
export function useLoop(ref, draw, { fps = 12, still = false } = {}) {
  const f = useRef(draw); f.current = draw; useEffect(() => { const g = ref.current?.getContext("2d"); if (!g) return; const once = () => f.current(g, performance.now() / 1000); once(); if (still) return; const t = setInterval(() => { if (!document.hidden) once(); }, 1000 / fps); return () => clearInterval(t); }, [ref, fps, still]);
  useEffect(() => { const g = ref.current?.getContext("2d"); if (g) f.current(g, performance.now() / 1000); });
}
/** Width of an element, in CSS px. */
export function useWidth(ref) { const [w, set] = useState(0); useLayoutEffect(() => { const m = () => set(ref.current?.clientWidth ?? 0); m(); const o = new ResizeObserver(m); o.observe(ref.current); return () => o.disconnect(); }, [ref]); return w; }

function aurora(g, w, base, t, strength) {
  if (strength <= 0) return; for (let x = 0; x < w; x += 2) {
    const a = Math.max(0, 0.42 + 0.4 * Math.sin(x * 0.021 + t * 0.13) + 0.25 * Math.sin(x * 0.057 - t * 0.21)) * strength; if (a < 0.04) continue; const y = base - 66 + Math.sin(x * 0.018 + t * 0.11) * 9 + Math.sin(x * 0.049 - t * 0.17) * 5, h = 26 + Math.sin(x * 0.11 + t * 0.5) * 9;
    for (let k = 0; k < 7; k++) { g.globalAlpha = Math.round(a * [0.75, 0.62, 0.48, 0.34, 0.23, 0.14, 0.07][k] * 12) / 12; g.fillStyle = k < 3 ? C.au : k < 5 ? "#4fb9c9" : C.violet; g.fillRect(x, Math.round(y - h * k / 7), 2, Math.ceil(h / 7) + 1); }
  } g.globalAlpha = 1;
}
const flakes = (g, w, h, t, n, wind = 6, fall = 9, clear = 0, from = 0) => { for (let i = 0; i < n; i++) { const s = 0.5 + rnd(i, 61), x = (rnd(i, 62) * w + t * wind * s + Math.sin(t * 0.7 + i) * 3) % w, y = (rnd(i, 63) * h + t * fall * s) % h; if (clear && y >= from && Math.abs((x + w) % w - w / 2) < clear) continue; g.fillStyle = s > 1.1 ? C.s1 : C.s3; g.fillRect(Math.round((x + w) % w), Math.round(y), 1, 1); } };

/** Colony birds that wander about in the snow. */
class Walker {
  constructor(id, scarf, w) { this.id = id; this.scarf = scarf; let h = 7; for (const c of id) h = (h * 33 + c.charCodeAt(0)) % 9973; const s = rnd(h, 11, 3); this.x = 6 + rnd(h, 23, 5) * (w - 28); this.y = s; this.dir = s > 0.5 ? 1 : -1; this.wait = s * 90; this.go = 0; }
  step(w) { if (this.wait > 0) { this.wait--; if (this.wait <= 0) { this.go = 16 + Math.random() * 50; this.dir = this.x < 24 ? 1 : this.x > w - 44 ? -1 : Math.random() > 0.5 ? 1 : -1; } return; } this.x += this.dir * 0.55; if (--this.go <= 0 || this.x < 4 || this.x > w - 22) { this.wait = 40 + Math.random() * 160; this.x = Math.max(4, Math.min(w - 22, this.x)); } }
  get pix() { return penguin(this.id, { scarf: this.scarf, hop: this.go > 0 && this.wait <= 0 && Math.floor(this.go / 2) % 2 ? 1 : 0 }); }
}

/**
 * pods: [{ key, name, topic, lit: [bool], won }]. next: index of the pod with the next mission.
 * birds: [[id, scarf]]. warm: 0..1. onPick(i) when a pod is chosen.
 */
export function Station({ pods, next, birds, warm, picked, onPick, still = false, tall = 0.46, children }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), [hot, setHot] = useState(-1), [vh, setVh] = useState(() => window.innerHeight); useEffect(() => { const f = () => setVh(window.innerHeight); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  // The biggest whole-pixel scale that shows every pod. In a narrow window it would get too small to enjoy: then the row is wider than the window, and pans.
  const row = pods.length * PITCH + 6, least = Math.max(1, Math.round(1.6 * dpr)), fit = Math.floor(beside(width, window.innerWidth) * dpr / row), pans = width > 0 && fit < least, s = (pans ? least : Math.max(1, fit)) / dpr, W = Math.max(1, pans ? row + 28 : Math.ceil(width / s)), H = Math.max(126, Math.min(176, Math.round(vh * tall * (pans ? 0.7 : 1) / s))), ground = H - SNOW, x0 = Math.round((W - pods.length * PITCH) / 2), top = ground - POD_H + 6;
  const L = useMemo(() => width ? { sky: canvasOf(skyPix(W, H, warm)), ridge: canvasOf(ridgePix(W, H, warm)), snow: canvasOf(snowPix(W, SNOW + 3, warm)) } : null, [W, H, warm, width]);
  const P = useMemo(() => pods.map(p => { const pix = podPix(p.key, p), glow = new Pix(PITCH + 2, POD_H + 2).stamp(pix, 1, 1, { tint: "#ffffff" }), ring = new Pix(PITCH + 2, POD_H + 2); for (let y = 0; y < ring.h; y++) for (let x = 0; x < ring.w; x++) if (!glow.at(x, y) && (glow.at(x - 1, y) || glow.at(x + 1, y) || glow.at(x, y - 1) || glow.at(x, y + 1))) ring.px(x, y, C.lamp); return { pix: canvasOf(pix), ring: canvasOf(ring) }; }), [pods]);
  const flock = useRef([]); useMemo(() => { if (!width) return; const had = new Map(flock.current.map(b => [b.id, b])); flock.current = birds.map(([id, scarf]) => { const b = had.get(id) ?? new Walker(id, scarf, W); b.scarf = scarf; b.x = Math.min(b.x, W - 22); return b; }); }, [birds, W, width]);
  useLoop(cv, (g, t) => {
    if (!L) return; g.imageSmoothingEnabled = false; g.drawImage(L.sky, 0, 0); aurora(g, W, ground, still ? 3 : t, warm > 0.95 ? 0.25 : 0.4 + warm * 0.6); g.drawImage(L.ridge, 0, 0); g.drawImage(L.snow, 0, ground - 3);
    pods.forEach((p, i) => { const x = x0 + i * PITCH, live = p.lit.some(Boolean) || p.won; g.drawImage(P[i].pix, x, top); if (i === hot || i === picked) g.drawImage(P[i].ring, x - 1, top - 1); const q = POINTS[p.key];
      if (live && q?.smoke && !still) for (let k = 0; k < 5; k++) { const a = (t * 0.35 + k / 5) % 1; g.globalAlpha = 0.5 * (1 - a); g.fillStyle = C.s3; const r = 1 + Math.floor(a * 4); g.fillRect(Math.round(x + q.smoke[0] + a * 9 + Math.sin(t + k * 2) * 1.5), Math.round(top + q.smoke[1] - a * 22), r, r); } g.globalAlpha = 1; if (q?.blink && live && (still || Math.floor(t * 0.8) % 2)) { g.fillStyle = "#ffb0b6"; g.fillRect(x + q.blink[0], top + q.blink[1] - 1, 2, 2); }
      if (live) { g.globalAlpha = 0.16; g.fillStyle = C.lamp; g.fillRect(x + 4, ground + 6, PITCH - 8, 3); g.fillRect(x + 8, ground + 9, PITCH - 16, 2); g.globalAlpha = 1; } });
    const F = flock.current, items = F.map(b => { if (!still) b.step(W); return { y: ground + 4 + b.y * (SNOW - 26) + 18, d: () => g.drawImage(canvasOf(b.pix), Math.round(b.x), Math.round(ground + 1 + b.y * (SNOW - 26)), 18, 24) }; });
    if (next >= 0) { const x = x0 + next * PITCH + 1; items.push({ y: ground + 26, d: () => g.drawImage(canvasOf(dash({ mood: "idle", blink: !still && t % 5 < 0.15 })), x, ground - 9) }); }
    items.sort((a, b) => a.y - b.y).forEach(i => i.d()); if (!still) flakes(g, W, H, t, Math.round(W / 11));
  }, { still, fps: 12 });
  const pan = useRef(null), eye = picked >= 0 ? picked : (pods.length - 1) / 2; useEffect(() => { if (pans) pan.current.scrollLeft = (x0 + (eye + 0.5) * PITCH) * s - width / 2; }, [pans, eye, x0, s, width]);
  return <div className="station" ref={box}>{children}<div className="pan" ref={pan}><div className="view" style={{ width: pans ? W * s : "100%", height: H * s }}><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} aria-hidden="true" />{width > 0 && <div className={`doors ${PITCH * s < 104 ? "tight" : ""}`} style={{ "--room": `${x0 * s}px` }}>{pods.map((p, i) => <button key={p.key} type="button" className={i === picked ? "on" : ""} style={{ left: (x0 + i * PITCH) * s, width: PITCH * s, top: (ground - 46) * s, height: (46 + SNOW) * s }} aria-pressed={i === picked} aria-label={`${p.name}: ${p.topic}. ${p.lit.filter(Boolean).length} of ${p.lit.length} missions done${p.won ? ", boss beaten" : ""}`} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(-1)} onFocus={() => setHot(i)} onBlur={() => setHot(-1)} onClick={() => onPick(i)}><span>{p.name}</span></button>)}</div>}</div></div></div>;
}

/** The boss. hit counts up with every hit; storm 0..1 makes more snow. The snow only moves when something happens. */
export function Arena({ boss, hit, down, storm = 0, still = false }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), s = snap(window.innerHeight < 820 ? 2 : Math.max(2, Math.min(3, beside(width, box.current?.closest(".foe-side")?.offsetWidth ?? window.innerWidth) / 112)), dpr), W = Math.max(90, Math.ceil(width / s)), H = 72, since = useRef(-9), was = useRef(hit), [live, setLive] = useState(false);
  useEffect(() => { if (hit === was.current) return; was.current = hit; since.current = performance.now() / 1000; setLive(true); const t = setTimeout(() => setLive(false), 2600); return () => clearTimeout(t); }, [hit]); useEffect(() => { since.current = -9; }, [boss]);
  const back = useMemo(() => { const p = skyPix(W, H + 24, 0), q = new Pix(W, H); q.stamp(p, 0, 0); q.stamp(ridgePix(W, H + 14, 0), 0, -2); q.stamp(snowPix(W, SNOW), 0, H - 15); return canvasOf(q); }, [W]);
  useLoop(cv, (g, t) => {
    const a = t - since.current, hurt = a < 0.75, mood = down ? "down" : hurt ? "hurt" : "idle", pix = bossPix(boss, mood), shake = !still && hurt ? Math.round(Math.sin(t * 60) * 2.4 * (1 - a / 0.75)) : 0, sink = down ? Math.min(6, Math.round(a * 9)) : 0;
    g.imageSmoothingEnabled = false; g.drawImage(back, 0, 0); const x = Math.round((W - 72) / 2) + shake, y = H - 64 + sink; g.globalAlpha = 0.35; g.fillStyle = C.ink; g.fillRect(x + 8, H - 6, 56, 3); g.globalAlpha = 1; if (hurt && a < 0.12 && !still) g.drawImage(canvasOf(new Pix(72, 60).stamp(pix, 0, 0, { tint: "#ffffff" })), x, y); else g.drawImage(canvasOf(pix), x, y);
    if (hurt && !still) for (let i = 0; i < 14; i++) { const v = rnd(i, hit, 9) * 6.28, r = a * (30 + rnd(i, hit, 10) * 60); g.fillStyle = i % 3 ? C.lamp : C.s0; g.fillRect(Math.round(x + 36 + Math.cos(v) * r), Math.round(y + 28 + Math.sin(v) * r * 0.7), 2, 2); } if (!still && live) flakes(g, W, H, t, 26 + Math.round(storm * 90), 40 + storm * 70, 14); else flakes(g, W, H, 4, 22 + Math.round(storm * 90));
  }, { still: still || !live, fps: 20 });
  return <div className="arena" ref={box}><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} aria-hidden="true" /></div>;
}

/** Night sky with an aurora, behind the win and intro screens. clear: width in CSS px of the column in the middle that holds text, kept free of stars and snow. from: where that column starts, as a share of the height. */
export function Sky({ still = false, strength = 1, warm = 0, clear = 0, from = 0 }) {
  const box = useRef(null), cv = useRef(null), dpr = useDpr(), width = useWidth(box), s = snap(3, dpr), W = Math.max(1, Math.ceil(width / s)), H = Math.max(1, Math.ceil((typeof window === "undefined" ? 700 : window.innerHeight) / s)), free = Math.ceil(clear / 2 / s), low = Math.round(from * H); const L = useMemo(() => width ? { sky: canvasOf(skyPix(W, H, warm, free, low)), ridge: canvasOf(ridgePix(W, H, warm)), snow: canvasOf(snowPix(W, SNOW + 3, warm)) } : null, [W, H, warm, width, free, low]);
  useLoop(cv, (g, t) => { if (!L) return; g.drawImage(L.sky, 0, 0); aurora(g, W, Math.round(H * 0.62), still ? 3 : t, strength); g.drawImage(L.ridge, 0, 0); g.drawImage(L.snow, 0, H - SNOW - 3); if (!still) flakes(g, W, H, t, Math.round(W / 8), 6, 9, free, low); }, { still, fps: 12 });
  return <div className="sky" ref={box} aria-hidden="true"><canvas ref={cv} width={W} height={H} style={{ width: W * s, height: H * s }} /></div>;
}
