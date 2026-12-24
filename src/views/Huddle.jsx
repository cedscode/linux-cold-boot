/** Spaced recall: six penguins, six one-line questions, about a minute. only: one command, or a mission whose commands are drilled. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EGGS, byId, eggById } from "../game/missions/index.js";
import { cardById } from "../game/book.js";
import { Quiz, ROUND, machineFor } from "../game/huddle.js";
import { ago, known, recall, waiting } from "../game/progress.js";
import { Desk } from "../game/desk.js";
import { play as sound } from "../game/sound.js";
import { penguin } from "../art/penguins.js";
import { Button, Pips, Rich } from "../components/Bits.jsx";
import { HowTo } from "../components/Book.jsx";
import { Icon, Sprite } from "../components/Sprite.jsx";
import { Terminal } from "../components/Terminal.jsx";
import { Dash, Work } from "../components/Work.jsx";
import { Sheet } from "./Win.jsx";

const DAY = 864e5, shuffle = L => L.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const first = egg => String([egg.fix].flat()[0]).replace(/^sudo\s+/, "").split(/\s/)[0];

/** One question on its own fresh machine. onEnd("good" | "helped" | "miss"). Whoever typed the right first word gets no hint about it. */
function Question({ egg, calm, size, onEnd, side }) {
  const [desk, setDesk] = useState(null), [level, setLevel] = useState(0), [right, setRight] = useState(false), [tries, setTries] = useState(0), [oops, setOops] = useState(null), [near, setNear] = useState(null), [has, setHas] = useState(false), [fresh, setFresh] = useState(0), lvl = useRef(0), over = useRef(false), word = useRef(false);
  useEffect(() => {
    let live = true, d = null, said = null, line = Promise.resolve(); setDesk(null); setOops(null); setNear(null); (async () => {
      const before = await machineFor(egg); if (!live) return; const quiz = new Quiz(egg, before), look = async (rec, sys) => { if (over.current || !live) return; const v = await quiz.after(rec, sys); if (over.current || !live) return; setOops(v.oops); setNear(v.near); if (/^(?:Right command|Good so far|That is one part)/.test(v.near)) { word.current = true; setHas(true); } if (v.good) { over.current = true; sound("pass"); setRight(true); setTimeout(() => live && onEnd(lvl.current === 0 ? "good" : lvl.current === 1 ? "helped" : "miss"), calm ? 700 : 1100); } else if (rec.trace.length) { setTries(n => n + 1); if (v.near || (v.oops && v.oops !== said)) sound("near"); } said = v.oops; }; d = new Desk({ after: (rec, sys) => line = line.then(() => look(rec, sys)), hint: () => ask() }, { calm }); await d.open({ sys: before.clone() }); if (live) setDesk(d); else d.close();
    })(); return () => { live = false; d?.close(); };
  }, [egg, fresh]); // eslint-disable-line
  const ask = useCallback(() => { if (over.current) return; lvl.current = word.current ? 2 : Math.min(2, lvl.current + 1); setLevel(lvl.current); sound("hint"); }, []), many = egg.lines > 1 ? ` It takes ${egg.lines} commands.` : "";
  const say = right ? { kind: "why", text: level === 2 ? "Now it is back in your fingers. It will ask again tomorrow." : level === 1 ? "Yes. With a nudge, so it will ask again soon." : "Yes." } : oops ? { kind: "harm", text: oops } : near ? { kind: "near", text: near } : level === 2 ? { kind: "hello", text: "No harm done. This is what it wanted:" } : level === 1 ? { kind: "hello", text: `It starts with \`${first(egg)}\`.` } : tries >= 2 ? { kind: "offer", text: has ? "Not that one. Shall I show you?" : "Not that one. Want the first word?" } : { kind: "hello", text: `From memory, if you can.${many}` };
  return side({ slip: egg.ask, right, dash: <Dash say={say} mood={right ? "happy" : oops ? "ouch" : near || tries >= 2 ? "think" : "idle"} fix={level === 2 && !right ? egg.fix : null} level={level} more={!right && level < 2} labels={[has ? "I forgot" : "The first word", "I forgot"]} onHint={ask} actions={oops && !right ? <Button kind="paper" icon="rewind" onClick={() => setFresh(n => n + 1)}>Fresh machine</Button> : null} />, help: level === 2 && !right && <section className="lessons"><article className="on"><h3><code>{egg.name}</code></h3><HowTo card={cardById[egg.id]} /></article></section>, term: desk ? <Terminal desk={desk} onHint={ask} size={size} still={right} label="Terminal" /> : <div className="term empty">…</div> });
}

