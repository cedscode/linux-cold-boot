/**
 * What the player has done, as plain data that fits in progress.json.
 * Every function here takes the old progress and returns a new one.
 */
import { ALL, EGGS, PODS, byId } from "./missions/index.js";
import { due, hatch, schedule } from "./huddle.js";
import { LOOKED, plan, ripe, round } from "./again.js";
import { blank, join, tidy } from "./drills.js";

export const SETTINGS = { sound: true, volume: 0.5, keys: false, wind: false, motion: "auto", storm: true, teach: true, size: 15, nudge: 20 };
export const fresh = () => ({ v: 1, started: null, done: {}, at: {}, birds: {}, reps: {}, nights: [], days: [], tested: [], settings: { ...SETTINGS }, stop: null, skip: null, practice: blank() });

const isObj = x => x && typeof x === "object" && !Array.isArray(x);
/** Read any saved file safely. Unknown missions and broken values are dropped, never fatal. */
export function normalize(raw) {
  const p = fresh(); if (!isObj(raw)) return p; if (Number.isFinite(raw.started)) p.started = raw.started; if (Number.isFinite(raw.saved)) p.saved = raw.saved;
  for (const [id, d] of Object.entries(isObj(raw.done) ? raw.done : {})) if (byId[id] && isObj(d)) p.done[id] = { at: +d.at || 0, hints: Array.isArray(d.hints) ? d.hints.map(Number) : [], secs: +d.secs || 0, ...(d.storm ? { storm: true } : {}) };
  for (const [id, a] of Object.entries(isObj(raw.at) ? raw.at : {})) if (byId[id] && isObj(a) && Array.isArray(a.done) && a.done.length === byId[id].steps.length) p.at[id] = { done: a.done.map(Boolean), hints: Array.isArray(a.hints) ? a.hints.map(Number) : [], secs: +a.secs || 0, ...(Array.isArray(a.looks) ? { looks: a.looks.map(Boolean) } : {}) };
  for (const [id, d] of Object.entries(p.done)) { const r = isObj(raw.reps) ? raw.reps[id] : null; p.reps[id] = isObj(r) && Number.isFinite(r.due) ? { n: +r.n || 0, due: r.due, times: +r.times || 0, ...(r.at && Array.isArray(r.hints) ? { at: +r.at || 0, best: +r.best || 0, hints: r.hints.map(Number) } : {}) } : plan(id, d.at); }
  const eggs = new Set(EGGS.map(e => e.id)); for (const [id, b] of Object.entries(isObj(raw.birds) ? raw.birds : {})) if (eggs.has(id) && isObj(b) && Number.isFinite(b.due)) p.birds[id] = { at: +b.at || 0, n: +b.n || 0, due: b.due, miss: +b.miss || 0, known: !!b.known, ...(b.seen ? { seen: +b.seen } : {}) };
  if (Array.isArray(raw.nights)) p.nights = raw.nights.filter(n => isObj(n) && typeof n.id === "string").slice(-200); if (Array.isArray(raw.days)) p.days = [...new Set(raw.days.filter(d => /^\d{4}-\d\d-\d\d$/.test(d)))].sort(); if (Array.isArray(raw.tested)) p.tested = raw.tested.filter(id => PODS.some(x => x.id === id));
  if (isObj(raw.settings)) for (const k of Object.keys(SETTINGS)) if (typeof raw.settings[k] === typeof SETTINGS[k]) p.settings[k] = raw.settings[k]; if (isObj(raw.stop) && byId[raw.stop.mission]) p.stop = { mission: raw.stop.mission, at: +raw.stop.at || 0 }; if (/^\d{4}-\d\d-\d\d$/.test(raw.skip)) p.skip = raw.skip; p.practice = tidy(raw.practice); return p;
}
/** Two saved copies (file and browser): keep everything either of them has. */
export function merge(a, b) {
  const x = normalize(a), y = normalize(b), [old, now] = (x.saved ?? 0) <= (y.saved ?? 0) ? [x, y] : [y, x], out = { ...now, practice: join(old.practice, now.practice), done: { ...old.done, ...now.done }, birds: { ...old.birds }, reps: { ...old.reps }, days: [...new Set([...old.days, ...now.days])].sort(), tested: [...new Set([...old.tested, ...now.tested])], started: Math.min(old.started ?? Infinity, now.started ?? Infinity) };
  for (const [id, z] of Object.entries(now.birds)) { const o = old.birds[id]; out.birds[id] = !o || (z.seen ?? z.at) >= (o.seen ?? o.at) ? z : o; } for (const [id, z] of Object.entries(now.reps)) { const o = old.reps[id]; out.reps[id] = !o || (z.at ?? 0) >= (o.at ?? 0) ? z : o; } if (!Number.isFinite(out.started)) out.started = null; const seen = new Set(), N = []; for (const n of [...old.nights, ...now.nights]) if (!seen.has(n.at)) { seen.add(n.at); N.push(n); } out.nights = N.sort((p, q) => p.at - q.at); return out;
}
export const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Days on the ice only ever go up. */
export function visit(p, now = Date.now()) { const d = dayOf(now), started = p.started ?? now; return p.days.includes(d) && p.started ? p : { ...p, started, days: p.days.includes(d) ? p.days : [...p.days, d].sort() }; }

