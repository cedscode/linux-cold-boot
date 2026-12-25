/**
 * The saved game as text: the lines for the Notion page "Linux Administration Skill",
 * then the facts for its assessment. It works on plain data and changes nothing.
 */
import { ALL, EGGS, PODS, byId } from "./missions/index.js";
import { FAULTS, faultById } from "./faults.js";
import { alone } from "./again.js";
import { CARDS, stepCards, unlocked } from "./book.js";
import { ROUND } from "./huddle.js";
import { dayOf, nextUp, normalize, podOf, roundMins, roundNow, span, waiting } from "./progress.js";

const DAY = 864e5;
const HELP = ["no help", "a question", "the tool", "the option", "the answer", "the command book"];
const NIGHT_HELP = ["no help", "a question", "a clue", "the way"];

const date = t => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const join = L => L.length < 2 ? L.join("") : `${L.slice(0, -1).join(", ")} and ${L.at(-1)}`;
const code = command => `<code>${command.name}</code>`;
/** In a table row a pipe would start a new cell. */
const cell = text => text.replaceAll("|", "\\|");

/**
 * How the last recall answer went. The save file does not say it, but its next date does:
 * the game asks again after 1 day (looked up), 2 days (needed the first word) or 5 and more (right).
 */
export function lastAnswer(bird) {
  if (!bird?.seen) return null;
  const days = (bird.due - bird.seen) / DAY;
  return days < 1.5 ? "looked up" : days < 3.5 ? "first word" : "right";
}
/** Right two days or more after its first use, and right the last time as well. */
export const isKnown = bird => !!bird?.known && lastAnswer(bird) === "right";

/** Which steps needed help: [step number, goal, help level]. min: the level that counts as help. */
const needed = (m, hints = [], min = 1) => hints.map((h, i) => [i + 1, m.steps[i]?.goal, h]).filter(([, goal, h]) => goal && h >= min);
/** The first time, with every new command explained. */
const helped = (p, m) => needed(m, p.done[m.id]?.hints);
/** The latest round after that, from memory, or null. The game counts one question from Dash as "from memory". */
const latest = (p, m) => { const r = p.reps[m.id]; return r?.at ? { m, at: r.at, times: r.times, best: r.best, own: alone(r.hints), weak: needed(m, r.hints, 2) } : null; };

/** One entry per topic. A beaten boss counts for the missions before it, as it does in the game. */
export function topics(p) {
  const T = PODS.map(pod => {
    const quests = [...pod.missions, pod.boss], eggs = EGGS.filter(e => e.pod === pod.id), rounds = quests.map(m => latest(p, m)).filter(Boolean);
    const isDone = m => !!(p.done[m.id] || p.done[pod.boss.id]), slipped = eggs.filter(e => ["looked up", "first word"].includes(lastAnswer(p.birds[e.id])));
    // A step that needed help in its latest round, unless the Huddle got the right answer after that.
    const weak = rounds.flatMap(r => r.weak.map(([n]) => stepCards(r.m.id, n - 1)[0]).filter(c => !(p.birds[c.id]?.seen > r.at && lastAnswer(p.birds[c.id]) === "right")));
    return {
      pod, quests, eggs, isDone,
      done: quests.filter(isDone).length,
      own: rounds.reduce((n, r) => n + r.own, 0), steps: rounds.reduce((n, r) => n + r.m.steps.length, 0),
      known: eggs.filter(e => isKnown(p.birds[e.id])).length,
      again: [...new Map([...slipped, ...weak].map(c => [c.id, c])).values()]
    };
  });
  // The last topic is one boss without commands of its own. It is known when all the others are.
  const proven = t => t.done === t.quests.length && (t.eggs.length ? t.known >= 0.8 * t.eggs.length : T.filter(x => x.eggs.length).every(proven));
  return T.map(t => ({ ...t, level: !t.done ? "Not started" : t.done < t.quests.length ? "Learning" : proven(t) ? "Known" : "Played through" }));
}

const totals = (p, T) => {
  const sum = f => T.reduce((n, t) => n + f(t), 0), nights = new Set(p.nights.map(n => n.id).filter(id => faultById[id])).size;
  return `<b>${sum(t => t.done)} of ${ALL.length} done. ${T.filter(t => p.done[t.pod.boss.id]).length} of ${T.length} bosses beaten. ${nights} of ${FAULTS.length} night shifts fixed. ${unlocked(p).size} of ${CARDS.length} commands unlocked. ${sum(t => t.known)} of ${EGGS.length} known from memory.</b>`;
};

