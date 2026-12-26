/** Night shift: a healthy station with one random thing broken. Watch the lamps, find it, fix it for good. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ROWS, board, faultById, guard, nightWith, pickFault } from "../game/faults.js";
import { addNight, podsSeen, span } from "../game/progress.js";
import { Desk } from "../game/desk.js";
import { play as sound } from "../game/sound.js";
import { C, Pix } from "../art/pix.js";
import { Button, Fix, Rich } from "../components/Bits.jsx";
import { Sprite } from "../components/Sprite.jsx";
import { Terminal } from "../components/Terminal.jsx";
import { Dash, Work } from "../components/Work.jsx";
import { Sheet } from "./Win.jsx";

const made = {}, bulb = on => made[on] ??= new Pix(9, 9).ell(4, 4, 3, 3, on ? C.au : C.alarm).px(3, 2, C.s0).px(2, 3, C.s0).px(5, 6, on ? C.aud : C.alarmd).px(6, 5, on ? C.aud : C.alarmd).outline(C.ink);

export function Night({ p, update, go, calm, sit, set }) {
  const [n, setN] = useState(0), fault = useMemo(() => { const want = new URLSearchParams(location.search).get("fault"); return faultById[want] ?? pickFault(podsSeen(p), p.nights.slice(-5).map(x => x.id)); }, [n]); // eslint-disable-line
  const [redo, setRedo] = useState(0), night = useRef(-1);
  const [desk, setDesk] = useState(null), [lamps, setLamps] = useState(null), [level, setLevel] = useState(0), [end, setEnd] = useState(null), [stay, setStay] = useState(false), t0 = useRef(0), lvl = useRef(0), was = useRef(1), over = useRef(false), [say, setSay] = useState(null), [mood, setMood] = useState("idle");
  useEffect(() => {
    const first = night.current !== n; let live = true, d = null, rest = null, said = "", brief = false, line = Promise.resolve(); setDesk(null); setLamps(null); setEnd(null); setStay(false); over.current = false; setMood("idle"); if (first) { lvl.current = 0; setLevel(0); }
    setSay({ kind: "hello", text: first ? "Everybody is asleep. Start with what the red lamp is about." : "Midnight again. The first thing is still broken, and nothing else is." });
    const look = async sys => { const B = await board(sys, rest); if (!live) return; const bad = B.filter(b => b.bad).length, oops = B.find(b => b.id === "rest").bad, news = oops && oops !== said, soon = bad === 1 && !!B.find(b => b.id === "boot").bad, half = soon && !brief; said = oops; brief = soon; setLamps(B); if (over.current) return; if (news) { sound("near"); setSay({ kind: "harm", text: oops }); setMood("ouch"); } else if (half) { sound("lamp"); setSay({ kind: "near", text: "It works now. A reboot would undo it, so make it last." }); setMood("think"); } else if (bad < was.current) { sound("lamp"); if (bad) { setSay({ kind: "why", text: "One lamp less. Keep going." }); setMood("happy"); } } else if (bad > was.current) { sound("near"); setSay({ kind: "near", text: "That made another lamp red. Look at what changed." }); setMood("ouch"); } was.current = bad; if (!bad) { over.current = true; setMood("happy"); setSay({ kind: "why", text: "All green. It also survives a reboot, I checked." }); const r = { secs: Math.round((Date.now() - t0.current) / 1000), hints: lvl.current }; setTimeout(() => { if (!live) return; sound("win"); update(q => addNight(q, { id: fault.id, at: Date.now(), ...r })); setEnd(r); }, calm ? 500 : 1100); } };
    (async () => { const sys = await nightWith(fault); if (!live) return; const next = (r, s) => line = line.then(() => look(s)); rest = guard(fault, sys); d = new Desk({ after: next, booted: next, hint: () => hint() }, { calm }); await d.open({ sys, hello: "Last login: Sun Jun 21 01:55:12 2026 from 10.40.0.31\n" }); if (!live) { d.close(); return; } was.current = 99; const B = await board(d.sys, rest); if (!live) return; was.current = B.filter(b => b.bad).length; setLamps(B); setDesk(d); night.current = n; if (first) t0.current = Date.now(); sound("alarm"); })();
    return () => { live = false; d?.close(); };
  }, [fault, n, redo]); // eslint-disable-line
  const hint = useCallback(() => { if (over.current) return; lvl.current = Math.min(3, lvl.current + 1); setLevel(lvl.current); setSay({ kind: "hint" }); setMood("think"); sound("hint"); }, []), red = lamps?.filter(l => l.bad) ?? [], H = [...(level > 0 ? red.map(l => l.ask) : []), ...(level > 1 ? [fault.clue] : [])], again = () => setN(x => x + 1), solved = !!lamps && !red.length;
  return <><Work title="Night shift" state={!lamps ? "Walking to the desk" : red.length ? `${red.length} of ${lamps.length} lamps red` : "All green"} go={go} sit={sit} p={p} set={set} book={{ goal: red.map(l => l.ask)[0] && "Get every lamp back to green." }} side={<>
    <article className="slip board"><div className="goal"><h3>{solved ? "All lamps are green." : "Something broke tonight. Get every lamp back to green."}</h3></div><ul className="lamps">{(lamps ?? ROWS).map(l => <li key={l.id} className={lamps && l.bad ? "red" : ""}><Sprite pix={bulb(!(lamps && l.bad))} scale={2} title={lamps && l.bad ? "red" : "green"} /><span>{l.name}{lamps && l.bad && <small>{l.id === "rest" ? "something broke" : l.bad}</small>}</span></li>)}</ul><p className="scene">The last lamp tests what a reboot would do.</p></article></>}
    dash={say && <Dash say={say} mood={mood} hints={solved ? [] : H} fix={level > 2 && !solved ? fault.path : null} level={level} more={!solved && level < 3 && !!desk} labels={["Ask Dash", "A clue, please", "Show me the way"]} onHint={hint} actions={red.some(l => l.id === "rest" || l.bad === "does not start") ? <Button kind="paper" icon="rewind" onClick={() => setRedo(x => x + 1)}>Start the night over</Button> : null} />}>
    {desk ? <Terminal desk={desk} onHint={hint} size={p.settings.size} still={!!end && !stay} quiz label="Terminal on kernel-point" /> : <div className="term empty">Walking to the desk…</div>}{stay && <div className="overbar"><span>All green.</span><Button kind="main" onClick={again}>Another night</Button><Button onClick={() => go("")}>Station</Button></div>}</Work>
    {end && !stay && <Sheet label="Shift over" calm={calm} onEsc={() => setStay(true)}><header><div><h2>All green.</h2><p>{span(end.secs)}. {end.hints ? `Help: ${["", "a question", "a clue", "the way"][end.hints]}.` : "No hints."} {p.nights.length > 1 ? `That is shift number ${p.nights.length}.` : ""}</p></div></header>
      <article className="lesson"><h3>{fault.title}</h3><p><Rich text={fault.root} /></p><h4>The way a pro walks it</h4><Fix fix={fault.path} /></article>
      <footer><div className="choices"><Button kind="main" data-first="" k="Enter" onClick={again}>Another night, 5 min</Button><Button onClick={() => go("")}>Stop here</Button></div><p className="quiet"><button type="button" onClick={() => setStay(true)}>Stay in this terminal</button></p></footer></Sheet>}</>;
}
