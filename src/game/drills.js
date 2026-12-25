/** The daily and weekly practice as it is kept in the save file, and the plan that Claude can leave next to it. Plain data only. */
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x), isDay = x => typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x);
const RESULTS = ["good", "helped", "miss"], KEEP = 60;
/** log: for every command and day, how the first try went (r), and whether it was typed without help in the end (ok). */
export const blank = () => ({ key: "", day: null, today: [], week: null, weekly: [], mission: null, log: {} });

const items = L => (Array.isArray(L) ? L : []).filter(x => isObj(x) && typeof x.id === "string").map(x => ({ id: x.id, why: String(x.why ?? "") })).slice(0, 12);
/** Read it safely. Whatever makes no sense is dropped. */
export function tidy(raw) {
  const q = blank(); if (!isObj(raw)) return q; if (typeof raw.key === "string") q.key = raw.key; if (isDay(raw.day)) { q.day = raw.day; q.today = items(raw.today); }
  if (isDay(raw.week)) { q.week = raw.week; q.weekly = items(raw.weekly); if (isObj(raw.mission) && typeof raw.mission.id === "string" && Number.isFinite(raw.mission.since)) q.mission = { id: raw.mission.id, why: String(raw.mission.why ?? ""), since: raw.mission.since }; }
  for (const [id, days] of Object.entries(isObj(raw.log) ? raw.log : {})) { const D = Object.entries(isObj(days) ? days : {}).filter(([d, x]) => isDay(d) && isObj(x) && RESULTS.includes(x.r)).sort().slice(-KEEP).map(([d, x]) => [d, { r: x.r, ok: !!x.ok }]); if (D.length) q.log[id] = Object.fromEntries(D); }
  return q;
}
/** Two saved copies: the newer one, with the answers of both. */
export function join(old, now) { const a = tidy(old), b = tidy(now), log = { ...a.log }; for (const [id, D] of Object.entries(b.log)) log[id] = { ...log[id], ...D }; return { ...b, log }; }

/**
 * Claude's plan (plan.json). note: one or two sentences for the player. focus: ids of commands or of one mission, asked first
 * until they went well on three days. tasks: extra questions, each { id, name, ask, fix, card, files? }.
 */
export const noCoach = { made: 0, note: "", focus: [], tasks: [] };
const text = (x, n) => typeof x === "string" ? x.trim().slice(0, n) : "";
export function readCoach(raw) {
  if (!isObj(raw)) return noCoach;
  const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).filter(isObj).map(t => ({ id: text(t.id, 40), name: text(t.name, 60), ask: text(t.ask, 400), fix: Array.isArray(t.fix) ? t.fix.filter(f => typeof f === "string" && f) : text(t.fix, 1000), card: text(t.card, 60), files: Object.fromEntries(Object.entries(isObj(t.files) ? t.files : {}).filter(([, v]) => typeof v === "string")) }));
  return { made: Number.isFinite(raw.made) ? raw.made : 0, note: text(raw.note, 300), focus: (Array.isArray(raw.focus) ? raw.focus : []).filter(f => typeof f === "string").slice(0, 12), tasks: tasks.filter(t => /^x-[a-z0-9-]+$/.test(t.id) && t.name && t.ask && t.fix.length && t.card).slice(0, 12).map(t => ({ ...t, ...(Array.isArray(t.fix) && t.fix.length > 1 ? { lines: t.fix.length } : {}), setup: k => { for (const [f, c] of Object.entries(t.files)) k.file(f, c); } })) };
}
