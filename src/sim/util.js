/** Small formatting helpers shared by the simulated commands. */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = MON, DAYS = DAY;
export const p2 = n => String(n).padStart(2, "0");
export const K = 1024, M = K * 1024, G = M * 1024;

export const hms = t => { const d = new Date(t); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`; };
export const ymd = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };
/** Sun Jun 21 02:13:07 UTC 2026 */
export const dateLong = t => { const d = new Date(t); return `${DAY[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${hms(t)} UTC ${d.getUTCFullYear()}`; };
/** Sun 2026-06-21 02:13:07 UTC */
export const dateUnit = t => `${DAY[new Date(t).getUTCDay()]} ${ymd(t)} ${hms(t)} UTC`;
/** Jun 21 02:13:07 */
export const dateLog = t => { const d = new Date(t); return `${MON[d.getUTCMonth()]} ${p2(d.getUTCDate())} ${hms(t)}`; };
/** ls -l style: time for recent files, year for old ones. */
export function dateLs(t, now) {
  const d = new Date(t), head = `${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)}`;
  return Math.abs(now - t) > 182 * 864e5 ? `${head}  ${d.getUTCFullYear()}` : `${head} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}
/** "5min ago" the way systemctl says it. */
export function ago(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return m < 10 && s % 60 ? `${m}min ${s % 60}s ago` : `${m}min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}min ago`;
  return `${Math.floor(h / 24)} day${h >= 48 ? "s" : ""} ago`;
}

/** 1536 -> 1.5K, rounding up like ls -h and df -h do. */
export function human(n, unit = 1024, suffix = "") {
  if (n < unit) return `${Math.ceil(n)}${n ? suffix : ""}`;
  const U = ["K", "M", "G", "T"]; let i = -1;
  do { n /= unit; i++; } while (n >= unit && i < U.length - 1);
  if (n < 10) { const r = Math.ceil(n * 10 - 1e-9) / 10; return (r < 10 ? r.toFixed(1) : String(Math.ceil(r))) + U[i] + suffix; }
  const r = Math.ceil(n - 1e-9);
  return (r === unit && i < U.length - 1 ? "1.0" + U[i + 1] : r + U[i]) + suffix;
}
/** "10G", "500M", "+2G", "1GiB" -> bytes. Plain numbers use `def` as the unit. */
export function parseSize(s, def = 1) {
  const m = /^\+?(\d+(?:\.\d+)?)\s*([bkmgtsBKMGTS]?)(i?[bB])?$/.exec(String(s).trim());
  if (!m) return null;
  const u = m[2].toLowerCase();
  return Math.round(+m[1] * (u === "" ? def : { b: 1, s: 512, k: K, m: M, g: G, t: G * 1024 }[u]));
}

/** Rows for a narrow window: leaves out columns, one group after the other, until they fit. What still sticks out at the end is cut. */
export function slim(rows, groups, room) {
  const size = (R, i) => Math.max(...R.map(r => String(r[i]).length)), wide = R => R[0].reduce((n, _, i) => n + size(R, i) + 1, -1), gone = []; let R = rows;
  for (const g of groups) { if (wide(R) <= room) break; gone.push(...g); R = rows.map(r => r.filter((_, i) => !gone.includes(i))); }
  const k = R[0].length - 1, w = Math.max(String(R[0][k]).length, size(R, k) - Math.max(0, wide(R) - room)); return R.map(r => [...r.slice(0, k), String(r[k]).length > w ? String(r[k]).slice(0, w - 1) + "…" : r[k]]);
}
/** Lay rows out in columns. align: string of l/r per column. */
export function table(rows, align = "", gap = 1) {
  const w = [];
  rows.forEach(r => r.forEach((c, i) => { w[i] = Math.max(w[i] || 0, String(c).length); }));
  return rows.map(r => r.map((c, i) => {
    const s = String(c);
    if (align[i] === "r") return s.padStart(w[i]);
    return i === r.length - 1 ? s : s.padEnd(w[i]);
  }).join(" ".repeat(gap)).trimEnd() + "\n").join("");
}

/** Names in newspaper columns, the way ls prints to a terminal. `len` measures without colour codes. */
export function columns(items, cols = 80, len = s => s.replace(/\x1b\[[\d;]*m/g, "").length) {
  if (!items.length) return "";
  const L = items.map(len);
  for (let rows = 1; rows <= items.length; rows++) {
    const nc = Math.ceil(items.length / rows), W = [];
    for (let c = 0; c < nc; c++) W[c] = Math.max(...L.slice(c * rows, c * rows + rows));
    if (W.reduce((a, b) => a + b + 2, -2) <= cols || rows === items.length) {
      let out = "";
      for (let r = 0; r < rows; r++) {
        let line = "";
        for (let c = 0; c < nc; c++) {
          const i = c * rows + r;
          if (i >= items.length) break;
          line += items[i] + (i + rows < items.length ? " ".repeat(W[c] - L[i] + 2) : "");
        }
        out += line + "\n";
      }
      return out;
    }
  }
  return "";
}

export const sgr = (code, s) => `\x1b[${code}m${s}\x1b[0m`;
export const strip = s => s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, "");
/** A line that the terminal cuts at its edge, and does not wrap. The text behind the edge is still there. */
export const oneRow = s => `\x1b[?7l${s}\x1b[?7h`;
export const lines = s => { const a = s.split("\n"); if (a[a.length - 1] === "") a.pop(); return a; };

/** Small seeded PRNG so a machine behaves the same way each time it is cloned. */
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** Deterministic hex digest that looks like a checksum. It is not cryptographic. */
/** Archives go through pipes as one sealed piece of text: what is inside, and how large it is. */
export const seal = (bin, sz) => `\x1f\x8b\x02${JSON.stringify({ bin, sz })}\x03`;
export function unseal(t) { const m = /\x1f\x8b\x02([^\x03]*)\x03/.exec(t); return m ? JSON.parse(m[1]) : null; }
/** The first bytes of an archive, as `cat` would show them. */
export const magic = b => b.kind === "gz" || b.z === "gz" ? "\x1f\x8b\x08\0" : b.z ? "\x02\x03" : "\x01tar";
/** What a program reads from a file: text, or an archive ready for the pipe. */
export const sealed = (n, text) => n?.bin && /^(tar|gz)$/.test(n.bin.kind) ? seal(n.bin, n.sz) : text;
export function fakeDigest(str, len) { let out = "", i = 0; while (out.length < len) out += hash(i++ + ":" + str).toString(16).padStart(8, "0"); return out.slice(0, len); }
export function uuid(seed) { const h = fakeDigest("uuid" + seed, 32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; }

/** Edit distance, used for "did you mean". */
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** Shell glob -> anchored RegExp source. */
export function globSrc(g) {
  let r = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") r += ".*";
    else if (c === "?") r += ".";
    else if (c === "[") {
      const j = g.indexOf("]", i + 2);
      if (j < 0) { r += "\\["; continue; }
      let b = g.slice(i + 1, j);
      if (b[0] === "!" || b[0] === "^") b = "^" + b.slice(1);
      r += "[" + posixClasses(b).replace(/\\/g, "\\\\") + "]"; i = j;
    } else if (c === "\\" && i + 1 < g.length) r += esc(g[++i]);
    else r += esc(c);
  }
  return r;
}
export const globRe = (g, f = "") => new RegExp("^(?:" + globSrc(g) + ")$", "s" + f);
export const esc = s => s.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&");
const POSIX = { digit: "0-9", alpha: "a-zA-Z", alnum: "a-zA-Z0-9", upper: "A-Z", lower: "a-z", space: " \\t\\n\\r\\f\\v", blank: " \\t", punct: "!-\\/:-@\\[-`{-~", xdigit: "0-9A-Fa-f" };
const posixClasses = b => b.replace(/\[:(\w+):\]?/g, (m, n) => POSIX[n] ?? m);

/** POSIX basic/extended regex -> JavaScript regex source. */
export function reSrc(p, ere) {
  let r = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "[") {
      let j = i + 1;
      if (p[j] === "^") j++;
      if (p[j] === "]") j++;
      while (j < p.length && p[j] !== "]") { if (p[j] === "[" && p[j + 1] === ":") { const e = p.indexOf(":]", j); if (e > 0) { j = e + 2; continue; } } j++; }
      if (j >= p.length) throw new Error("Unmatched [, [^, [:, [., or [=");
      let b = p.slice(i + 1, j), neg = "";
      if (b[0] === "^") { neg = "^"; b = b.slice(1); }
      b = b.replace(/\\/g, "\\\\").replace(/\[(?!:)/g, "\\[").replace(/^\]/, "\\]");
      r += "[" + neg + posixClasses(b) + "]"; i = j; continue;
    }
    if (c === "\\") {
      const n = p[++i];
      if (n === undefined) throw new Error("Trailing backslash");
      if (n === "<" || n === ">") r += "\\b";
      else if (!ere && "(){}|+?".includes(n)) r += n;
      else if ("wWsSbBdDnt123456789".includes(n)) r += "\\" + n;
      else r += esc(n);
      continue;
    }
    if (!ere && "(){}|+?".includes(c)) { r += "\\" + c; continue; }
    if (!ere && c === "*" && (r === "" || /(^|[^\\])[(|^]$/.test(r))) { r += "\\*"; continue; }
    if (ere && c === "{" && !/^\{\d*,?\d*\}/.test(p.slice(i))) { r += "\\{"; continue; }
    if (c === "/") { r += "\\/"; continue; }
    if (!ere && c === "^" && r !== "" && !/[(|]$/.test(r)) { r += "\\^"; continue; }
    if (!ere && c === "$" && i < p.length - 1 && !/^\\[)|]/.test(p.slice(i + 1))) { r += "\\$"; continue; }
    r += c;
  }
  return r;
}

/** Name order close to what ls uses in a UTF-8 locale: ignore case and leading dots first. */
export function byName(a, b) {
  const x = a.replace(/^\.+/, "").toLowerCase(), y = b.replace(/^\.+/, "").toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
}
/** What a password looks like in /etc/shadow. Nothing real: a digest of name and password. */
export const cryptOf = (user, pw) => `$6$${fakeDigest("salt" + user, 16)}$${fakeDigest(user + pw, 86)}`;
