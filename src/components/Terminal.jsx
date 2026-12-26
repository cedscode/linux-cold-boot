/** The terminal on the page: draws what the Tty holds, and hands it the keys. */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { keyName } from "../term/tty.js";
import { ansi } from "../term/ansi.js";
import { SETTINGS } from "../game/progress.js";
import { canvasOf } from "../art/pix.js";
import { trainPix } from "../art/train.js";
import { letterSize } from "./fit.js";
import { Words } from "./Words.jsx";

const Parts = ({ parts }) => parts.map((p, i) => p.c ? <span key={i} className={p.c}>{p.t}</span> : p.t);
const Line = memo(function Line({ l }) { return <div className={`ln ${l.kind}`}><Parts parts={l.parts} /></div>; });

/** The line being typed, with a block cursor. */
function Prompt({ i, on }) {
  const cur = on ? "cur" : "cur away"; if (i.search) { const s = i.search, h = s.hit ?? "", at = s.q ? h.indexOf(s.q) : -1; return <div className="ln"><span className="dim">({s.bad ? "failed " : ""}reverse-i-search)`</span>{s.q}<span className={cur}> </span><span className="dim">': </span>{at < 0 ? h : <>{h.slice(0, at)}<span className="find">{s.q}</span>{h.slice(at + s.q.length)}</>}</div>; }
  const t = i.hidden ? "" : i.text, p = i.hidden ? 0 : i.pos, ch = t[p] ?? " ";
  return <><div className="ln now"><Parts parts={i.head} />{t.slice(0, p)}<span className={cur}>{ch === "\n" ? " " : ch}</span>{ch === "\n" ? "\n" : ""}{t.slice(p + 1)}</div>{i.options && <div className="options">{i.options.slice(0, 60).map(o => <span key={o}>{o}</span>)}{i.options.length > 60 && <span className="dim">and {i.options.length - 60} more</span>}</div>}</>;
}

/* ---------- editors ---------- */
/** Split a row where highlights and the cursor start and end. */
function cells(text, hl, at) {
  const cuts = new Set([0, text.length]); for (const [a, b] of hl) { cuts.add(Math.min(a, text.length)); cuts.add(Math.min(b, text.length)); } if (at !== null) { cuts.add(Math.min(at, text.length)); cuts.add(Math.min(at + 1, text.length)); } const C = [...cuts].sort((x, y) => x - y), out = [];
  for (let k = 0; k < C.length - 1; k++) { const a = C[k], c = hl.filter(([x, y]) => a >= x && a < y).map(h => h[2]); if (a === at) c.push("cur"); out.push({ t: text.slice(a, C[k + 1]), c: c.join(" ") }); } if (at !== null && at >= text.length) out.push({ t: " ".repeat(at - text.length), c: "" }, { t: " ", c: "cur" }); return out;
}
const CHEAT = {
  NORMAL: [["i", "start typing"], [":wq", "save and quit"], [":q!", "quit, save nothing"], ["u", "undo"], ["dd", "cut line"], ["/word", "search"]], INSERT: [["Esc", "stop typing"]], REPLACE: [["Esc", "stop typing"]], VISUAL: [["y", "copy"], ["d", "cut"], ["Esc", "let go"]], "VISUAL LINE": [["y", "copy"], ["d", "cut"], ["Esc", "let go"]], COMMAND: [["Enter", "run it"], ["Esc", "never mind"], ["w", "save"], ["q", "quit"], ["!", "force"]], SEARCH: [["Enter", "go"], ["n", "next hit, after Enter"], ["Esc", "never mind"]]
};
const SPLASH = ["VIM - Vi IMproved", "", "version 9.0", "by Bram Moolenaar et al.", "", "type  :q<Enter>       to leave (people forget this one)", "type  i               to start typing"];
function Vim({ ed, rows, cols }) {
  const v = ed.view(rows, cols), H = v.rows.length;
  return <div className="editor"><div className={`mode m-${v.mode.split(" ")[0].toLowerCase()}`}><b>{v.mode}</b><span className="cheat">{(CHEAT[v.mode] ?? []).map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}</span>)}</span></div>
    <div className="buf">{v.rows.map((r, i) => <div key={i} className="ln">{r.no && <span className="no">{r.no}</span>}{r.tilde && i !== v.cursor.row ? <span className="tilde">{v.splash ? "~" : "~"}</span> : <Parts parts={cells(r.text, r.hl, v.cursor.row === i ? v.cursor.col - r.no.length : null)} />}</div>)}
      <div className={`ln status ${v.error ? "err" : ""}`}>{v.cursor.row === H ? <Parts parts={cells(v.status, [], v.cursor.col)} /> : <span>{v.status}</span>}<span className="ruler">{v.pending}   {v.ruler}</span></div></div>
    {v.splash && <div className="splash">{SPLASH.map((l, i) => <div key={i}>{l || "\u00a0"}</div>)}</div>}</div>;
}
function Nano({ ed, rows, cols }) {
  const v = ed.view(rows, cols);
  return <div className="editor nano"><div className="ln rev2"><span>{v.head}</span><span>{v.title}</span><span>{v.modified ? "Modified" : ""}</span></div>
    {v.rows.map((r, i) => <div key={i} className="ln"><Parts parts={cells(r.text, [], v.cursor.row === i + 1 ? v.cursor.col : null)} /></div>)}
    <div className={`ln nstat ${v.cursor.row === v.rows.length + 1 ? "asks-you" : ""}`}>{v.cursor.row === v.rows.length + 1 ? <Parts parts={cells(v.status, [], v.cursor.col)} /> : v.status ? <span className="rev">[ {v.status} ]</span> : null}</div><div className="nkeys">{v.keys.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}</span>)}</div></div>;
}
function Pager({ S }) { const v = S.view(); return <div className="pager">{v.rows.map((r, i) => <div key={i} className="ln">{v.q ? <Marked parts={r} q={v.q} /> : <Parts parts={r} />}</div>)}{Array.from({ length: Math.max(0, v.high - v.rows.length) }, (_, i) => <div key={`e${i}`} className="ln tilde">~</div>)}<div className="ln foot"><span className="rev">{v.status}</span><span className="cheat"><kbd>space</kbd> down <kbd>b</kbd> up <kbd>/</kbd> search <kbd>q</kbd> quit</span></div></div>; }
/** Text with every match of a search marked. */
function Marked({ parts, q }) { let re; try { re = new RegExp(`(${q})`, /[A-Z]/.test(q) ? "g" : "gi"); } catch { return <Parts parts={parts} />; } return parts.map((p, i) => <span key={i} className={p.c}>{p.t.split(re).map((x, j) => j % 2 ? <mark key={j}>{x}</mark> : x)}</span>); }
function Live({ S }) { return <div className="live"><div className="body">{S.text.replace(/\n$/, "").split("\n").map((l, i) => <div key={i} className="ln"><Parts parts={ansi(l)} /></div>)}</div><div className="ln foot"><span className="dim">{S.hint}</span></div></div>; }

/* ---------- effects ---------- */
function Train() { const c = canvasOf(trainPix()); const ref = useRef(null); useEffect(() => { ref.current.getContext("2d").drawImage(c, 0, 0); }, [c]); return <div className="fx train"><canvas ref={ref} width={c.width} height={c.height} /></div>; }
const Fx = ({ fx }) => !fx ? null : fx.name === "train" ? <Train /> : fx.name === "post" ? <div className="fx post">KERNEL POINT STATION<br />memory check ..... still here<br />disk check ....... cold, but fine</div> : fx.name === "warp" ? <div className="fx warp" /> : <div className="fx off"><i /></div>;

/**
 * desk: from game/desk.js. onHint: F1. size: font size in px. still: true while a window covers the terminal, so keys go there. quiz: from memory, so the explanations under the prompt suggest nothing.
 */
export function Terminal({ desk, onHint, size = 15, still = false, quiz = false, label = "Terminal", children }) {
  const { tty } = desk; useSyncExternalStore(tty.subscribe, () => tty.v); const box = useRef(null), field = useRef(null), probe = useRef(null), stick = useRef(true), sized = useRef(""); const [on, setOn] = useState(false), [dim, setDim] = useState({ rows: tty.rows, cols: tty.cols }), [fs, setFs] = useState(size);
  const focus = useCallback(() => field.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    const measure = () => {
      const b = box.current, p = probe.current; if (!b || !p) return; const r = p.getBoundingClientRect(), cw = r.width / 50, lh = r.height, room = b.clientWidth - 28; if (!cw) return;
      const now = parseFloat(getComputedStyle(p).fontSize), key = `${room} ${size}`, want = letterSize({ room, letter: cw, now, size, usual: SETTINGS.size, fresh: sized.current !== key }); sized.current = key; if (want !== now && want !== fs) { setFs(want); return; }
      const cols = Math.max(40, Math.floor(room / cw)), rows = Math.max(8, Math.floor((b.clientHeight - 20) / lh)); if (cols !== tty.cols || rows !== tty.rows) { tty.cols = cols; tty.rows = rows; tty.touch(); } setDim(d => d.rows === rows && d.cols === cols && d.lh === lh ? d : { rows, cols, lh });
    };
    measure(); const o = new ResizeObserver(measure); o.observe(box.current); document.fonts?.ready.then(measure); return () => o.disconnect();
  }, [tty, size, fs]);
  useLayoutEffect(() => { const b = box.current; if (b && stick.current && !tty.screen) b.scrollTop = b.scrollHeight; });
  useEffect(() => { if (!still) focus(); }, [still, focus, desk]);
  // Typing anywhere on the page types here, so losing the focus never costs anything.
  useEffect(() => {
    if (still) return; const f = e => { const a = document.activeElement, k = keyName(e); if (!k || a === field.current || /^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName ?? "") || document.querySelector("dialog[open]")) return; if (k === "F1") { e.preventDefault(); onHint?.(); return; } if ([...k].length !== 1 || (k === " " && a && a !== document.body)) return; e.preventDefault(); focus(); tty.key(k); };
    window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f);
  }, [still, tty, onHint, focus]);
  const down = e => {
    const k = keyName(e); if (!k) return; if (k === "F1") { e.preventDefault(); onHint?.(); return; } const nano = tty.screen?.kind === "nano"; if (/^F\d+$/.test(k) && !(nano && /^F[23679]$/.test(k))) return;
    if (k === "Shift+Tab" || k === "Insert" || k === "Ctrl+Insert" || k === "Ctrl+v") return; if (k === "Ctrl+c" && String(getSelection()).length) return; if (k === "Ctrl+x" && !nano) return;
    if (!tty.screen && (k === "PageUp" || k === "PageDown")) { e.preventDefault(); const b = box.current; b.scrollTop += (k === "PageUp" ? -0.9 : 0.9) * b.clientHeight; return; }
    e.preventDefault(); stick.current = true; tty.key(k);
  };
  const S = tty.screen, cheat = Math.ceil(38 / (dim.lh ?? 20)), full = S && <div className="screen">{S.kind === "vim" ? <Vim ed={S.ed} rows={dim.rows - cheat} cols={dim.cols} /> : S.kind === "nano" ? <Nano ed={S.ed} rows={dim.rows - 1} cols={dim.cols} /> : S.kind === "page" ? <Pager S={S} /> : <Live S={S} />}</div>;
  return <section className={`term ${on ? "on" : ""} ${desk.fx ? "busy" : ""}`} style={{ "--fs": `${fs}px`, "--cols": dim.cols }} aria-label={label} onMouseUp={() => { if (!String(getSelection()).length) focus(); }}>
    <div className="scroll" ref={box} onScroll={e => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 24; }}>
      <span className="probe" ref={probe} aria-hidden="true">{"M".repeat(50)}</span>
      {full || <div className="text" role="log" aria-live="off">{tty.lines.map(l => <Line key={l.id} l={l} />)}{tty.input ? <Prompt i={tty.input} on={on} /> : <div className="ln now"><Parts parts={tty.tail} />{!desk.fx && <span className="cur wait"> </span>}</div>}</div>}
    </div>
    {!S && <Words tty={tty} v={tty.v} quiz={quiz} />}
    <textarea ref={field} className="field" aria-label={`${label}. Type commands here. Shift+Tab leaves.`} autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck="false" rows="1" onFocus={() => setOn(true)} onBlur={() => setOn(false)} onKeyDown={down}
      onInput={e => { if (e.nativeEvent.isComposing) return; const t = e.currentTarget.value; e.currentTarget.value = ""; for (const ch of t) tty.key(ch === "\n" ? "Enter" : ch); }} onCompositionEnd={e => { const t = e.currentTarget.value; e.currentTarget.value = ""; for (const ch of t) tty.key(ch); }} onPaste={e => { e.preventDefault(); stick.current = true; tty.paste(e.clipboardData.getData("text")); }} />
    <Fx fx={desk.fx} />{children}
  </section>;
}
