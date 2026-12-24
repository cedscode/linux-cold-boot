/** Field notes: the five-line lessons of everything that is done. */
import { useState } from "react";
import { PODS, byId } from "../game/missions/index.js";
import { note, notesMarkdown } from "../game/progress.js";
import { Button, Deb, Rich } from "../components/Bits.jsx";
import { Page } from "./Page.jsx";

export function Notes({ p, go }) {
  const [said, say] = useState(""), pods = PODS.map(x => [x, [...x.missions, x.boss].filter(m => m && p.done[m.id])]).filter(([, L]) => L.length);
  const copy = async () => { try { await navigator.clipboard.writeText(notesMarkdown(p)); say("Copied. Paste it into your notes."); } catch { say("The browser blocked copying. Allow the clipboard and try again."); } };
  return <Page title="Field notes" go={go} intro={pods.length ? "One note per finished mission. Everything works the same on Ubuntu and Debian, unless a note says otherwise." : "Empty so far. A note appears here after each mission, never before."} tools={pods.length > 0 && <><span role="status" className="dim">{said}</span><Button icon="copy" onClick={copy}>Copy all as Markdown</Button></>}>
    {pods.map(([pod, L]) => <section key={pod.id} className="notes"><h2>{pod.name}: {pod.topic}</h2><div>{L.map(m => <article key={m.id} className="lesson small"><h3>{m.title}</h3><dl>{note(p, byId[m.id]).slice(0, 4).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Rich text={v} /></dd></div>)}</dl><Deb m={m} /><button type="button" className="again" onClick={() => go(`m/${m.id}`)}>Play again</button></article>)}</div></section>)}
  </Page>;
}
