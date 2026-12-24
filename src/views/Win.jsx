/** The loud part: commands unlock, eggs hatch, monsters fall, and the lesson comes last, in five lines. */
import { useEffect, useMemo, useRef, useState } from "react";
import { ALL, eggById } from "../game/missions/index.js";
import { after, ago, best, helpWord, note, podsLit, span, warmth } from "../game/progress.js";
import { BREAKS, alone, solid } from "../game/again.js";
import { earned, stepCards } from "../game/book.js";
import { play } from "../game/sound.js";
import { boss as bossPix } from "../art/bosses.js";
import { egg, penguin } from "../art/penguins.js";
import { Button, Deb, Rich } from "../components/Bits.jsx";
import { Sky, Station } from "../components/Scene.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";

/** An egg that cracks open after `wait` ms. */
export function Hatch({ id, name, wait, calm, scale = 3 }) {
  const [s, set] = useState(calm ? 3 : 0); useEffect(() => { if (calm) return; const T = [setTimeout(() => set(1), wait), setTimeout(() => set(2), wait + 230), setTimeout(() => { set(3); play("hatch"); }, wait + 430), setTimeout(() => set(4), wait + 560), setTimeout(() => set(3), wait + 760)]; return () => T.forEach(clearTimeout); }, [wait, calm]);
  return <li className={`hatch s${s}`}><Sprite pix={s < 3 ? egg(s) : penguin(id, { hop: s === 4 ? 1 : 0 })} scale={scale} /><code>{s < 3 ? "\u00a0" : name}</code></li>;
}
/** A sheet over the whole page. Esc calls onEsc. Keys are ignored for a moment, so the last Enter does not press a button. */
export function Sheet({ children, onEsc, label, calm, warm = 0, strength = 1, className = "" }) {
  const ref = useRef(null), [armed, arm] = useState(false), [tall, setTall] = useState(false); useEffect(() => { const d = ref.current, o = new ResizeObserver(() => { setTall(d.scrollHeight > d.clientHeight + 2); d.style.setProperty("--bar", `${d.offsetWidth - d.clientWidth}px`); }); o.observe(d); o.observe(d.querySelector(".inner")); return () => o.disconnect(); }, []);
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal(); d.focus(); d.scrollTop = 0; /* showModal goes to the first button, wherever that is */ const t = setTimeout(() => { arm(true); d.querySelector("[data-first]")?.focus({ preventScroll: true }); }, 650); return () => { clearTimeout(t); d.close(); }; }, []);
  return <dialog ref={ref} className={`sheet ${className} ${armed ? "armed" : ""} ${tall ? "tall" : ""}`} aria-label={label} tabIndex={-1} onCancel={e => { e.preventDefault(); onEsc?.(); }} onKeyDownCapture={e => { if (!armed && e.key !== "Tab") { e.preventDefault(); e.stopPropagation(); } }}><Sky still={calm} strength={strength} warm={warm} clear={920} /><div className="inner">{children}</div></dialog>;
}

