/** Keeps progress in progress.json (through the dev server) and a copy in the browser. */
import { useCallback, useEffect, useRef, useState } from "react";
import { fresh, merge, normalize, visit } from "./progress.js";
import { readCoach } from "./drills.js";

const KEY = "cold-boot-progress", local = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
/** sync: loading, file (saved in the folder), browser (no server to save to), error (the server refused). */
export function useProgress() {
  const [p, setP] = useState(null), [sync, setSync] = useState("loading"), cur = useRef(null), mode = useRef("loading"), timer = useRef(0);
  const put = useCallback(async (keepalive = false) => { clearTimeout(timer.current); timer.current = 0; if (mode.current === "browser") return; try { const r = await fetch("/api/progress", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cur.current, null, 1), keepalive }); if (!r.ok) throw new Error(r.status); mode.current = "file"; setSync("file"); } catch { mode.current = "error"; setSync("error"); } }, []);
  const update = useCallback(f => { const next = { ...(typeof f === "function" ? f(cur.current) : f), saved: Date.now() }; cur.current = next; setP(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* full or blocked: the file still has it */ } clearTimeout(timer.current); timer.current = setTimeout(put, 400); }, [put]);
  useEffect(() => {
    let live = true; (async () => {
      let file = null, m = "browser"; try { const r = await fetch("/api/progress"); if (r.status === 204) m = "file"; else if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) { file = await r.json(); m = "file"; } } catch { /* no server */ }
      if (!live) return; mode.current = m; setSync(m); const mine = local(), start = file && mine ? merge(file, mine) : normalize(file ?? mine ?? fresh()); cur.current = start; setP(start);
    })(); const flush = () => { if (timer.current) put(true); }; window.addEventListener("pagehide", flush); return () => { live = false; window.removeEventListener("pagehide", flush); };
  }, [put]);
  const enter = useCallback(() => update(q => visit(q)), [update]); return { p, sync, update, enter };
}
/** Claude's practice plan, or null until it is known whether there is one. It is read again whenever you come back to this window. */
export function useCoach() {
  const [coach, set] = useState(null), made = useRef(-1);
  useEffect(() => {
    const load = async () => { let raw = null; try { const r = await fetch("/api/plan"); if (r.status === 200 && (r.headers.get("content-type") ?? "").includes("json")) raw = await r.json(); } catch { if (made.current >= 0) return; } const c = readCoach(raw); if (c.made !== made.current) { made.current = c.made; set(c); } };
    const back = () => { if (!document.hidden) load(); }; load(); document.addEventListener("visibilitychange", back); window.addEventListener("focus", back); return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, []); return coach;
}
