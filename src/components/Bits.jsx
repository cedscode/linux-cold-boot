/** Small shared pieces. */
import { Fragment } from "react";
import { debian } from "../game/progress.js";
import { Icon } from "./Sprite.jsx";

/** Paths and options move to the next line in one piece. Only a path that is longer than a line breaks, after a slash and not in the middle of a name. */
const soft = t => t.split(/(\S*\/\S*|(?<=^|\s)["'(]*-{1,2}[A-Za-z]\S*)/).map((x, i) => i % 2 ? <span key={i} className="keep">{path(x)}</span> : x);
const path = t => t.length < 14 ? t : t.split(/(?<=[\w~.]\/)(?=\.?\w)/).map((x, i) => i ? <Fragment key={i}><wbr />{x}</Fragment> : x);
/** Text with `commands` in backticks. The comma or full stop after a command stays with its last word. */
export const Rich = ({ text }) => String(text ?? "").split(/(`[^`]+`[.,:;!?)]*)/).map((x, i) => {
  const [, code, end] = x.match(/^`([^`]+)`(.*)$/) ?? []; if (!code) return <Fragment key={i}>{soft(x)}</Fragment>; if (!end) return <code key={i}>{soft(code)}</code>;
  const at = code.lastIndexOf(" ") + 1; return <Fragment key={i}>{at > 0 && <code className="head">{soft(code.slice(0, at))}</code>}<span className="keep"><code className={at ? "tail" : undefined}>{path(code.slice(at))}</code>{end}</span></Fragment>;
});
/** A command: an option like con-name stays in one piece. A line that breaks at its hyphen would teach the wrong spelling. of: draws the pieces. */
export const Whole = ({ text, of: Of }) => { const inner = x => Of ? <Of text={x} /> : x; return text.split(/(\S*-\S+)/).map((x, i) => i % 2 ? <span key={i} className="keep">{inner(x)}</span> : <Fragment key={i}>{inner(x)}</Fragment>); };
/** What to type, as lines a person can read. Editor steps carry their own description. */
export const fixLines = fix => [fix].flat().map(f => typeof f === "string" ? f : f.say ?? (f.press === "TSTP" ? "Ctrl+Z" : "")).filter(Boolean);
/** The text of a file, line by line with numbers, so that a line that wraps still reads as one line. */
export const File = ({ text }) => <pre className="file">{text.split("\n").map((l, i) => <span key={i}>{l || " "}</span>)}</pre>;
export const Fix = ({ fix }) => <div className="fix">{fixLines(fix).map((l, i) => {
  if (typeof [fix].flat()[i] === "string" || /^Ctrl/.test(l)) return <pre key={i}><Whole text={l} /></pre>; const cut = l.lastIndexOf("\n\n"); if (cut < 0) return <p key={i}><Rich text={l} /></p>;
  return <div key={i}><File text={l.slice(0, cut)} /><p><Rich text={l.slice(cut + 2).replace(/^t/, "T")} /></p></div>;
})}</div>;
export const Key = ({ children }) => <kbd className="keycap">{children}</kbd>;
export function Button({ kind = "plain", icon, children, k, className = "", ...rest }) { return <button type="button" className={`btn ${kind} ${className}`} {...rest}>{icon && <Icon name={icon} color={/main|paper|warm/.test(kind) ? "#14203a" : "#e9f1f7"} />}<span>{children}</span>{k && <Key>{k}</Key>}</button>; }
/** A row of choices, one of them on. */
export const Pick = ({ id, label, value, set, options }) => <div className="picks" role="radiogroup" id={id} aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => set(v)}>{t}</button>)}</div>;
export const Pips = ({ done, at }) => <span className="pips" role="img" aria-label={`${done.filter(Boolean).length} of ${done.length} done`}>{done.map((d, i) => <i key={i} className={d ? "done" : i === at ? "at" : ""} />)}</span>;
/** The line about other Linux families, only where something differs. */
export const Deb = ({ m }) => { const d = debian(m); return d && <p className="deb">{d[0] && <b>{d[0]}</b>}<Rich text={d[1]} /></p>; };
export const PEOPLE = { yun: ["Chief Yun", "station chief"], mags: ["Mags", "cook"], boz: ["Boz", "mechanic"], ines: ["Dr. Ines", "ice core science"], pip: ["Pip", "intern"] };
export const who = from => PEOPLE[String(from).toLowerCase()] ?? [from, "radio"];
