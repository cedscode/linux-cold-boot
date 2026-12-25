/**
 * What changed since the study page was last updated, as ready search-and-replace edits.
 * The last known text of every line is kept in a small file next to the save, so nobody has to read
 * the long page again to change a few lines of it. It works on plain data and changes nothing.
 */
import { pageLines, sinceLast } from "./report.js";
import { dayOf } from "./progress.js";

export const FIRST = "- <date start=\"DAY\" />: page created, nothing played yet.";
const said = text => `<b>Assessment:</b> ${text}`, checked = day => `Last checked <date start="${day}" />`;

/** The state of a page that was made from a game nobody has played yet. */
export const seed = (page, day, assessment) => ({ page, at: new Date(`${day}T00:00`).getTime(), day, assessment, top: FIRST.replace("DAY", day), topDay: null, lines: pageLines(null, new Date(`${day}T00:00`).getTime()) });

const ticked = line => line?.startsWith("- [x]");

/** { edits, facts, restarted, next }: next is the state to keep once the page has the edits. No news: edits is empty. */
export function check(state, save, { now = Date.now(), assessment = null } = {}) {
  const lines = pageLines(save, now), fresh = sinceLast(save, state.at, state.day, now), keys = Object.keys(lines).filter(k => lines[k] !== state.lines[k]);
  const restarted = Object.keys(state.lines).some(k => ticked(state.lines[k]) && !ticked(lines[k]));
  // The next step also moves with the clock. That alone is no reason to touch the page.
  if (!fresh.news && (restarted ? state.restarted : !keys.some(k => k !== "next"))) return { edits: [], facts: [], restarted, next: state };

  const edits = [], put = (old_str, new_str) => { if (old_str !== new_str) edits.push({ old_str, new_str }); };
  const next = { ...state, at: now, day: dayOf(now), restarted };
  // A box is never unticked: after a fresh start only the assessment changes.
  if (!restarted) {
    for (const k of keys) put(state.lines[k], lines[k]);
    const days = fresh.days.filter(d => !state.topDay || d.day >= state.topDay);
    if (days.length) { put(state.top, [...days.map(d => d.line), ...(days.at(-1).day === state.topDay ? [] : [state.top])].join("\n")); next.top = days[0].line; next.topDay = days[0].day; }
    next.lines = lines;
  }
  if (assessment) { put(said(state.assessment), said(assessment)); next.assessment = assessment; }
  put(checked(state.day), checked(next.day));
  return { edits, facts: fresh.facts, restarted, next };
}
