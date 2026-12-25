/** The station. One big button says what to do next; everything else is there when you want it. */
import { useEffect, useMemo, useState } from "react";
import { PODS } from "../game/missions/index.js";
import { boss as bossPix } from "../art/bosses.js";
import { C, Pix } from "../art/pix.js";
import { penguin } from "../art/penguins.js";
import { Station } from "../components/Scene.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";
import { Button, Key, Rich } from "../components/Bits.jsx";
import { ago, best, bossDown, deg, degrees, lastDone, nextRound, nextUp, nextWake, notToday, podOf, podsLit, roundMins, roundNow, since, span, waiting, warmth, windows } from "../game/progress.js";
import { CARDS, prize, unlocked } from "../game/book.js";
import { ROUND } from "../game/huddle.js";
import { play } from "../game/sound.js";
import { Practice } from "../components/Practice.jsx";

export const Saved = ({ sync }) => <span className={`saved ${sync}`}><Icon name="disk" color={sync === "error" ? C.alarm : C.s3} />{{ file: "Saved in progress.json", browser: "Saved in this browser only", error: "Could not write progress.json. The browser has a copy.", loading: "Loading" }[sync]}</span>;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** The monster as a dark shape, until you have met it. */
const shade = key => { const k = bossPix(key); return new Pix(k.w, k.h).stamp(k, 0, 0, { tint: C.n3 }); };

function PodPanel({ pod, p, next, go }) {
  const lit = windows(p, pod), won = bossDown(p, pod), b = pod.boss, met = won || !!p.at[b.id], face = useMemo(() => met ? bossPix(b.boss, won ? "down" : "idle") : shade(b.boss), [b, met, won]), all = lit.every(Boolean);
  return <section className="pod" aria-label={pod.name}>
    <header><h2>{pod.name}</h2><p>{pod.topic}. {pod.blurb}</p></header>
    {pod.missions.length > 0 && <ol className="rows">{pod.missions.map((m, i) => { const d = p.done[m.id], half = p.at[m.id]?.done.filter(Boolean).length; return <li key={m.id}><button type="button" className={`row ${lit[i] ? "lit" : ""} ${next?.id === m.id ? "next" : ""}`} onClick={() => go(`m/${m.id}`)}><i className="win" /><span className="t">{m.title}</span><span className="m">{d ? p.reps[m.id].due <= Date.now() ? "wants another round" : p.reps[m.id].times ? `${p.reps[m.id].times + 1} rounds, best ${span(best(p, m.id))}` : `done in ${span(d.secs)}` : half ? `step ${half + 1} of ${m.steps.length}` : next?.id === m.id ? `next, ${m.mins} min` : `${m.mins} min`}</span></button></li>; })}</ol>}
    <div className={`foe ${won ? "won" : ""}`}><Sprite pix={face} scale={1.5} /><div><h3>{b.title}</h3><p>{p.done[b.id] ? `Beaten in ${span(best(p, b.id))}${p.done[b.id].storm ? ", before the storm" : ""}.${p.reps[b.id].due <= Date.now() ? " It is back, and it wants another fight." : ""}` : b.intro}</p><Button kind={all && !won ? "warm" : "plain"} onClick={() => go(`m/${b.id}`)}>{won ? "Fight again" : pod.missions.length === 0 ? `Face it, about ${b.mins} min` : all ? `Fight, about ${b.mins} min` : p.at[b.id] ? "Back to the fight" : "Know this already? Fight the boss now"}</Button></div></div>
  </section>;
}

