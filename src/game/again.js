/**
 * Finished missions and bosses come back, so that the fingers learn them too.
 * The first round is taught. Every round after that is from memory, with longer and longer breaks.
 */
import { byId } from "./missions/index.js";

const DAY = 864e5;
/** Days until the next round, by how often it went well. */
export const BREAKS = { mission: [3, 8, 21, 60, 120], boss: [7, 21, 60, 120] };
/** So much has to come from memory, and after a round with more help than that it comes back in SOON days. */
export const SOLID = 0.75, SOON = 2;
/** A help level next to the four of Dash (see progress.js): the step was looked up in the command book. */
export const LOOKED = 5;
const breaks = id => byId[id].boss ? BREAKS.boss : BREAKS.mission;

/** Steps that came from memory. One question from Dash is fine, the name of the command is not. */
export const alone = hints => hints.filter(h => h < 2).length;
export const solid = hints => alone(hints) >= SOLID * hints.length;
/** After the first time. */
export const plan = (id, at) => ({ n: 0, due: at + breaks(id)[0] * DAY, times: 0 });
/** After another round. Ahead of its time it is practice: a good one moves nothing, a hard one brings it back sooner. */
export function round(id, rep, { hints, secs }, now = Date.now()) {
  const good = solid(hints), ripe = rep.due <= now, G = breaks(id), n = !good ? 0 : ripe ? Math.min(rep.n + 1, G.length - 1) : rep.n;
  return { n, due: good ? ripe ? now + G[n] * DAY : rep.due : Math.min(ripe ? Infinity : rep.due, now + SOON * DAY), times: rep.times + 1, at: now, best: Math.min(rep.best ?? Infinity, secs), hints };
}
/** Missions that want another round, the longest waiting first. */
export const ripe = (reps, now = Date.now()) => Object.entries(reps).filter(([, r]) => r.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);
