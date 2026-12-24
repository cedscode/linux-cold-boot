/** The command book: one card, the shelf with all of them, and the panel that opens it at the desk. */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ALL, PODS, byId, eggById } from "../game/missions/index.js";
import { CARDS, cardById, search, stepCards, unlocked } from "../game/book.js";
import { BLANKS } from "../game/lessons/card.js";
import { brief, demo } from "../game/demo.js";
import { penguin } from "../art/penguins.js";
import { C } from "../art/pix.js";
import { ansi } from "../term/ansi.js";
import { Button, File, Rich, Whole } from "./Bits.jsx";
import { Icon, Sprite } from "./Sprite.jsx";

/* ---------- one card ---------- */
/** Words in capitals are blanks: the reader puts in their own. */
const Blanks = ({ text }) => { const words = text.match(BLANKS) ?? []; return text.split(BLANKS).map((x, i) => <Fragment key={i}>{x}{words[i] && <var>{words[i]}</var>}</Fragment>); };
/** The whole command, piece by piece, so that a blank stays a blank when it is glued to an option: -fNUMBER. */
const Shape = ({ card }) => { const words = []; for (const [piece, , glued] of card.parts) piece.split(" ").forEach((x, i) => { if (!words.length || i || !glued) words.push([]); words.at(-1).push(x); }); return words.map((w, i) => <Fragment key={i}>{i > 0 && " "}<span className={/-./.test(w.join("")) ? "keep" : undefined}>{w.map((x, k) => <Blanks key={k} text={x} />)}</span></Fragment>); };
const KEY = /^(?:Enter|Escape|Ctrl\+.|left|right|up|down)$/;
/** What somebody types while the command runs. Two spaces lie between two keys. */
const Typed = ({ say }) => <div className="typed">{say.split("  ").map((k, i) => KEY.test(k) ? <kbd key={i}>{k}</kbd> : <span key={i}>{k}</span>)}</div>;

const shown = new Map();
/** The example runs on a spare machine. What stands here is what really comes out. */
function Example({ card, i }) {
  const x = card.examples[i], key = `${card.id} ${i}`, [R, set] = useState(shown.get(key)), say = x.feed?.say ?? x.say; useEffect(() => { let live = true; if (!R) demo(card, i).then(r => { shown.set(key, r); if (live) set(r); }, e => console.error("example:", key, e)); return () => { live = false; }; }, [key]); // eslint-disable-line
  return <div className="demo"><div className="out">{(R ?? [{ cmd: x.cmd, out: "" }]).map((r, k) => { const { lines, more } = brief(r.out), st = {}; return <div key={k}><div className="ln in"><span className="ps">$ </span><Whole text={r.cmd} /></div>{say && r.cmd === x.cmd && <Typed say={say} />}{r.out && lines.map((l, j) => <div key={j} className="ln">{ansi(l, st).map((p, n) => <span key={n} className={p.c || undefined}>{p.t}</span>)}</div>)}{more > 0 && <div className="ln more">and {more} more lines</div>}</div>; })}</div><p><Rich text={x.says} /></p></div>;
}
/** The explanation: what it does, how it is put together, what it looks like, and one thing to remember. all: with every example. */
export function HowTo({ card, all = false }) {
  const shape = !card.list && !card.file && card.parts.length > 1, tall = card.parts.some(([piece]) => piece.length > 19);
  return <div className="howto"><p className="what"><Rich text={card.what} /></p>
    {shape && <pre className="shape"><Shape card={card} /></pre>}{card.file && <div className="shape"><p>Open it with <code>{card.open}</code></p><File text={card.file.replace(/\n$/, "")} /></div>}
    <dl className={`parts ${tall ? "tall" : ""}`}>{card.parts.map(([piece, says], i) => <div key={i}><dt><Whole text={piece} of={Blanks} /></dt><dd><Rich text={says} /></dd></div>)}</dl>
    {card.examples.slice(0, all ? 9 : 1).map((_, i) => <Example key={`${card.id}${i}`} card={card} i={i} />)}{card.care && <p className="care"><b>Keep in mind:</b> <Rich text={card.care} /></p>}</div>;
}

