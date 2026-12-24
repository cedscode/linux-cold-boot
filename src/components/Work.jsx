/** The desk every kind of work happens at: a bar on top, the terminal on the left, one column of paper on the right. */
import { useCallback, useEffect, useRef, useState } from "react";
import { dash } from "../art/penguins.js";
import { C } from "../art/pix.js";
import { Button, Fix, Key, Rich } from "./Bits.jsx";
import { LookUp } from "./Book.jsx";
import { Icon, Sprite } from "./Sprite.jsx";

/** side: the paper with the task. dash: what stays below it. help: the explanations. In a wide window they have a column of their own, and guided keeps that column open, so that nothing jumps between two steps.
 * book: { pod, here, goal, turn, ask, onLook } for a desk with the command book, which takes the place of the explanations. ask: { card } opens it at that card, a new turn closes it. */
export function Work({ title, state, go, sit, p, set, tools, side, help = null, guided = false, dash, book = null, children, tone = "", guard = true }) {
  const [look, setLook] = useState(false), has = !!book, shut = useCallback(() => { setLook(false); document.querySelector(".term .field")?.focus({ preventScroll: true }); }, []);
  useEffect(() => { setLook(false); }, [book?.turn]); useEffect(() => { if (book?.ask) setLook(book.ask); }, [book?.ask]);
  // F2 opens and closes it. nano has an F2 of its own, and takes that key first.
  useEffect(() => { if (!has) return; const f = e => { if (e.key !== "F2" || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector("dialog[open]")) return; e.preventDefault(); if (look) shut(); else setLook(true); }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, [has, look, shut]);
  // Ctrl+W closes a browser tab, and fingers that know bash will press it. Ask first.
  useEffect(() => { if (!guard) return; const f = e => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [guard]);
  const s = p.settings;
  return <main className={`work ${tone}`}><header className="bar"><button type="button" className="btn ghost" onClick={() => go("")}><Icon name="back" /><span>Station</span></button><h1>{title}</h1><p className="state">{state}</p><div className="tools">{has && <button type="button" className={`btn ghost ${look ? "on" : ""}`} aria-expanded={!!look} onClick={() => look ? shut() : setLook(true)}><Icon name="book" /><span>Commands</span><Key>F2</Key></button>}{tools}
    {sit > 0 && <span className="sit" title="Time at the desk in this sitting"><Icon name="clock" color={C.s3} />{sit} min</span>}<button type="button" className="btn ghost square" aria-label={s.sound ? "Turn sound off" : "Turn sound on"} aria-pressed={s.sound} onClick={() => set({ sound: !s.sound })}><Icon name={s.sound ? "sound" : "mute"} /></button></div></header>
    <div className={`cols ${guided ? "guided" : ""}`}><div className="left">{children}</div><aside className="side"><div className={`task ${look ? "busy" : ""}`}>{side}{dash}</div>{(look || help) && <div className={`help ${look ? "busy" : ""}`}>{look && <LookUp card={look.card} p={p} pod={book.pod} here={book.here} goal={book.goal} onClose={shut} onLook={book.onLook} />}{help}</div>}</aside></div></main>;
}

const ASK = ["Ask Dash", "Another hint", "One more hint", "Just tell me"];
/**
 * Dash, and what Dash says. say: { kind, text, n }. hints: list of the hints opened so far.
 * fix: shown when the last level is open. more: can another hint be opened? got: cards that were unlocked just now.
 */
export function Dash({ say, mood, hints = [], fix = null, level = 0, more = true, onHint, labels = ASK, actions, got = [] }) {
  // In a small window a new hint could open below the edge, and a reaction above it. Bring them into view.
  const end = useRef(null), box = useRef(null); useEffect(() => { if (level > 0) end.current?.scrollIntoView({ block: "nearest" }); }, [level]);
  useEffect(() => { if (/^(?:near|harm|lost|offer)$/.test(say.kind) && matchMedia("(min-width: 701px)").matches) box.current?.scrollIntoView({ block: "nearest" }); }, [say.kind, say.text]);
  const lead = { why: say.n > 1 ? `${say.n} steps at once${say.moot ? ": there is nothing left to look for" : ""}. ` : "", near: "Close. ", harm: "", lost: "", offer: "", hello: "" }[say.kind] ?? "";
  return <section className={`dash k-${say.kind}`} aria-label="Dash"><Sprite pix={dash({ mood, wing: mood === "happy" ? 1 : 0, night: true })} scale={2} title="Dash, a penguin with a headlamp" /><div className="says" aria-live="polite">{say.kind !== "hint" && <p className="line" ref={box}>{say.kind === "why" && <Icon name="check" color={C.au} />}<span>{lead}<Rich text={say.text} /></span></p>}{say.kind === "why" && got.length > 0 && <p className="got"><Icon name="open" color={C.lamp} /><span>Unlocked: {got.map(c => <code key={c.id}>{c.name}</code>)}</span></p>}
    {hints.length > 0 && <ol className="hints">{hints.map((h, i) => <li key={i}><Rich text={h} /></li>)}</ol>}
    <div className="asks">{more && <Button kind="paper" k="F1" onClick={onHint}>{labels[Math.min(level, labels.length - 1)]}</Button>}{actions}</div></div>{fix && <div className="answer"><Fix fix={fix} /><p>Type it yourself. Fingers remember.</p></div>}<i ref={end} /></section>;
}