/** What to do next, in the order of the game, the shortest first: at most one round of the Huddle and one mission from memory, never the whole pile. Then the next mission. */
export function nextStep(p, now) {
  const due = waiting(p, now).length, again = roundNow(p, now), m = nextUp(p), begun = x => p.at[x.id]?.done.filter(Boolean).length ?? 0;
  const from = x => begun(x) ? ` from step ${begun(x) + 1} of ${x.steps.length}` : "", left = (x, mins) => `, about ${plural(Math.max(1, Math.ceil(mins * (1 - begun(x) / x.steps.length))), "minute")}`;
  const L = [
    due && `${due > ROUND ? "one round in the Huddle" : "the Huddle"}, about 1 minute: ${due === 1 ? "1 command wants" : `${Math.min(due, ROUND)} commands want`} to know if you remember`,
    again && `${again.title} once more${from(again)}, from memory${left(again, roundMins(p, again))}`,
    m && `${m.title}${from(m)}${left(m, m.mins)}`
  ].filter(Boolean);
  return `<b>Next:</b> ${L.length ? L.map((x, i) => ["", " After that: ", " Then: "][i] + x + ".").join("") : "a night shift, about 5 minutes. Every mission is done."}`;
}

const row = t => {
  const more = t.again.length - 4, again = t.again.slice(0, 4).map(code).join(", ") + (more > 0 ? ` and ${more} more` : "");
  return `| ${t.pod.topic} | ${t.level} | ${t.done} of ${t.quests.length} | ${t.steps ? `${t.own} of ${t.steps} steps` : "-"} | ${t.eggs.length ? `${t.known} of ${t.eggs.length}` : "-"} | ${cell(again) || "-"} |`;
};

const counts = (p, t) => { const all = CARDS.filter(c => c.pod === t.pod.id), open = all.filter(c => unlocked(p).has(c.id)).length; return `${t.pod.topic}: ${open} unlocked, ${all.length - open} locked`; };

const tick = (p, m) => {
  const d = p.done[m.id], n = helped(p, m).length, r = latest(p, m);
  return `- [x] ${m.title} (${!d ? "skipped, boss beaten" : `${date(d.at)}, ${n ? `hints on ${n} of ${m.steps.length} steps` : "no hints"}`}${r ? `; again ${date(r.at)}, ${r.own} of ${m.steps.length} steps from memory` : ""})`;
};

/** Everything with a date on or after `from`, oldest first. */
function news(p, from) {
  const done = Object.entries(p.done).map(([id, d]) => ({ m: byId[id], ...d })).filter(d => d.at >= from).sort((a, b) => a.at - b.at);
  const rounds = ALL.map(m => latest(p, m)).filter(r => r && r.at >= from).sort((a, b) => a.at - b.at), nights = p.nights.filter(n => n.at >= from && faultById[n.id]);
  const answers = EGGS.map(egg => ({ egg, at: p.birds[egg.id]?.seen ?? 0, how: lastAnswer(p.birds[egg.id]) })).filter(a => a.how && a.at >= from);
  return { done, rounds, nights, answers };
}

/** One line per day with something to show, newest first. */
function dayLines({ done, rounds, nights, answers }) {
  const days = [...new Set([...done, ...rounds, ...nights, ...answers].map(x => dayOf(x.at)))].sort().reverse();
  return days.map(day => {
    const on = L => L.filter(x => dayOf(x.at) === day), missions = on(done).filter(d => !d.m.boss), bosses = on(done).filter(d => d.m.boss), back = on(rounds), shifts = on(nights), asked = on(answers);
    const parts = [
      missions.length && `finished ${missions.length > 1 ? `${missions.length} missions (${missions.map(d => d.m.title).join(", ")})` : missions[0].m.title}`,
      bosses.length && `beat ${join(bosses.map(d => d.m.title))}`,
      back.length && `played ${back.length > 1 ? `${back.length} missions (${back.map(r => r.m.title).join(", ")})` : back[0].m.title} once more, ${back.reduce((n, r) => n + r.own, 0)} of ${back.reduce((n, r) => n + r.m.steps.length, 0)} steps from memory`,
      shifts.length && `fixed ${plural(shifts.length, "night shift")}`,
      asked.length && `remembered ${asked.filter(a => a.how === "right").length} of ${plural(asked.length, "command")}`
    ];
    return `- <date start="${day}" />: ${parts.filter(Boolean).join("; ")}.`;
  });
}