export function Home({ p, coach, update, go, calm, sync }) {
  const next = nextUp(p), rerun = roundNow(p), lead = rerun ?? next, spare = nextRound(p), had = unlocked(p).size, nPod = next ? PODS.findIndex(x => x.id === next.pod) : -1, [picked, pick] = useState(nPod < 0 ? PODS.length - 1 : nPod), warm = warmth(p), pod = PODS[picked], due = waiting(p), wake = nextWake(p), last = lastDone(p), half = next && p.at[next.id]?.done.filter(Boolean).length, flock = Object.keys(p.birds).length;
  const pods = useMemo(() => podsLit(p), [p]), birds = useMemo(() => Object.entries(p.birds).sort((a, b) => b[1].at - a[1].at).slice(0, 22).map(([id, b]) => [id, b.known]), [p.birds]);
  const start = () => { play("click"); go(`m/${lead.id}`); }, other = () => { play("click"); update(q => notToday(q)); go(`m/${next.id}`); }; useEffect(() => { const f = e => { if (e.key === "Enter" && lead && (document.activeElement === document.body || !document.activeElement)) { e.preventDefault(); start(); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  const nm = next && podOf(next.pod), sub = next && (half ? `${nm.name}, step ${half + 1} of ${next.steps.length}. The finished steps are kept.` : next.boss ? `${nm.name}, the boss. About ${next.mins} min.` : `${nm.name}, mission ${nm.missions.findIndex(m => m.id === next.id) + 1} of ${nm.missions.length}. About ${next.mins} min.`), gift = next ? prize(p, next.id).length : 0, more = gift && !half ? ` Unlocks ${plural(gift, "command")}.` : "";
  const begun = m => p.at[m.id]?.done.filter(Boolean).length ?? 0, old = m => { const at = begun(m); return at ? `Step ${at + 1} of ${m.steps.length}. The finished steps are kept.` : `You finished it ${since(p.done[m.id].at)}. This time from memory, about ${roundMins(p, m)} min.`; };
  return <main className="home">
    <Station pods={pods} next={nPod} birds={birds} warm={warm} picked={picked} onPick={i => { play("click"); pick(i); }} still={calm}>
      <header className="mast"><div><h1>Cold Boot</h1><p className="temp"><b>{deg(degrees(p))}</b> inside. Day {Math.max(1, p.days.length)} on the ice.</p></div>
        <nav aria-label="More"><button type="button" onClick={() => go("notes")}><Icon name="page" />Field notes</button><button type="button" onClick={() => go("sandbox")}><Icon name="term" />Sandbox</button><button type="button" onClick={() => go("settings")}><Icon name="gear" />Settings</button></nav></header>
    </Station>
    <div className="below"><section className="todo" aria-label="What to do">
      {lead ? <button type="button" className="btn main huge" onClick={start}><span className="two"><strong>{rerun ? "Once more" : half ? "Carry on" : "Next"}: {lead.title}</strong><small>{rerun ? old(rerun) : sub + more}</small></span><Key>Enter</Key></button> : <div className="over"><h2>The station is warm.</h2><p>Every mission is done. The huddle and the night shift keep it that way.</p></div>}
      <Practice p={p} coach={coach} go={go} />
      <div className="pair">
        <button type="button" className="btn plain tile" onClick={() => go("huddle")} disabled={!flock}><Sprite pix={penguin(due[0] ?? "flock", { scarf: !due.length })} scale={2} /><span className="two"><strong>Huddle</strong><small>{!flock ? "Finish a mission first. Penguins hatch there." : due.length ? `${plural(Math.min(ROUND, due.length), "penguin")} ${due.length === 1 ? "wants" : "want"} to know if you remember. About 1 min.` : `Nobody has a question. The next one asks ${ago(wake)}.`}</small></span></button>
        {rerun && next ? <button type="button" className="btn plain tile" onClick={other}><Icon name="next" color={C.lamp} scale={3} /><span className="two"><strong>Something new</strong><small>{next.title}, about {next.mins} min.{more}</small></span></button>
          : <button type="button" className="btn plain tile" onClick={() => go(`m/${spare.id}`)} disabled={!spare}><Icon name="again" color={spare ? C.lamp : C.s4} scale={3} /><span className="two"><strong>Once more</strong><small>{!spare ? "A finished mission comes back here after three days." : begun(spare) ? `${spare.title}, step\u00a0${begun(spare) + 1}\u00a0of\u00a0${spare.steps.length}.` : p.reps[spare.id].due <= Date.now() ? `${spare.title}, from memory. About ${roundMins(p, spare)} min.` : `Nothing is due. Play ${spare.title} again anyway?`}</small></span></button>}
        <button type="button" className="btn plain tile" onClick={() => go("book")}><Icon name="book" color={C.lamp} scale={3} /><span className="two"><strong>Commands</strong><small>{had ? `${had} of ${CARDS.length} unlocked. Forgot one? Look it up.` : `${CARDS.length} to unlock. Look inside.`}</small></span></button>
        <button type="button" className="btn plain tile" onClick={() => go("night")}><Icon name="moon" color={C.lamp} scale={3} /><span className="two"><strong>Night shift</strong><small>One lamp is red. Find out why. About 5 min.</small></span></button>
      </div>
      {last && <p className="last">Last time: {last.title}, {since(p.done[last.id].at)}. <Rich text={`Keep typing \`${[last.auto].flat()[0]}\` until your fingers do it alone.`} /></p>}<Saved sync={sync} />
    </section><PodPanel key={pod.id} pod={pod} p={p} next={next} go={go} /></div>
  </main>;
}
