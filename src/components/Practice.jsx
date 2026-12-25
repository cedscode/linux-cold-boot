/** What to practise today and this week. The weak spots choose it, and Claude can. */
import { byId } from "../game/missions/index.js";
import { roundMins } from "../game/progress.js";
import { TWICE, doneToday, doneWeekly, drillById, goodDays, missionPlayed, openToday, openWeekly } from "../game/practice.js";
import { play } from "../game/sound.js";
import { Button, Rich } from "./Bits.jsx";

const mins = n => `about ${Math.max(1, Math.ceil(n / 3))} min`;
const Item = ({ on, name, why, state }) => <li className={on ? "on" : ""}><i aria-hidden="true">{on ? "✓" : ""}</i>{name}<span>{on ? "done" : why}</span>{state && <em>{state}</em>}</li>;

export function Practice({ p, coach, go }) {
  const q = p.practice, open = openToday(p), week = openWeekly(p), m = q.mission && byId[q.mission.id], played = missionPlayed(p), to = where => () => { play("click"); go(where); };
  if (!q.today.length) return <section className="plan" aria-label="Your practice"><h2>Your practice</h2><p>Finish a mission first. After that, the commands you needed help with come here to be typed again.</p></section>;
  const line = (x, on, state) => { const d = drillById(x.id, coach); return d && <Item key={x.id} on={on} name={<code>{d.name}</code>} why={x.why} state={state} />; };
  return <section className="plan" aria-label="Your practice"><h2>Your practice</h2>{coach?.note && <p className="note"><b>From Claude:</b> <Rich text={coach.note} /></p>}
    <div className="lane"><header><h3>Today</h3>{open.length ? <Button kind="plain" onClick={to("huddle/today")}>Type {open.length === 1 ? "it" : `all ${open.length}`}, {mins(open.length)}</Button> : <b>Done for today</b>}</header><ul>{q.today.map(x => line(x, doneToday(p, x.id)))}</ul></div>
    <div className="lane"><header><h3>This week</h3>{week.length > 0 && <Button kind="plain" onClick={to("huddle/week")}>Type {week.length === 1 ? "it" : `all ${week.length}`}, {mins(week.length)}</Button>}</header>
      <ul>{q.weekly.map(x => line(x, doneWeekly(p, x.id), doneWeekly(p, x.id) ? null : `${goodDays(p, x.id)} of ${TWICE} days`))}{m && <Item on={played} name={<button type="button" onClick={to(`m/${m.id}`)}>Play {m.title} again</button>} why={q.mission.why} state={played ? null : `${roundMins(p, m)} min`} />}</ul></div>
  </section>;
}
