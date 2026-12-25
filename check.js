/**
 * Updates the study page in small steps, without reading the page. The save file is never changed.
 *
 *   npm run check                      the facts since the last check, or "Nothing new."
 *   npm run check -- "ASSESSMENT"      the edits for the page, as one line of JSON
 *   npm run check -- --done            the page has those edits: remember them
 *
 * What the page says is kept in page.json, which stays on this computer.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check } from "./src/game/sync.js";

const at = name => fileURLToPath(new URL(name, import.meta.url)), SAVE = process.env.PROGRESS_FILE || at("progress.json"), PAGE = process.env.PAGE_FILE || at("page.json");
const stop = text => { console.error(text); process.exit(1); };
const read = file => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { return stop(`${file} cannot be read: ${e.message}`); } };
const keep = state => writeFileSync(PAGE, JSON.stringify(state, null, 1));

if (!existsSync(PAGE)) stop("No page is linked to this game yet (page.json is missing).");
const { pending, ...state } = read(PAGE), text = process.argv.slice(2).join(" ").trim();

if (text === "--done") {
  if (!pending) stop("There are no edits to remember. Ask for them first.");
  keep(pending); console.log("Remembered.");
} else {
  if (text.startsWith("--")) stop(`Unknown option ${text}.`);
  const save = existsSync(SAVE) ? read(SAVE) : null, r = check(state, save, { assessment: text || null });
  if (!r.edits.length) console.log("Nothing new.");
  else if (!text) console.log([...(r.restarted ? ["The save holds less than the page: a fresh start. Only the assessment changes, and it should say so."] : []), `Assessment now: ${state.assessment}`, r.next.lines.totals, r.next.lines.next, ...r.facts].join("\n"));
  else { keep({ ...state, pending: r.next }); console.log(JSON.stringify({ page_id: state.page, command: "update_content", content_updates: r.edits })); }
}
