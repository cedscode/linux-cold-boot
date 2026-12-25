/**
 * Lets Claude see the weak spots in a few lines, and aim the daily and weekly practice at them.
 *
 *   npm run coach              the weak spots, and the plan as it is
 *   npm run coach -- set       reads a new plan as JSON from the input, tests every task on a copy of the machine, and saves it
 *
 * {"note": "for the player", "focus": ["ids of commands, or of one mission"],
 *  "tasks": [{"id": "x-…", "name": "…", "ask": "…", "fix": "the answer", "card": "id of the command it practises", "files": {"path": "text"}}]}
 *
 * The plan is kept in plan.json on this computer. The save file is never changed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { byId, eggById } from "./src/game/missions/index.js";
import { normalize } from "./src/game/progress.js";
import { readCoach } from "./src/game/drills.js";
import { TWICE, doneToday, goodDays, missionPlayed, planned, weak, weakMission } from "./src/game/practice.js";
import { attempt } from "./src/game/huddle.js";

const at = name => fileURLToPath(new URL(name, import.meta.url)), SAVE = process.env.PROGRESS_FILE || at("progress.json"), PLAN = process.env.PLAN_FILE || at("plan.json");
const stop = text => { console.error(text); process.exit(1); };
const parse = (text, what) => { try { return JSON.parse(text); } catch (e) { return stop(`${what} is not JSON: ${e.message}`); } };
const p = normalize(existsSync(SAVE) ? parse(readFileSync(SAVE, "utf8"), "The save file") : null), old = readCoach(existsSync(PLAN) ? parse(readFileSync(PLAN, "utf8"), "plan.json") : null), [what] = process.argv.slice(2);

if (!what) {
  if (!Object.keys(p.birds).length) console.log("No mission is finished yet, so there is nothing to aim at.");
  else {
    const q = planned(p, old).practice, m = weakMission(p, old), open = weak(p, old).filter(x => x.score > 1).slice(0, 10);
    console.log([`Finished: ${Object.keys(p.done).length} missions. Known: ${Object.values(p.birds).filter(b => b.known).length} of ${Object.keys(p.birds).length} commands asked so far.`,
      `Today: ${q.today.map(x => `${x.id}${doneToday(p, x.id) ? " (done)" : ""}`).join(", ") || "-"}`,
      `Week: ${q.weekly.map(x => `${x.id} ${goodDays(p, x.id)}/${TWICE}`).join(", ") || "-"}${q.mission ? `; mission ${q.mission.id}${missionPlayed(p) ? " (done)" : ""}` : ""}`,
      "Weakest:", ...open.map(x => `- ${x.id}: ${x.why}`), ...(m ? [`Weakest mission: ${m.id} (${byId[m.id].title}), ${m.why}`] : []),
      `Plan: note "${old.note}"; focus ${old.focus.join(", ") || "-"}; tasks ${old.tasks.map(t => t.id).join(", ") || "-"}`].join("\n"));
  }
} else if (what === "set") {
  const raw = parse(readFileSync(0, "utf8"), "The plan"), plan = readCoach({ ...raw, made: Date.now() }), bad = [];
  if ((raw.tasks ?? []).length !== plan.tasks.length) bad.push("A task was dropped. Each one needs id (x-…), name, ask, fix and card.");
  if (new Set(plan.tasks.map(t => t.id)).size !== plan.tasks.length) bad.push("Two tasks have the same id.");
  for (const id of plan.focus) if (!Object.hasOwn(p.birds, id) && !p.done[id] && !plan.tasks.some(t => t.id === id)) bad.push(`focus ${id}: ${eggById[id] || byId[id] ? "not reached in the game yet" : "no such command or mission"}.`);
  await Promise.all(plan.tasks.map(async t => {
    if (!Object.hasOwn(eggById, t.card)) return bad.push(`${t.id}: card ${t.card} does not exist.`); if (!Object.hasOwn(p.birds, t.card)) return bad.push(`${t.id}: ${t.card} was not taught yet.`);
    try { if (!await attempt(t, t.fix)) bad.push(`${t.id}: the answer in fix is not accepted.`); else if (await attempt(t, "true")) bad.push(`${t.id}: doing nothing is accepted too.`); } catch (e) { bad.push(`${t.id}: ${e.message}`); }
  }));
  if (bad.length) stop(["Nothing saved.", ...bad].join("\n"));
  writeFileSync(PLAN, JSON.stringify({ made: plan.made, note: plan.note, focus: plan.focus, tasks: plan.tasks.map(({ setup, lines, ...t }) => t) }, null, 1)); console.log(`Saved: ${plan.focus.length} in focus, ${plan.tasks.length} extra tasks.`); process.exit(0);
} else stop(`Unknown word "${what}".`);
