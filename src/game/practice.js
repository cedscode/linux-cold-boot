/**
 * Daily and weekly practice that aims at the weak spots: commands that needed hints, were looked up,
 * or were never typed from memory. The game picks them by itself from the save file. Claude can steer it, see drills.js.
 */
import { alone } from "./again.js";
import { stepCards } from "./book.js";
import { byId, eggById } from "./missions/index.js";
import { back, dayOf, lastHints } from "./progress.js";
import { noCoach, tidy } from "./drills.js";

const DAY = 864e5;
/** Commands a day, commands a week, the days a command of the week has to go well, and the days until a command that Claude picked is done. */
export const TODAY = 5, WEEKLY = 3, TWICE = 2, SURE = 3;
/** The Monday of a week. */
export const weekOf = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dayOf(d.getTime()); };
/** A question by its id: one of the game, or one that Claude added. */
export const drillById = (id, coach = noCoach) => Object.hasOwn(eggById, id) ? eggById[id] : coach.tasks.find(t => t.id === id) ?? null;
/** The command whose card and picture belong to a question. */
export const cardOf = drill => drill.card ?? drill.id;

const of = p => p.practice ?? tidy(null), log = (p, id) => Object.entries(of(p).log[id] ?? {}).sort((a, b) => a[0] < b[0] ? 1 : -1);
/** On how many days in a row it went well at the first try, up to the latest answer. */
export const run = (p, id) => { const L = log(p, id), i = L.findIndex(([, x]) => x.r !== "good"); return i < 0 ? L.length : i; };
const lastTry = bird => { if (!bird?.seen) return null; const d = (bird.due - bird.seen) / DAY; return d < 1.5 ? "miss" : d < 3.5 ? "helped" : "good"; };

/** The most help that a command needed the last time its missions were played: { id: { h, title } }. */
function helped(p) {
  const M = {}; for (const id of Object.keys(p.done)) { const at = p.reps[id]?.at ?? p.done[id].at, m = byId[id]; lastHints(p, id).forEach((h, i) => { const c = h > 0 && stepCards(id, i)[0]; if (c && !(M[c.id]?.h >= h)) M[c.id] = { h, at, title: m.title }; }); } return M;
}
const HELP = [0, 1, 2, 3, 4, 4], WORDS = ["", "a question", "a hint", "a big hint", "the answer", "the command book"];
/** Every command that can be asked, the weakest first: { id, score, why }. */
export function weak(p, coach = noCoach, now = Date.now()) {
  const H = helped(p), ids = [...Object.keys(p.birds), ...coach.tasks.map(t => t.id)];
  return ids.map(id => {
    const b = p.birds[id], h = H[id], good = run(p, id), last = log(p, id)[0]?.[1].r, was = b?.seen && !good ? lastTry(b) : null, picked = coach.focus.includes(id) && good < SURE;
    // A right answer in the Huddle or the pool after the mission also takes the hint back.
    const hint = h && !(b?.seen > h.at && lastTry(b) === "good") ? Math.max(0, HELP[h.h] - 2 * good) : 0, slip = { miss: 4, helped: 2.5 }[last && last !== "good" ? last : was] ?? 0;
    const score = hint + slip + Math.min(b?.miss ?? 0, 4) / 2 + (b?.known ? 0 : 0.5) + (b && b.due <= now ? 1 : 0) - 1.5 * Math.min(good, SURE) + (picked ? 20 : 0) + (!b && good < TWICE ? 3 : 0);
    const why = picked || !b ? "picked by Claude" : slip >= 4 ? "looked up last time" : slip ? "needed the first word" : hint ? `needed ${WORDS[h.h]} in ${h.title}` : b.due <= now ? "due again" : !b.known ? "not proven from memory yet" : "to keep it fresh";
    return { id, score, why, due: b?.due ?? 0 };
  }).sort((a, b) => b.score - a.score || a.due - b.due);
}
/** The finished mission that needed the most help, as something to play again from memory. */
export function weakMission(p, coach = noCoach, now = Date.now()) {
  const done = Object.keys(p.done), mine = coach.focus.find(id => p.done[id] && !(p.reps[id]?.at > coach.made)); if (mine) return { id: mine, why: "picked by Claude" };
  const L = done.map(id => { const H = lastHints(p, id), n = byId[id].steps.length; return { id, n: H.length - alone(H), of: n }; }).filter(x => x.n).sort((a, b) => b.n / b.of - a.n / a.of);
  if (L.length) return { id: L[0].id, why: `${L[0].n} of ${L[0].of} steps needed help` }; const due = back(p, now)[0]; return due ? { id: due, why: "due again" } : null;
}

/* ---------- where things stand ---------- */
export const doneToday = (p, id, now = Date.now()) => !!of(p).log[id]?.[dayOf(now)]?.ok;
/** Days of this week on which it went well at the first try. */
export const goodDays = (p, id, now = Date.now()) => log(p, id).filter(([d, x]) => d >= weekOf(now) && x.r === "good").length;
export const doneWeekly = (p, id, now = Date.now()) => goodDays(p, id, now) >= TWICE;
export const missionPlayed = p => { const m = of(p).mission; return !!m && (p.reps[m.id]?.at ?? 0) > m.since; };
/** What is still open: for the button. A command of the week that already went well today waits until tomorrow. */
export const openToday = (p, now = Date.now()) => of(p).today.map(x => x.id).filter(id => !doneToday(p, id, now));
export const openWeekly = (p, now = Date.now()) => of(p).weekly.map(x => x.id).filter(id => !doneWeekly(p, id, now) && !doneToday(p, id, now));

/** Write down an answer. The first try of a day says what is known. The last one says whether it is done. */
export function noteDrill(p, id, r, now = Date.now()) { const q = of(p), d = dayOf(now), was = q.log[id]?.[d]; return { ...p, practice: { ...q, log: { ...q.log, [id]: { ...q.log[id], [d]: { r: was?.r ?? r, ok: !!was?.ok || r === "good" } } } } }; }

/** The plan for today and for this week. It changes on a new day, after a mission, and when Claude changed something. What is done stays. */
export function planned(p, coach = noCoach, now = Date.now()) {
  const q = of(p), day = dayOf(now), week = weekOf(now), rounds = Object.values(p.reps).reduce((n, r) => n + r.times, 0), key = [day, coach.made, Object.keys(p.done).length, rounds].join("|"); if (q.key === key) return p;
  const W = weak(p, coach, now), real = x => !!drillById(x.id, coach), fill = (keep, n, skip) => [...keep, ...W.filter(x => !keep.some(k => k.id === x.id) && !skip(x.id)).slice(0, Math.max(0, n - keep.length)).map(({ id, why }) => ({ id, why }))];
  const today = fill(q.day === day ? q.today.filter(x => real(x) && doneToday(p, x.id, now)) : [], TODAY, id => doneToday(p, id, now)), same = q.week === week;
  const fixed = same ? q.weekly.filter(real) : [], picks = coach.focus.filter(id => !byId[id]), stay = q.key.split("|")[1] === String(coach.made) ? fixed : fixed.filter(x => goodDays(p, x.id, now) || picks.includes(x.id));
  const weekly = fill(stay, WEEKLY, () => false), m = same && q.mission && p.done[q.mission.id] ? q.mission : null, want = weakMission(p, coach, now), mine = want?.why === "picked by Claude" && want.id !== m?.id;
  const mission = m && !mine ? m : want ? { ...want, since: now } : null; return { ...p, practice: { ...q, key, day, today, week, weekly, mission } };
}
