/** A server with nothing to fix. */
import { useEffect, useState } from "react";
import { Desk } from "../game/desk.js";
import { play as sound } from "../game/sound.js";
import { Terminal } from "../components/Terminal.jsx";
import { Dash, Work } from "../components/Work.jsx";
import { Icon } from "../components/Sprite.jsx";

const TRY = [["sudo dnf install sl cowsay", "then type sl. Then cowsay moo"], ["warp to 04:00", "moves the clock, so night jobs run"], ["sudo reboot", "turn it off and on again"], ["man systemd.timer", "there is a manual for everything"], ["sudo rm -rf / --no-preserve-root", "the end of a server. Only ever here, on a fake one"]];
export function Sandbox({ p, go, calm, sit, set }) {
  const [desk, setDesk] = useState(null), [n, setN] = useState(0); useEffect(() => { let live = true; const d = new Desk({ hint: () => d.tty.note("Nothing to solve here. Try: man hier, or ls /etc") }, { calm }); setDesk(null); d.open({ hello: "Last login: Sun Jun 21 01:55:12 2026 from 10.40.0.31\n" }).then(() => { if (live) setDesk(d); }); return () => { live = false; d.close(); }; }, [n, calm]);
  return <Work title="Sandbox" state="Nothing is watching" go={go} sit={sit} p={p} set={set} guard={false} book={{}} tools={<button type="button" className="btn ghost" onClick={() => { sound("warp"); setN(n + 1); }}><Icon name="rewind" /><span>Fresh server</span></button>}
    side={<><article className="slip"><div className="goal"><h3>Nothing to fix. Break something.</h3><p>A complete server, all yours. Fresh server throws it away and brings a new one.</p></div><dl className="try">{TRY.map(([c, t]) => <div key={c}><dt><code>{c}</code></dt><dd>{t}</dd></div>)}</dl></article></>} dash={<Dash say={{ kind: "hello", text: "I will be over there, not looking." }} mood="sleep" more={false} />}>
    {desk ? <Terminal desk={desk} size={p.settings.size} label="Sandbox terminal" /> : <div className="term empty">Unboxing a server…</div>}</Work>;
}