/** Which commands of this step are new? It stays that way until the step changes. */
const useNews = (mission, i, p, again) => { const L = stepCards(mission, i), [news] = useState(() => { const had = unlocked(p); return L.map(c => !again && !had.has(c.id)); }); return [L, news]; };
/** In a fight there is no room for explanations: buttons that open them in the book. Key it by step. */
export function Openers({ mission, i, p, again, teach, onOpen }) {
  const [L, news] = useNews(mission, i, p, again);
  return <>{(!teach || !news[0]) && <Button kind="paper" icon="book" onClick={() => onOpen(L[0].id)}>Look it up</Button>}{teach && L.map((c, k) => news[k] && <Button key={c.id} kind="paper" onClick={() => onOpen(c.id)}>New: <code>{c.name}</code></Button>)}</>;
}
/** The explanations for one step. What is new lies open, what you know waits behind a button. Key it by step. */
export function Lessons({ mission, i, p, again, teach, onLook }) {
  const [L, news] = useNews(mission, i, p, again), lead = teach ? news.indexOf(true) : -1, [on, turn] = useState(lead), [out, setOut] = useState(lead >= 0), pick = k => { turn(on === k ? -1 : k); if (on !== k) onLook?.(); };
  if (!out) return <section className="lessons shut" aria-label="Help for this step"><p>You have done this before. Try it from memory first.</p><Button icon="book" onClick={() => { setOut(true); turn(0); onLook?.(); }}>Look it up</Button></section>;
  return <section className="lessons" aria-label="The commands for this step">{L.map((c, k) => <article key={c.id} className={on === k ? "on" : ""}><h3><button type="button" aria-expanded={on === k} onClick={() => pick(k)}><Icon name={on === k ? "less" : "more"} color={on === k ? C.lamp : C.s3} scale={1} /><span>{news[k] ? "New: " : L.length > 1 && k ? "Also: " : ""}<code>{c.name}</code></span></button></h3>{on === k && <HowTo card={c} />}</article>)}</section>;
}

/* ---------- the shelf ---------- */
const State = ({ c, p, open }) => !open ? <Icon name="lock" color={C.s4} /> : eggById[c.id] ? <Sprite pix={penguin(c.id, { scarf: !!p.birds[c.id]?.known })} scale={1} /> : <Icon name="book" color={C.au} />;
/** One line: a command, what it does, and whether it is unlocked. */
function Entry({ c, p, on, pick }) { const open = unlocked(p).has(c.id); return <li><button type="button" className={`entry ${open ? "" : "locked"} ${on ? "on" : ""}`} aria-pressed={on} onClick={() => pick(c.id)}><State c={c} p={p} open={open} /><code>{c.name}</code><span><Rich text={c.what} /></span>{!open && <i className="hide">locked</i>}</button></li>; }
export const Entries = ({ cards, p, on, pick }) => <ul className="entries">{cards.map(c => <Entry key={c.id} c={c} p={p} on={on === c.id} pick={pick} />)}</ul>;