function Lesson({ m, p }) { return <article className="lesson"><h3>Field note</h3><dl>{note(p, m).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Rich text={v} /></dd></div>)}</dl><Deb m={m} /></article>; }

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`, SMALL = 14;
/** What is new in the command book. The ones that will be asked for hatch as penguins. */
function Unlocked({ m, got, eggs, many, calm, go }) {
  const rest = got.filter(c => !eggs.some(e => e.id === c.id)), days = (m.boss ? BREAKS.boss : BREAKS.mission)[0];
  return <section className="nest" aria-label="Unlocked"><h3><Icon name="open" color="#ffd25e" scale={2} />{plural(got.length, "command")} unlocked</h3>
    {eggs.length > 0 && <ul className={many ? "many" : ""}>{eggs.map((e, i) => <Hatch key={e.id} id={e.id} name={e.name} calm={calm} wait={(m.boss ? 900 : 350) + i * (many ? 90 : 260)} scale={many ? 2 : 3} />)}</ul>}
    {rest.length > 0 && <p className="chips">{rest.slice(0, SMALL).map(c => <code key={c.id}>{c.name}</code>)}{rest.length > SMALL && <span>and {rest.length - SMALL} more</span>}</p>}
    <p>{eggs.length ? `${eggs.length === 1 ? "The penguin" : "The penguins"} will ask you about ${eggs.length === 1 ? "it" : "theirs"} in two days. ` : ""}The whole {m.boss ? "fight" : "mission"} comes back in {days === 7 ? "a week" : `${["", "one", "two", "three"][days]} days`}, without explanations. <button type="button" className="again" onClick={() => go(`book/${got[0].id}`)}>Look at them in the command book</button></p></section>;
}
/** After another round: when it comes back, and what did not come from memory. */
function Round({ m, rep, go }) {
  const weak = [...new Map(rep.hints.flatMap((h, i) => h < 2 ? [] : stepCards(m.id, i).slice(0, 1)).map(c => [c.id, c])).values()], when = ago(rep.due - Date.now());
  return <section className="nest" aria-label="From memory"><p>{solid(rep.hints) ? `Your fingers remember this one. It comes back ${when}.` : `It comes back ${when}, while it is still fresh. That is how it sticks.`}</p>{weak.length > 0 && <p className="chips">Worth another look: {weak.map(c => <button key={c.id} type="button" onClick={() => go(`book/${c.id}`)}><code>{c.name}</code></button>)}</p>}</section>;
}

export function Win({ m, pod, r, p, sit, go, calm, onStay, onAgain }) {
  const next = after(p, m.id), last = m.id === ALL[ALL.length - 1].id, hints = Math.max(0, ...r.hints), eggs = r.hatched.map(id => eggById[id]), many = eggs.length > 6, rep = r.again ? p.reps[m.id] : null, own = rep && alone(rep.hints), got = useMemo(() => r.again ? [] : earned(p, m.id), []), drill = pod.missions.some(x => x.eggs?.length), long = p.settings.nudge > 0 && sit >= p.settings.nudge;
  const pods = useMemo(() => podsLit(p), [p]), flock = useMemo(() => Object.entries(p.birds).slice(0, 26).map(([id, b]) => [id, b.known]), [p.birds]);
  const facts = (rep ? [`${own} of ${plural(m.steps.length, "step")} from memory`, `${span(r.secs)}${r.secs <= best(p, m.id) ? ", your best so far" : `, best ${span(best(p, m.id))}`}`] : [`${span(r.secs)}`, hints ? `Most help needed: ${helpWord(r.hints)}` : "No hints", m.boss && p.done[m.id]?.storm ? "Before the storm" : null]).filter(Boolean).join(". ") + ".";
  return <Sheet label={`${m.title}: done`} onEsc={onStay} calm={calm} strength={last ? 0.3 : 1} warm={last ? 1 : 0} className={last ? "dawn" : m.boss ? "boss" : ""}>
    {last && <div className="dawn-scene"><Station pods={pods} next={-1} birds={flock} warm={Math.max(1, warmth(p))} picked={-1} onPick={() => {}} still={calm} tall={0.36} /></div>}
    <header>{m.boss && !last && <Sprite pix={bossPix(m.boss, "down")} scale={3} className="fallen" title={`${m.title}, beaten`} />}<div><h2>{last ? "The sun is back." : m.boss ? `${m.title} is down${rep ? " again" : ""}.` : !rep ? `Done: ${m.title}` : own === m.steps.length ? `All from memory: ${m.title}` : `Done again: ${m.title}`}</h2><p>{facts}</p>{m.boss && !last && <p className="hook">Its last words: {m.taunts[m.taunts.length - 1]}</p>}{m.boss && !last && !rep && <p>{r.skipped && eggs.length ? `You skipped ${r.skipped} mission${r.skipped > 1 ? "s" : ""} and won anyway, so ${eggs.length > 1 ? `${eggs.length} eggs` : "one egg"} hatched early. The huddle will find out what you really know.` : `The beacon on the ${pod.name} is lit.`}</p>}</div></header>
    {rep ? <Round m={m} rep={rep} go={go} /> : got.length > 0 && <Unlocked m={m} got={got} eggs={eggs} many={many} calm={calm} go={go} />}
    <Lesson m={m} p={p} />
    <footer>{long && <p>{sit} minutes at the desk. This is a good place to stop, or not.</p>}<div className="choices">{next && <Button kind="main" data-first="" k="Enter" onClick={() => go(`m/${next.id}`)}>Next: {next.title}, {next.mins} min</Button>}<Button kind={next ? "plain" : "main"} {...(next ? {} : { "data-first": "", k: "Enter" })} onClick={() => go("")}>{next ? "Stop here" : "Back to the station"}</Button></div>
      <p className="quiet"><button type="button" onClick={onStay}>Stay in this terminal</button>{drill && <button type="button" onClick={() => go(`huddle/${m.id}`)}>Drill {m.eggs?.length ? "these commands" : "this pod"}, 1 min</button>}<button type="button" onClick={onAgain}>Play it again</button></p></footer>
  </Sheet>;
}
