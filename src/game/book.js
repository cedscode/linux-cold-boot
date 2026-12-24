/**
 * The command book: one card for every command (see lessons/card.js), and which of them are unlocked.
 * A card is locked until a step that needs it is done. That is never saved: it follows from the progress.
 */
import { ALL, PODS, eggById } from "./missions/index.js";
import { pattern } from "./lessons/card.js";
import airlock from "./lessons/01-airlock.js";
import radio from "./lessons/02-radio-room.js";
import bunk from "./lessons/03-bunkhouse.js";
import lockers from "./lessons/04-lockers.js";
import engine from "./lessons/05-engine-room.js";
import depot from "./lessons/06-supply-depot.js";
import cargo from "./lessons/07-cargo-bay.js";
import mast from "./lessons/08-antenna-mast.js";
import guard from "./lessons/09-guard-post.js";
import desk from "./lessons/10-night-desk.js";
import night from "./lessons/11-long-night.js";

const LESSONS = { ...airlock, ...radio, ...bunk, ...lockers, ...engine, ...depot, ...cargo, ...mast, ...guard, ...desk, ...night };
/** All cards in walking order. mission: the one that teaches it first. */
export const CARDS = ALL.flatMap(m => LESSONS[m.id].cards.map(c => ({ ...c, mission: m.id, pod: m.pod })));
export const cardById = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const cardsOf = mission => CARDS.filter(c => c.mission === mission);
const STEPS = Object.fromEntries(ALL.map(m => [m.id, LESSONS[m.id].steps.map(s => s.split(" "))]));
/** The cards for one step. The first one is what the step is about, the others help along. */
export const stepCards = (mission, i) => (STEPS[mission][i] ?? []).map(id => cardById[id]);
/** Everything a mission has to give: its own cards, and the ones its steps use. */
const gives = Object.fromEntries(ALL.map(m => [m.id, [...new Set([...STEPS[m.id].flat(), ...cardsOf(m.id).map(c => c.id)])]]));

const known = new WeakMap();
/** The ids of all unlocked cards. A beaten boss opens its whole pod. */
export function unlocked(p) {
  if (!known.has(p)) {
    const S = new Set(), add = ids => ids.forEach(id => S.add(id));
    for (const pod of PODS) for (const m of [...pod.missions, pod.boss]) { if (p.done[m.id] || p.done[pod.boss.id]) add(gives[m.id]); else p.at[m.id]?.done.forEach((d, i) => d && add(STEPS[m.id][i])); }
    known.set(p, S);
  } return known.get(p);
}
/** Cards that are open now and were not before. */
export function gained(before, now) { const a = unlocked(before), b = unlocked(now); return b.size === a.size ? [] : CARDS.filter(c => b.has(c.id) && !a.has(c.id)); }
/** Cards that are only open because of this mission. */
export function earned(p, mission) { const { [mission]: d, ...done } = p.done, { [mission]: a, ...at } = p.at; return gained({ ...p, done, at }, p); }
/** Cards that this mission will unlock. */
export const prize = (p, mission) => { const had = unlocked(p); return gives[mission].filter(id => !had.has(id)).map(id => cardById[id]); };

/* ---------- search ---------- */
const plain = t => String(t ?? "").toLowerCase().replace(/[`"'?!,]/g, "").trim();
/** Words that say nothing about what somebody is looking for. */
const EMPTY = new Set("a an the to of in on at is am are was do does did i me my it its how what which where when with for and or can could want need you your that this there command commands linux please forgot".split(" "));
const stem = w => w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w;
const INDEX = CARDS.map(card => ({ card, name: plain(card.name), what: ` ${plain(card.what)}`, find: ` ${plain(card.find)}`, rest: ` ${plain([pattern(card), card.care, ...card.parts.map(p => p[1]), ...card.examples.map(e => e.cmd), eggById[card.id]?.ask].join(" "))}` }));
/** How well one word fits a card, from 0 to 60. The start of a word counts more than its middle. */
function fits(x, w) {
  const s = stem(w), starts = (text, a, b) => text.includes(` ${w}`) ? a : text.includes(` ${s}`) ? b : 0; if (x.name === w) return 60; if (x.name.split(/[\s/]+/).includes(w)) return 45; if (x.name.startsWith(w)) return 30;
  return starts(x.what, 25, 21) || starts(x.find, 20, 17) || (x.name.includes(w) ? 14 : w.length > 3 && (x.what + x.find).includes(w) ? 8 : starts(x.rest, 5, 3));
}
/** Finds cards by name or by what they are for: "ls -a", "copy a folder", "disk is full". The best ones come first. */
export function search(text) {
  const q = plain(text), words = q.split(/\s+/).filter(w => w && !EMPTY.has(w) && (!/^\d+$/.test(w) || INDEX.some(x => x.name.includes(w)))); if (!words.length) return q ? INDEX.filter(x => x.name.split(" ").includes(q)).map(x => x.card) : [];
  const hits = INDEX.map(x => { const L = words.map(w => fits(x, w)); return { card: x.card, n: L.filter(Boolean).length, score: L.reduce((a, b) => a + b, 0) + (x.name === q ? 200 : x.name.startsWith(q) ? 80 : q.includes(" ") && (x.what + x.find).includes(q) ? 60 : 0) }; }), most = Math.max(...hits.map(h => h.n));
  return most ? hits.filter(h => h.n === most).sort((a, b) => b.score - a.score).map(h => h.card) : [];
}