export const isDone = (p, id) => !!p.done[id];
export const podOf = id => PODS.find(x => x.id === id);
export const bossDown = (p, pod) => !!(pod.boss && p.done[pod.boss.id]);
/** Windows of a pod: one per mission, lit when done. */
export const windows = (p, pod) => pod.missions.map(m => isDone(p, m.id));

/** The pods as the station picture wants them. A beaten boss lights the whole pod. */
export const podsLit = p => PODS.map(x => { const won = bossDown(p, x); return { key: x.id, name: x.name, topic: x.topic, lit: won ? x.missions.map(() => true) : windows(p, x), won }; });

/** Save how far a mission got, so it can be picked up again. */
export const mark = (p, id, { done, hints, secs, looks }) => ({ ...p, at: { ...p.at, [id]: { done, hints, secs, ...(looks?.some(Boolean) ? { looks } : {}) } }, stop: { mission: id, at: Date.now() } });
export const forget = (p, id) => { const at = { ...p.at }; delete at[id]; return { ...p, at, stop: p.stop?.mission === id ? null : p.stop }; };
/**
 * A mission is finished: light the window and hatch its eggs. Beating a boss hatches the whole pod.
 * The first time stays on record. Every other time is one more round, see again.js.
 */
export function finish(p, id, { hints = [], looks = [], secs = 0, storm = false, now = Date.now() } = {}) {
  const m = byId[id], pod = podOf(m.pod), was = p.done[id], q = forget(p, id), all = m.steps.map((_, i) => hints[i] ?? 0);
  if (was) return { p: { ...q, done: storm && !was.storm ? { ...p.done, [id]: { ...was, storm: true } } : p.done, reps: { ...p.reps, [id]: round(id, p.reps[id] ?? plan(id, was.at), { hints: all.map((h, i) => looks[i] ? Math.max(h, LOOKED) : h), secs }, now) } }, hatched: [], again: true, skipped: 0 };
  const skipped = m.boss ? pod.missions.filter(x => !p.done[x.id]) : [], eggs = [...(m.eggs ?? []), ...skipped.flatMap(x => x.eggs ?? [])], birds = { ...p.birds }, hatched = []; for (const e of eggs) if (!birds[e.id]) { birds[e.id] = hatch(now); hatched.push(e.id); }
  return { p: { ...q, birds, done: { ...p.done, [id]: { at: now, hints, secs, ...(storm ? { storm: true } : {}) } }, reps: { ...p.reps, [id]: plan(id, now) }, tested: skipped.length && !p.tested.includes(pod.id) ? [...p.tested, pod.id] : p.tested }, hatched, again: false, skipped: skipped.length };
}
/** A recall answer. */
export const recall = (p, id, good, now = Date.now()) => ({ ...p, birds: { ...p.birds, [id]: schedule(p.birds[id], good, now) } });
export const waiting = (p, now = Date.now()) => due(p.birds, now);
export const known = p => Object.values(p.birds).filter(b => b.known).length;
/** When the next bird wakes up, in ms from now, or null without birds. */
export const nextWake = (p, now = Date.now()) => { const L = Object.values(p.birds).map(b => b.due); return L.length ? Math.max(0, Math.min(...L) - now) : null; };

const open = (p, m) => !p.done[m.id] && !(p.done[podOf(m.pod).boss?.id] && !m.boss);
/** What to do next: carry on with the open one, else the next in walking order after the last one finished. */
export function nextUp(p) {
  if (p.stop && p.at[p.stop.mission] && open(p, byId[p.stop.mission])) return byId[p.stop.mission]; const last = Object.entries(p.done).sort((a, b) => b[1].at - a[1].at)[0]?.[0], i = last ? ALL.findIndex(m => m.id === last) : -1;
  return ALL.slice(i + 1).find(m => open(p, m)) ?? ALL.find(m => open(p, m)) ?? null;
}
/** The mission after this one, for the button at the end. */
export function after(p, id) { const i = ALL.findIndex(m => m.id === id); return ALL.slice(i + 1).find(m => open(p, m)) ?? ALL.find(m => open(p, m) && m.id !== id) ?? null; }