function facts(p, { done, rounds, nights, answers }, now) {
  const out = [], asked = how => answers.filter(a => a.how === how).map(a => a.egg), round = waiting(p, now).slice(0, ROUND).map(id => EGGS.find(e => e.id === id));
  if (done.length && p.settings.teach) out.push("- The first time, every new command is explained. What is known shows in later rounds and in the Huddle.");
  for (const d of done) {
    const H = helped(p, d.m);
    out.push(`- ${d.m.boss ? "Beat" : "Finished"} ${d.m.title} (${podOf(d.m.pod).topic}) in ${span(d.secs)}, ${H.length ? `hints on ${H.length} of ${d.m.steps.length} steps:` : "no hints."}`);
    for (const [n, goal, h] of H) out.push(`  - step ${n}, "${goal}": ${HELP[h] ?? HELP.at(-1)}`);
  }
  for (const r of rounds) {
    out.push(`- Played ${r.m.title} (${podOf(r.m.pod).topic}) once more, round ${r.times + 1}, best time ${span(r.best)}: ${r.own} of ${r.m.steps.length} steps from memory${r.weak.length ? ", these were not:" : "."}`);
    for (const [n, goal, h] of r.weak) out.push(`  - step ${n}, "${goal}": ${HELP[h]}`);
  }
  for (const n of nights) out.push(`- Fixed the night shift "${faultById[n.id].title}" in ${span(n.secs)}: ${NIGHT_HELP[n.hints] ?? "no help"}.`);
  const right = asked("right"); if (right.length) out.push(`- Right from memory, so these count as known: ${right.map(code).join(", ")}`);
  for (const [how, title] of [["first word", "Needed the first word"], ["looked up", "Looked up"]]) if (asked(how).length) { out.push(`- ${title}:`); for (const e of asked(how)) out.push(`  - ${code(e)}, asked as: ${e.ask}`); }
  if (!out.length) out.push("- Nothing new.");
  out.push(round.length ? `- The next round of the Huddle asks for: ${round.map(code).join(", ")}` : "- Nothing is waiting in the Huddle.");
  return out;
}

/** Every line of the page that can change, by name. An open mission stands there with its length. */
export function pageLines(save, now = Date.now()) {
  const p = normalize(save), T = topics(p), out = { totals: totals(p, T), next: nextStep(p, now) };
  for (const t of T) {
    out[`row:${t.pod.id}`] = row(t); out[`commands:${t.pod.id}`] = counts(p, t);
    if (t.pod.missions.length) out[`tasks:${t.pod.id}`] = `${t.pod.topic}: ${t.pod.missions.filter(t.isDone).length} of ${t.pod.missions.length}`;
    for (const m of t.quests) out[`tick:${m.id}`] = t.isDone(m) ? tick(p, m) : `- [ ] ${m.title} (${m.mins} min)`;
  }
  return out;
}

/** What was played after the moment `at`, and one line for each day from `day` on, newest first. */
export function sinceLast(save, at, day, now = Date.now()) {
  const p = normalize(save), fresh = news(p, at + 1), all = news(p, new Date(`${day}T00:00`).getTime());
  const has = Object.values(fresh).some(L => L.length), days = dayLines(all).map(line => ({ day: line.match(/start="([^"]+)"/)[1], line }));
  return { news: has, days: has ? days : [], facts: facts(p, fresh, now) };
}

/** `since` is a day like "2026-12-25": the last two sections start there. Without it they start at the beginning. */
export function report(save, { now = Date.now(), since = null } = {}) {
  const p = normalize(save), T = topics(p), fresh = news(p, since ? new Date(`${since}T00:00`).getTime() : 0), from = since ? `since ${date(new Date(`${since}T00:00`))}` : "so far";
  const section = (title, lines) => ["", `## ${title}`, ...(lines.length ? lines : ["(none)"])];
  return [
    "# Cold Boot, progress report", `Today: ${dayOf(now)}`, `Save file: ${!save ? "none yet, the game has not been played" : p.saved ? `last saved ${date(p.saved)}` : "found"}`,
    ...section("Totals", [totals(p, T)]),
    ...section("Next", [nextStep(p, now)]),
    ...section("Table rows", T.map(row)),
    ...section("Finished challenges", T.filter(t => t.isDone(t.pod.boss)).map(t => tick(p, t.pod.boss))),
    ...section("Finished tasks", T.flatMap(t => t.pod.missions.filter(t.isDone).map(m => tick(p, m)))),
    ...section("Task counts", T.filter(t => t.pod.missions.length).map(t => `${t.pod.topic}: ${t.pod.missions.filter(t.isDone).length} of ${t.pod.missions.length}`)),
    ...section("Command counts", T.map(t => counts(p, t))),
    ...section(`Check lines ${from}`, dayLines(fresh)),
    ...section(`Facts for the assessment ${from}`, facts(p, fresh, now))
  ].join("\n");
}
