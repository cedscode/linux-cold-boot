/** Cron lines, systemd OnCalendar expressions and time spans. */
import { DAYS, MONTHS } from "./util.js";

/* ---------- cron ---------- */
const NICK = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };
const LIM = [["minute", 0, 59], ["hour", 0, 23], ["day-of-month", 1, 31], ["month", 1, 12], ["day-of-week", 0, 7]];
function field(s, i) {
  const [label, lo, hi] = LIM[i], set = new Set();
  const num = x => { const n = i === 3 ? MONTHS.findIndex(m => m.toLowerCase() === x.toLowerCase()) + 1 : i === 4 ? DAYS.findIndex(d => d.toLowerCase() === x.toLowerCase()) : -1; return /^\d+$/.test(x) ? +x : (i === 3 && n > 0) || (i === 4 && n >= 0) ? n : NaN; };
  for (const part of s.split(",")) {
    const m = /^(\*|[^-\/]+)(?:-([^\/]+))?(?:\/(\d+))?$/.exec(part);
    let a = m && (m[1] === "*" ? lo : num(m[1])), b = m && (m[1] === "*" ? hi : m[2] !== undefined ? num(m[2]) : m[3] ? hi : a);
    if (!m || Number.isNaN(a) || Number.isNaN(b) || a < lo || b > hi || a > b || m[3] === "0") throw new Error(`bad ${label}`);
    for (let x = a; x <= b; x += +(m[3] ?? 1)) set.add(i === 4 && x === 7 ? 0 : x);
  }
  return set;
}
/** Parse "m h dom mon dow command". `sys` crontabs carry a user column. */
export function cronLine(line, hasUser = false) {
  const t = line.trim();
  if (!t || t[0] === "#") return null;
  if (/^[A-Za-z_]\w*\s*=/.test(t)) { const i = t.indexOf("="); return { env: [t.slice(0, i).trim(), t.slice(i + 1).trim().replace(/^"(.*)"$|^'(.*)'$/, "$1$2")] }; }
  const nick = /^(@\w+)\s+(.*)$/.exec(t); let f, rest;
  if (nick) { if (nick[1] === "@reboot") { f = null; rest = nick[2]; } else { if (!NICK[nick[1]]) throw new Error("bad time specifier"); f = NICK[nick[1]].split(" "); rest = nick[2]; } }
  else { f = []; rest = t; for (let i = 0; i < 5; i++) { const m = /^(\S+)\s*/.exec(rest); if (!m) throw new Error(`bad ${LIM[i][0]}`); field(m[1], i); f.push(m[1]); rest = rest.slice(m[0].length); } }
  if (rest[0] === "*") throw new Error("bad command");        // a sixth star, the most common slip
  let user = null;
  if (hasUser) { const m = /^(\S+)\s+(.*)$/.exec(rest); if (!m) throw new Error("bad command"); user = m[1]; rest = m[2]; }
  if (!rest) throw new Error("bad command");
  return { spec: f, sets: f?.map(field), dom: f?.[2] !== "*", dow: f?.[4] !== "*", user, cmd: rest, reboot: !f };
}
export function cronHit(e, t) {
  if (!e.sets) return false;
  const d = new Date(t), [mi, h, dm, mo, dw] = e.sets;
  if (!mi.has(d.getUTCMinutes()) || !h.has(d.getUTCHours()) || !mo.has(d.getUTCMonth() + 1)) return false;
  const a = dm.has(d.getUTCDate()), b = dw.has(d.getUTCDay());
  return e.dom && e.dow ? a || b : a && b;                     // cron's odd rule: either one matches when both are set
}
/** Do two crontab time fields mean the same thing? */
export function sameCron(a, b) {
  const x = cronLine(a + " x"), y = cronLine(b + " x");
  const limited = e => [e.dom && e.sets[2].size < 31, e.dow && e.sets[4].size < 7].join();
  return limited(x) === limited(y) && x.sets.every((s, i) => s.size === y.sets[i].size && [...s].every(v => y.sets[i].has(v)));
}

