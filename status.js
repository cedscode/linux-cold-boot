/**
 * Prints in a few lines whether this course is far enough to move on. It only reads: progress.json is never changed.
 *
 *   npm run status             for people
 *   npm run status -- --json   for programs
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { status } from "./src/game/status.js";

const file = process.env.PROGRESS_FILE || fileURLToPath(new URL("progress.json", import.meta.url));
let save = null;
if (existsSync(file)) try { save = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error(`The save file is there but cannot be read: ${e.message}`); process.exit(1); }
const s = status(save);
if (process.argv.includes("--json")) console.log(JSON.stringify(s));
else console.log([`${s.course}: ${s.comfortable ? "comfortable" : "not yet comfortable"}, ${s.core.known} of ${s.core.of} core topics known.`, ...s.topics.map(t => `- ${t.topic}${t.core ? " (core)" : ""}: ${t.level}, ${t.done} of ${t.of} done, ${t.known} of ${t.knownOf} known${t.again.length ? `. Look at again: ${t.again.join(", ")}` : ""}`), `Next: ${s.next}`].join("\n"));
