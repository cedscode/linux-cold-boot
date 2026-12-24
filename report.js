/**
 * Prints what the saved game says about your progress. It only reads: progress.json is never changed.
 *
 *   npm run report                 everything so far
 *   npm run report 2026-12-25      the same, but the details start on that day
 *
 * The daily check copies these lines to the Notion page "Linux Administration Skill".
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { report } from "./src/game/report.js";

const file = process.env.PROGRESS_FILE || fileURLToPath(new URL("progress.json", import.meta.url)), since = process.argv[2] ?? null;
const stop = text => { console.error(text); process.exit(1); };

if (since && (!/^\d{4}-\d\d-\d\d$/.test(since) || Number.isNaN(new Date(`${since}T00:00`).getTime()))) stop(`"${since}" is not a date like 2026-12-25.`);

let save = null;
if (existsSync(file)) {
  try { save = JSON.parse(readFileSync(file, "utf8")); } catch (e) { stop(`The save file is there but cannot be read: ${e.message}`); }
  if (!save || typeof save !== "object" || Array.isArray(save)) stop("The save file is there, but there is no saved game in it.");
}
console.log(report(save, { since }));