/* ---------- systemd time ---------- */
const SPAN = { us: 1e-3, ms: 1, s: 1e3, sec: 1e3, second: 1e3, seconds: 1e3, m: 6e4, min: 6e4, minute: 6e4, minutes: 6e4, h: 36e5, hr: 36e5, hour: 36e5, hours: 36e5, d: 864e5, day: 864e5, days: 864e5, w: 6048e5, week: 6048e5, weeks: 6048e5 };
export function span(s) {
  let t = 0, ok = false;
  for (const m of String(s).matchAll(/(\d+(?:\.\d+)?)\s*([a-z]*)/gi)) { const u = SPAN[m[2].toLowerCase() || "s"]; if (!u) return null; t += +m[1] * u; ok = true; }
  return ok ? t : null;
}
const CAL = { minutely: "*-*-* *:*:00", hourly: "*-*-* *:00:00", daily: "*-*-* 00:00:00", weekly: "Mon *-*-* 00:00:00", monthly: "*-*-01 00:00:00", yearly: "*-01-01 00:00:00", annually: "*-01-01 00:00:00", quarterly: "*-01,04,07,10-01 00:00:00" };
const FULL = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Days the way systemd prints them, Monday first, three or more in a row as Mon..Wed. */
const week = dow => { const runs = []; for (const d of [...dow].map(x => x || 7).sort((a, b) => a - b)) { const r = runs.at(-1); if (r?.at(-1) === d - 1) r.push(d); else runs.push([d]); } return runs.map(r => r.length > 2 ? `${DAYS[r[0]]}..${DAYS[r.at(-1) % 7]}` : r.map(d => DAYS[d % 7]).join(",")).join(","); };
export function calendar(expr) {
  const src = CAL[expr.trim().toLowerCase()] ?? expr.trim();
  const m = /^(?:([A-Za-z][A-Za-z,.-]*)\s*)?(?:(\*|[\d,.\/*]+)-([\d*,.\/]+)-([\d*,.\/]+)|([\d*,.\/]+)-([\d*,.\/]+))?\s*(?:([\d*,.\/]+):([\d*,.\/]+)(?::([\d*,.\/]+))?)?$/.exec(src);
  if (!m || !src) return null;
  const set = (s, lo, hi) => {
    if (s === undefined || s === "*") return null; const out = new Set();
    for (const p of s.split(",")) { const q = /^(\*|\d+)(?:\.\.(\d+))?(?:\/(\d+))?$/.exec(p); if (!q) return NaN; const a = q[1] === "*" ? lo : +q[1], b = q[2] ? +q[2] : q[3] || q[1] === "*" ? hi : a; if (a > hi || b > hi) return NaN; for (let x = a; x <= b; x += +(q[3] ?? 1)) out.add(x); }
    return out;
  };
  let dow = null;
  if (m[1]) {
    dow = new Set(); const di = x => FULL.findIndex(d => [d, d.slice(0, 3)].includes(x.toLowerCase()));
    for (const p of m[1].replace(/,$/, "").split(",")) { const [a, b] = p.split(/\.\.|-/), i = di(a), j = b ? di(b) : i; if (i < 0 || j < 0) return null; for (let k = i; ; k = (k + 1) % 7) { dow.add(k); if (k === j) break; } }
  }
  const time = m[7] !== undefined;
  const c = { dow, y: set(m[2], 1970, 2199), mo: set(m[3] ?? m[5], 1, 12), d: set(m[4] ?? m[6], 1, 31), h: time ? set(m[7], 0, 23) : new Set([0]), mi: time ? set(m[8], 0, 59) : new Set([0]), s: time ? set(m[9] ?? "0", 0, 59) : new Set([0]) };
  if (Object.values(c).some(x => typeof x === "number")) return null;
  const show = (s, w) => s === null ? "*" : [...s].map(x => String(x).padStart(w, "0")).join(",");
  c.text = `${dow ? week(dow) + " " : ""}${show(c.y, 4)}-${show(c.mo, 2)}-${show(c.d, 2)} ${show(c.h, 2)}:${show(c.mi, 2)}:${show(c.s, 2)}`;
  return c;
}
/** Next time a calendar fires strictly after t. */
export function calNext(c, t) {
  const has = (s, v) => s === null || s.has(v);
  let d = new Date(Math.floor(t / 1000) * 1000 + 1000);
  for (let guard = 0; guard < 4000; guard++) {
    if (!has(c.y, d.getUTCFullYear()) && guard > 3000) return null;
    if (!has(c.mo, d.getUTCMonth() + 1) || !has(c.d, d.getUTCDate()) || !has(c.dow, d.getUTCDay()) || !has(c.y, d.getUTCFullYear())) { d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)); continue; }
    if (!has(c.h, d.getUTCHours())) { d = new Date(Math.floor(d / 36e5) * 36e5 + 36e5); continue; }
    if (!has(c.mi, d.getUTCMinutes())) { d = new Date(Math.floor(d / 6e4) * 6e4 + 6e4); continue; }
    if (!has(c.s, d.getUTCSeconds())) { d = new Date(+d + 1000); continue; }
    return +d;
  }
  return null;
}
