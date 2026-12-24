/** All pods in walking order. */
import airlock from "./01-airlock.js";
import radio from "./02-radio-room.js";
import bunk from "./03-bunkhouse.js";
import lockers from "./04-lockers.js";
import engine from "./05-engine-room.js";
import depot from "./06-supply-depot.js";
import cargo from "./07-cargo-bay.js";
import mast from "./08-antenna-mast.js";
import guard from "./09-guard-post.js";
import desk from "./10-night-desk.js";
import night from "./11-long-night.js";

export const PODS = [airlock, radio, bunk, lockers, engine, depot, cargo, mast, guard, desk, night];
export const ALL = PODS.flatMap(p => [...p.missions.map((m, i) => ({ ...m, pod: p.id, k: i + 1 })), ...(p.boss ? [{ ...p.boss, pod: p.id, k: p.missions.length + 1 }] : [])]);
export const byId = Object.fromEntries(ALL.map(m => [m.id, m]));
export const EGGS = ALL.flatMap(m => (m.eggs ?? []).map(e => ({ ...e, mission: m.id, pod: m.pod })));
export const eggById = Object.fromEntries(EGGS.map(e => [e.id, e]));