/** All commands, pod by pod. show: all, open or locked. start: the pod that lies open. ahead: and it comes first. play: shows a way to every mission. */
export function Shelf({ p, on, pick, show = "all", start, ahead, play }) {
  const had = unlocked(p), [wide, setWide] = useState(() => new Set(start ? [start] : [])), flip = id => setWide(S => { const n = new Set(S); if (!n.delete(id)) n.add(id); return n; }), fits = c => show === "all" || had.has(c.id) === (show === "open");
  return (ahead ? [...PODS].sort((a, b) => (b.id === start) - (a.id === start)) : PODS).map(pod => {
    const mine = CARDS.filter(c => c.pod === pod.id), L = mine.filter(fits), open = wide.has(pod.id); if (!L.length) return null;
    return <section key={pod.id} className="bin"><h2><button type="button" aria-expanded={open} onClick={() => flip(pod.id)}><Icon name={open ? "less" : "more"} color={C.s2} scale={1} /><span>{pod.name}<small>{pod.topic}</small></span><span className="meter" aria-hidden="true">{mine.map(c => <i key={c.id} className={had.has(c.id) ? "lit" : ""} />)}</span><em>{mine.filter(c => had.has(c.id)).length} of {mine.length}</em></button></h2>
      {open && ALL.filter(m => m.pod === pod.id).map(m => { const M = L.filter(c => c.mission === m.id); return M.length > 0 && <div key={m.id} className="lot"><h3>{m.title}{play && <button type="button" className="again" onClick={() => play(m.id)}>{p.done[m.id] ? "Play it again" : `${m.boss ? "Fight it" : "Play it"}, ${m.mins} min`}</button>}</h3><Entries cards={M} p={p} on={on} pick={pick} /></div>; })}</section>;
  });
}
/** A field to search in. Enter opens the first hit. */
export function Seek({ q, set, onEnter, onEscape, focus }) {
  const ref = useRef(null); useEffect(() => { if (focus) ref.current.focus({ preventScroll: true }); }, [focus]);
  return <label className="seek"><Icon name="find" color={C.s2} /><input ref={ref} type="text" value={q} aria-label="Search the commands" placeholder="copy a folder, disk full, ls -a" autoComplete="off" autoCapitalize="off" spellCheck="false" onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (q) set(""); else onEscape?.(); } }} />{q && <button type="button" onClick={() => { set(""); ref.current.focus(); }}><Icon name="x" color={C.s2} scale={1} /><span className="hide">Clear the search</span></button>}</label>;
}
/** A card that is still locked: what opens it, and a way to look at it anyway. here: the mission that is being played. */
export function Locked({ c, here, onPeek, onPlay }) { const m = byId[c.mission]; return <div className="keyhole"><p>{here === m.id ? `You unlock this one in this ${m.boss ? "fight" : "mission"}.` : <><b>{m.title}</b> unlocks this one{m.boss ? ". It is a boss" : ""}. About {m.mins} minutes.</>}</p><div className="acts">{onPlay && <Button kind="main" onClick={() => onPlay(m.id)}>{m.boss ? "Fight it" : "Play it"}</Button>}<Button onClick={onPeek}>Just peek</Button></div></div>; }

/** The book at the desk, next to the terminal. It takes the place of the paper; Dash stays. card: open it at this one. */
export function LookUp({ p, pod, here, goal, card = null, onClose, onLook }) {
  const [q, setQ] = useState(""), [id, open] = useState(card), [peek, setPeek] = useState(card), hits = useMemo(() => search(q).slice(0, 40), [q]), c = id && cardById[id], locked = c && !unlocked(p).has(id), body = useRef(null);
  const back = () => document.querySelector(".term .field")?.focus({ preventScroll: true }), pick = x => { open(x); onLook?.(); back(); }; useEffect(() => { body.current.scrollTop = 0; }, [id, q]); useEffect(() => { if (card) { onLook?.(); back(); } }, []); // eslint-disable-line
  return <section className="lookup" aria-label="Commands"><header><h2>Commands</h2><Button kind="ghost" k="F2" onClick={onClose}>Close</Button></header>{goal && <p className="aim"><Rich text={goal} /></p>}
    <Seek q={q} focus={!card} set={x => { setQ(x); open(null); }} onEnter={() => hits[0] && pick(hits[0].id)} onEscape={onClose} />
    <div className="body" ref={body}>{c ? <><button type="button" className="again" onClick={() => open(null)}>{q ? "Back to the results" : "Back to the list"}</button><h3><code>{c.name}</code></h3>{locked && peek !== id ? <Locked c={c} here={here} onPeek={() => { setPeek(id); back(); }} /> : <HowTo card={c} all />}</> : q.trim() ? hits.length ? <Entries cards={hits} p={p} pick={pick} /> : <p className="none">Nothing found. Try another word, or only one.</p> : <Shelf p={p} pick={pick} start={pod} ahead />}</div></section>;
}