export function Huddle({ only, p, update, go, calm, sit, set }) {
  const [round, setRound] = useState(0), snap = useRef(p); const { list, practice } = useMemo(() => { const q = round ? p : snap.current, due = waiting(q), all = Object.keys(q.birds); if (only && eggById[only]) return { list: [only], practice: !due.includes(only) }; const m = byId[only]; if (m) { const mine = EGGS.filter(e => m.eggs?.length ? e.mission === m.id : e.pod === m.pod).map(e => e.id).filter(id => q.birds[id]), late = mine.filter(id => due.includes(id)); return { list: shuffle(late.length ? late : mine).slice(0, ROUND), practice: !late.length }; } return due.length ? { list: due.slice(0, ROUND), practice: false } : { list: shuffle(all).slice(0, ROUND), practice: true }; }, [round]); // eslint-disable-line
  const [k, setK] = useState(0), [res, setRes] = useState([]), scarves = useRef(known(p)), egg = eggById[list[k]], done = k >= list.length;
  const end = r => { const id = list[k]; if (!practice || r === "miss") update(q => r === "helped" ? { ...q, birds: { ...q.birds, [id]: { ...q.birds[id], due: Date.now() + 2 * DAY, seen: Date.now() } } } : recall(q, id, r === "good")); setRes(L => [...L, r]); setK(n => n + 1); if (k + 1 >= list.length) sound("win"); };
  if (!list.length) return <main className="page"><header><h1>Huddle</h1></header><p>No penguins yet. They hatch when you finish a mission.</p><Button kind="main" onClick={() => go("")}>Back to the station</Button></main>;
  const good = res.filter(r => r === "good").length, more = waiting(p).length, won = known(p) - scarves.current, birds = <ul className="flock">{list.map((id, i) => <li key={id} className={i < k ? res[i] : i === k ? "now" : ""}><Sprite pix={penguin(id, { scarf: !!p.birds[id]?.known, hop: i === k ? 1 : 0 })} scale={2} />{i < k && <Icon name={res[i] === "miss" ? "clock" : "check"} color={res[i] === "miss" ? "#6f89a6" : "#1c7a63"} scale={1} />}</li>)}</ul>;
  const page = x => <Work title="Huddle" state={practice ? "Practice. Nothing is due." : `Question ${Math.min(k + 1, list.length)} of ${list.length}`} go={go} sit={sit} p={p} set={set} guard={false} side={<><article className="slip ask">{birds}<div className="goal" key={k}><p className="where"><Pips done={list.map((_, i) => i < k)} at={k} />{x.right ? "There it is" : ""}</p><h3><Rich text={x.slip} /></h3></div></article></>} dash={x.dash} help={x.help || null}>{x.term}</Work>;
  if (!done) return <Question key={`${round}-${k}`} egg={egg} calm={calm} size={p.settings.size} onEnd={end} side={page} />;
  return <><Work title="Huddle" state="Done" go={go} sit={sit} p={p} set={set} guard={false} side={null}><div className="term empty" /></Work>
    <Sheet label="Huddle done" calm={calm} onEsc={() => go("")}><header><div><h2>{good === list.length ? "All of them, from memory." : `${good} of ${list.length} from memory.`}</h2><p>{practice ? res.includes("miss") ? "That was practice. What you looked up comes back tomorrow, the rest stays where it was." : "That was practice, so nothing moved on the calendar." : won > 0 ? `${won === 1 ? "One penguin got" : `${won} penguins got`} a scarf: remembered two days later, so it counts as known.` : "The ones that slipped come back sooner. That is all that happens."}</p></div></header>
      <section className="nest"><ul className="table">{list.map((id, i) => <li key={id}><Sprite pix={penguin(id, { scarf: !!p.birds[id]?.known })} scale={2} /><code>{eggById[id].name}</code><span>{{ good: "remembered", helped: "with the first word", miss: "looked it up" }[res[i]]}</span><span className="dim">{practice && res[i] !== "miss" ? "" : `asks again ${ago(p.birds[id].due - Date.now())}`}</span></li>)}</ul></section>
      <footer><div className="choices">{more > 0 && !only && <Button kind="main" data-first="" k="Enter" onClick={() => { scarves.current = known(p); setK(0); setRes([]); setRound(n => n + 1); }}>{Math.min(ROUND, more)} more, 1 min</Button>}<Button kind={more > 0 && !only ? "plain" : "main"} {...(more > 0 && !only ? {} : { "data-first": "" })} onClick={() => go("")}>Back to the station</Button></div></footer></Sheet></>;
}
