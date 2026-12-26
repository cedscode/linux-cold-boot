/**
 * The short answer to "is this course far enough?", for a person or for Claude. It works on plain data and changes nothing.
 * CORE are the topics that comfort depends on. The others are a bonus and never hold anything up.
 */
import { nextStep, topics } from "./report.js";
import { normalize } from "./progress.js";

export const CORE = ["airlock", "radio", "lockers", "engine"];
const plain = html => html.replace(/<[^>]+>/g, "").replace(/^Next: /, "");

export function status(save, now = Date.now()) {
  const p = normalize(save), last = Math.max(0, ...Object.values(p.done).map(d => d.at), ...Object.values(p.reps).map(r => r.at ?? 0), ...Object.values(p.birds).map(b => b.seen ?? 0));
  const T = topics(p).filter(t => t.eggs.length).map(t => ({ id: t.pod.id, topic: t.pod.topic, core: CORE.includes(t.pod.id), level: t.level, done: t.done, of: t.quests.length, known: t.known, knownOf: t.eggs.length, again: t.again.map(c => c.name) }));
  const core = T.filter(t => t.core), known = core.filter(t => t.level === "Known").length;
  return { course: "Linux", last, core: { known, of: core.length }, comfortable: known === core.length, next: plain(nextStep(p, now)), topics: T };
}