/** Finished missions that want another round, the longest waiting first. */
export const back = (p, now = Date.now()) => ripe(p.reps, now);
/** A finished mission that was left in the middle of another round, or null. */
export const openRound = p => { const id = p.stop?.mission; return id && p.done[id] && p.at[id] ? byId[id] : null; };
/** The one round a day that gets the big button: not in the middle of a mission, not after another round today, and not when it was sent away. */
export function warmUp(p, now = Date.now()) { const n = nextUp(p), day = dayOf(now); return n && p.at[n.id]?.done.some(Boolean) || p.skip === day || Object.values(p.reps).some(r => r.at && dayOf(r.at) === day) ? null : byId[back(p, now)[0]] ?? null; }
/** The round for the big button: the one left open, or the one of the day. null means: something new. */
export const roundNow = (p, now = Date.now()) => openRound(p) ?? warmUp(p, now);
/** Not today: something new instead. An open round keeps its steps, it only leaves the big button. */
export const notToday = (p, now = Date.now()) => ({ ...p, skip: dayOf(now), stop: null });
/** The next round, due or not. The one that was longest ago, when nothing is due. */
export const nextRound = (p, now = Date.now()) => openRound(p) ?? byId[back(p, now)[0] ?? Object.keys(p.reps).sort((a, b) => (p.reps[a].at ?? p.done[a].at) - (p.reps[b].at ?? p.done[b].at))[0]] ?? null;
/** The best time so far, in seconds. */
export const best = (p, id) => Math.min(p.reps[id]?.best ?? Infinity, p.done[id].secs);
/** Minutes to plan for another round: no longer than the first one was planned. */
export const roundMins = (p, m) => Math.min(m.mins, Math.max(1, Math.round(best(p, m.id) / 60)));
/** How the latest time went: the help level for each step. */
export const lastHints = (p, id) => p.reps[id]?.hints ?? p.done[id]?.hints ?? [];

/** 0..1: missions count for 70%, commands still known after two days for 30%. A pod whose boss is beaten counts in full. */
export function warmth(p) { let n = 0; for (const pod of PODS) n += p.done[pod.boss?.id] ? pod.missions.length + 1 : pod.missions.filter(m => p.done[m.id]).length; return 0.7 * n / ALL.length + 0.3 * known(p) / EGGS.length; }
/** Inside temperature of the station, -30 to +21. */
export const degrees = p => Math.round(-30 + 51 * warmth(p));
export const deg = n => `${n < 0 ? "\u2212" : ""}${Math.abs(n)} \u00b0C`;

export const addNight = (p, n) => ({ ...p, nights: [...p.nights, n].slice(-200) });
/** Pods the player has opened, for picking night shift faults. */
export const podsSeen = p => PODS.filter(x => x.missions.some(m => p.done[m.id]) || p.done[x.boss?.id]).map(x => x.id);

/* ---------- words ---------- */
export const helpWord = hints => { const n = Math.max(0, ...(hints ?? [])); return ["none", "a question", "the tool", "the option", "the answer", "the command book"][n]; };
export const span = s => s < 50 ? `${Math.max(1, Math.round(s))} s` : s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
export const ago = ms => { const d = Math.round(ms / 864e5); return ms < 6e4 ? "now" : ms < 36e5 ? `in ${Math.round(ms / 6e4)} min` : ms < 72e6 ? `in ${Math.round(ms / 36e5)} h` : d <= 1 ? "tomorrow" : `in ${d} days`; };
export const since = (t, now = Date.now()) => { const d = Math.round((new Date(dayOf(now)) - new Date(dayOf(t))) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
/** The mission finished last, or null. */
export const lastDone = p => { const id = Object.entries(p.done).sort((a, b) => b[1].at - a[1].at)[0]?.[0]; return id ? byId[id] : null; };
/** What is different on Ubuntu and Debian: [lead, text], or null when nothing is. */
export const debian = m => !m.deb || /^Same( order)? on Ubuntu and Debian\.$/.test(m.deb) ? null : [/Ubuntu|Debian/.test(m.deb) ? "" : "On Ubuntu and Debian: ", m.deb];
/** The five-line lesson, as text. */
export const note = (p, m) => { const n = after(p, m.id); return [["Hook", m.hook], ["Type until automatic", [m.auto].flat().map(x => "`" + x + "`").join(", ")], ["Gotcha", m.gotcha], ["Help level needed", helpWord(lastHints(p, m.id))], ["Next", n ? n.title : "Nothing left. The sun is up."]]; };
export const notesMarkdown = p => { const L = ["# Cold Boot field notes", ""]; for (const pod of PODS) { const M = [...pod.missions, pod.boss].filter(m => m && p.done[m.id]); if (!M.length) continue; L.push(`## ${pod.name}: ${pod.topic}`, ""); for (const m of M) { L.push(`### ${m.title}`, ""); for (const [k, v] of note(p, byId[m.id]).slice(0, 4)) L.push(`- **${k}:** ${v}`); const d = debian(m); if (d) L.push(`- ${d[0] ? `**${d[0].trim()}** ` : ""}${d[1]}`); L.push(""); } } return L.join("\n"); };
