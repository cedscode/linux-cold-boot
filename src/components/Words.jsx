/** Under the terminal: every word of the line that is being typed, and what it means. It explains, it never runs anything. */
import { memo, useLayoutEffect, useRef } from "react";
import { explain } from "../game/explain.js";

/** What to say when there is no command to explain. */
const quiet = tty => { const i = tty.input; if (!i) return "The machine is working. Ctrl+C stops it."; if (i.kind !== "command") return i.hidden ? "This is a secret, so nothing is shown. Type it and press Enter." : "The machine asks you something. Type your answer and press Enter."; return "Start typing. Every word is explained here, before you press Enter."; };

/** tty: from src/term/tty.js. v: goes up with every change in it. quiz: from memory, so nothing is suggested. */
export const Words = memo(function Words({ tty, quiz }) {
  const i = tty.input, box = useRef(null), line = i?.kind === "command" && !i.search ? i.text : ""; let r = null; if (line.trim()) try { r = explain(line, i.sh, i.before); } catch (e) { console.error(e); }
  useLayoutEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [line]);
  if (!r?.words.length) return <div className="words idle" ref={box}><p>{quiet(tty)}</p></div>; const could = quiz ? [] : r.could;
  return <div className="words" ref={box} role="group" aria-label="What this line means"><ul>{r.words.map((x, k) => <li key={k} className={`w-${x.kind} ${x.says ? "" : x.open ? "w-open" : "w-odd"}`}><code>{x.w}</code><span>{x.says ?? (x.open ? "keep typing…" : "not known here")}</span></li>)}</ul>
    {could.length > 0 && <div className="could"><b>Could become</b><ul>{could.map(c => <li key={c.w} className="w-open"><code>{c.w}</code><span>{c.says}</span></li>)}</ul></div>}</div>;
});
