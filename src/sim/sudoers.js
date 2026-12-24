/** /etc/sudoers: parsing, syntax checking and "may this user run that?". */
import { globRe } from "./util.js";
import { cidr, selfIps } from "./net.js";

/** -> { rules: [{ who, on: [hosts], runas, nopass, cmds }], errs: [{ ln, line }] } */
export function parseSudoers(text) {
  const rules = [], errs = [], alias = {}; let includes = null;
  text.replace(/\\\n/g, " ").split("\n").forEach((raw, i) => {
    const l = raw.trim(); if (/^[#@]includedir\s+(\S+)/.test(l)) { includes = /^[#@]includedir\s+(\S+)/.exec(l)[1]; return; } if (!l || l[0] === "#" || /^Defaults([:@>!]|\s|$)/.test(l)) return;
    let m = /^(User_Alias|Runas_Alias|Host_Alias|Cmnd_Alias)\s+([A-Z][A-Z0-9_]*)\s*=\s*(.+)$/.exec(l); if (m) { alias[m[2]] = m[3].split(",").map(s => s.trim()); return; }
    m = /^((?:%?[\w.-]+|ALL)(?:\s*,\s*(?:%?[\w.-]+|ALL))*)\s+([\w.!/*?+-]+(?:\s*,\s*[\w.!/*?+-]+)*)\s*=\s*(?:\(([^()]*)\)\s*)?((?:(?:NOPASSWD|PASSWD|NOEXEC|EXEC|SETENV|NOSETENV|LOG_INPUT|LOG_OUTPUT)\s*:\s*)*)(.+)$/.exec(l); const cmds = m?.[5].split(/\s*,\s*/).map(s => s.trim());
    if (!m || cmds.some(x => !x || !/^!?(\/|ALL$|[A-Z][A-Z0-9_]*$|sudoedit\b)/.test(x)) || (m[3] !== undefined && !/^\s*(%?[\w.-]*)(\s*,\s*%?[\w.-]+)*\s*(:\s*%?[\w.-]*(\s*,\s*[\w.-]+)*\s*)?$/.test(m[3]))) { errs.push({ ln: i + 1, line: raw }); return; }
    for (const who of m[1].split(/\s*,\s*/)) for (const w of alias[who] ?? [who]) rules.push({ who: w, on: m[2].split(/\s*,\s*/).flatMap(h => alias[h] ?? [h]), runas: (m[3] ?? "root").split(":")[0].split(",").map(s => s.trim()).filter(Boolean), nopass: /NOPASSWD/.test(m[4]) && !/(^|[^O])PASSWD\s*:\s*$/.test(m[4]), cmds: cmds.flatMap(x => alias[x] ?? [x]), raw: `(${(m[3] ?? "root").trim()}) ${m[4] ? m[4].replace(/\s+/g, " ").trim() + " " : ""}${m[5]}` });
  });
  return { rules, errs, includes };
}
/** Every sudoers file sudo would read, in order, with notes on files it skips. */
export function sudoFiles(sys) {
  const main = sys.vfs.get("/etc/sudoers"); if (!main) return { files: [], missing: true }; const files = [{ path: "/etc/sudoers", node: main, ...parseSudoers(main.c) }], dir = files[0].includes, notes = [];
  if (dir) for (const k of [...(sys.vfs.get(dir)?.c.keys() ?? [])].sort()) { const n = sys.vfs.get(`${dir}/${k}`), path = `${dir}/${k}`; if (n?.t !== "f" || k.includes(".") || k.endsWith("~")) continue; if (n.m & 0o002) { notes.push(`${path} is world writable`); continue; } if (n.u !== 0) { notes.push(`${path} is owned by uid ${n.u}, should be 0`); continue; } files.push({ path, node: n, ...parseSudoers(n.c) }); }
  return { files, notes };
}
const covers = (sys, user, who) => who === "ALL" || who === user || (who[0] === "%" && sys.inGroup(user, who.slice(1))) || (/^#\d+$/.test(who) && sys.user(user)?.uid === +who.slice(1));
/** Is this rule meant for this machine? The last host in the list that fits decides. */
export const here = (sys, on) => on.reduce((yes, h) => { const no = h[0] === "!", x = no ? h.slice(1) : h, fits = x === "ALL" || [sys.host, sys.host.split(".")[0]].some(n => globRe(x).test(n)) || selfIps(sys).some(ip => x === ip || cidr(x)?.has(ip)); return fits ? !no : yes; }, false);
export const rulesFor = (sys, user) => sudoFiles(sys).files.flatMap(f => f.rules).filter(r => covers(sys, user, r.who) && here(sys, r.on));
/** Decide. The last matching rule wins. -> { known, ok, nopass } */
export function maySudo(sys, user, path, args, as) {
  if (user === "root") return { known: true, ok: true, nopass: true }; const mine = rulesFor(sys, user), real = p => sys.vfs.find(p)?.path ?? p; let hit = null;
  for (const r of mine) {
    if (!r.runas.some(x => x === "ALL" || x === as)) continue;
    for (const c of r.cmds) { const no = c[0] === "!", spec = no ? c.slice(1).trim() : c, [bin, ...want] = spec.split(/\s+/); const ok = spec === "ALL" || (bin.endsWith("/") ? path.startsWith(bin) : (globRe(bin).test(path) || real(bin) === real(path)) && (!want.length || (want.join(" ") === '""' ? !args.length : globRe(want.join(" ")).test(args.join(" "))))); if (ok) hit = no ? { ok: false } : { ok: true, nopass: r.nopass }; }
  }
  return { known: mine.length > 0, ok: !!hit?.ok, nopass: !!hit?.nopass };
}
