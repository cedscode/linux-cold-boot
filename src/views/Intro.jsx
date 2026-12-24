/** Four lines, one button, and you are at the keyboard. */
import { useEffect } from "react";
import { dash } from "../art/penguins.js";
import { Button } from "../components/Bits.jsx";
import { Sky } from "../components/Scene.jsx";
import { Sprite } from "../components/Sprite.jsx";
import { play } from "../game/sound.js";

export function Intro({ onEnter, calm }) {
  const enter = () => { play("boot"); onEnter(); }; useEffect(() => { const f = e => { if (e.key === "Enter" && !e.repeat) { e.preventDefault(); enter(); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); });
  return <main className="open"><Sky still={calm} strength={0.9} clear={790} from={0.22} /><div className="inner"><h1>Cold Boot</h1><p className="say">The last plane left at noon.<br />It comes back in eight months.</p><p>Kernel Point Station, Antarctica. Five people, some penguins, one Linux server. You are the only one who can log in.</p><div className="go"><Sprite pix={dash({ mood: "talk", wing: 1, night: true })} scale={4} title="Dash, a penguin with a headlamp" /><Button kind="main big" k="Enter" onClick={enter}>Go inside</Button></div></div></main>;
}
