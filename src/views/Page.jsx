/** A plain page with a way back. */
import { Icon } from "../components/Sprite.jsx";

export function Page({ title, intro, go, children, tools }) { return <main className="page"><header><button type="button" className="btn ghost" onClick={() => go("")}><Icon name="back" /><span>Station</span></button><h1>{title}</h1><div className="tools">{tools}</div></header>{intro && <p className="intro">{intro}</p>}{children}</main>; }
