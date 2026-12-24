/**
 * How close was that? Compares what was typed with what a pro would type, and says what is still
 * missing without giving it away. Used for steps that have no better answer of their own, so that a
 * sensible try never meets silence. It only runs when the step did NOT pass, so something is off.
 */
import { HOME } from "./config.js";

/** Words of a shell line, with quotes removed, and the operators between them. */
export function words(line) {
  const out = []; let w = null, i = 0; const end = () => { if (w !== null) out.push({ w }); w = null; };
  while (i < line.length) {
    const c = line[i];
    if (c === "'" || c === '"') { const j = line.indexOf(c, i + 1); if (j < 0) { w = (w ?? "") + line.slice(i + 1); break; } w = (w ?? "") + line.slice(i + 1, j); i = j + 1; continue; }
    if (c === "\\") { w = (w ?? "") + (line[i + 1] ?? ""); i += 2; continue; }
    if (c === "$" && line[i + 1] === "(") { let d = 0, j = i; for (; j < line.length; j++) { if (line[j] === "(") d++; else if (line[j] === ")" && --d === 0) break; } w = (w ?? "") + line.slice(i, j + 1); i = j + 1; continue; }
    if (/\s/.test(c)) { end(); i++; continue; }
    if (c === "#" && w === null) break;
    const m = /^(?:\|\||&&|\|&|2>&1|&>>|&>|[012]?>>|[012]?>\||[012]?>|<<<|<<|<|\||;|&)/.exec(line.slice(i));
    if (m && !(/^\d/.test(m[0]) && w !== null)) { end(); out.push({ op: m[0] }); i += m[0].length; continue; }
    w = (w ?? "") + c; i++;
  }
  end(); return out;
}

export const ROOT = "Right command, but only root may do this here.";
/** Tools whose options are whole words after one dash. */
const LONG = new Set(["find", "ip", "openssl"]);
/** Tools where the first word says what to do. */
const VERB = new Set(["systemctl", "dnf", "yum", "nmcli", "ip", "semanage", "timedatectl", "hostnamectl", "tuned-adm"]);
const tidy = a => a.replace(/^(?:~|\$HOME)(?=\/|$)/, HOME).replace(/^\.\/(?=.)/, "").replace(/(.)\/$/, "$1").replace(/\.service$/, "");

/** One command: { name, sudo, as: user of sudo -u, opts: Set, args: [], to: [redirections] } */
function command(list) {
  const W = [], to = []; for (let i = 0; i < list.length; i++) { const x = list[i]; if (x.op) { if (/>/.test(x.op) && x.op !== "2>&1") to.push([x.op.replace(/^1/, ""), tidy(list[++i]?.w ?? "")]); else if (/</.test(x.op)) i++; } else W.push(x.w); }
  while (/^\w+=/.test(W[0] ?? "")) W.shift(); let sudo = false, as = null;
  if (W[0] === "sudo" && W.length > 1 && !/^-(l|v|k|i|s|U)/.test(W[1])) { sudo = true; W.shift(); while (/^-/.test(W[0] ?? "")) { const o = W.shift(); if (/^-[ugh]$/.test(o)) { const x = W.shift(); if (o === "-u") as = x; } } }
  if (!W.length) return null; let name = W.shift().split("/").pop(); const opts = new Set(), args = []; if (name === "ll") { name = "ls"; opts.add("l"); }
  for (const a of W) {
    let m; if (a === "-" || a === "--" || !/^[-+]/.test(a) || (a[0] === "+" && name !== "dig")) { args.push(tidy(a)); continue; }
    if ((m = /^(--[^=]+)=(.*)$/.exec(a))) { opts.add(m[1]); args.push(tidy(m[2])); } else if (a.startsWith("--") || a[0] === "+" || LONG.has(name)) opts.add(a); else if (/^-\d+$/.test(a)) args.push(a.slice(1)); else if ((m = /^-([A-Za-z]+)(.*)$/.exec(a))) { for (const c of m[1]) opts.add(c); if (m[2]) args.push(tidy(m[2])); } else args.push(a);
  }
  return { name, sudo, as, opts, args, to };
}
/** Every pipeline of a line: [[command, command], …] */
export function pipelines(line) {
  const P = [[]]; let cur = []; const flush = () => { const c = command(cur); if (c) P[P.length - 1].push(c); cur = []; };
  for (const x of words(line)) { if (x.op === "|" || x.op === "|&") flush(); else if (/^(;|&&|\|\||&)$/.test(x.op ?? "")) { flush(); P.push([]); } else cur.push(x); } flush(); return P.filter(p => p.length);
}

const same = (a, b) => a === b || (a.length > 0 && b.length > 0 && /^[a-z]+$/.test(a + b) && (a.startsWith(b) || b.startsWith(a)));
const missing = (want, got) => [...want].filter(x => !got.has(x)), extra = (want, got) => missing(got, want);
const equal = (a, b) => a.name === b.name && !missing(b.opts, a.opts).length && !extra(b.opts, a.opts).length && a.args.length === b.args.length && a.args.every((x, i) => x === b.args[i]);
const DENIED = /permission denied|not permitted|superuser|access denied|authentication (?:is )?required|authorization failed|insufficient privileges|non-root|must be (?:run as )?root|need to be root|are you root|only root/i;
const COUNT = ["", "one option", "two options"];
/** Tools where -v only means "tell me more". Nobody is wrong without it. */
const CHATTY = new Set(["restorecon", "chcon", "cp", "mv", "rm", "mkdir", "rmdir", "chmod", "chown", "chgrp", "ln", "tar", "rsync", "mount", "umount", "gzip", "gunzip"]);

/** got, want: single commands with the same name. */
function compare(got, want, p, from) {
  if (want.sudo && !want.as && !got.sudo && p.who !== "root" && want.name !== "su" && (equal(got, want) || DENIED.test(p.err + p.out))) return ROOT;
  if (want.as && got.as !== want.as && equal(got, want)) return "Right command, wrong person. Who should run it?";
  if (VERB.has(want.name) && want.args.length && !same(got.args[0] ?? "", want.args[0])) return got.args.length ? `Right tool, other job. What should \`${want.name}\` do here?` : `Right tool. Now tell \`${want.name}\` what to do.`;
  const all = missing(want.opts, got.opts), must = all.filter(o => o !== "v" || !CHATTY.has(want.name)), lack = must.length ? must : all, odd = extra(want.opts, got.opts); if (odd.length && lack.length) return "Right command. Look at the options again.";
  if (lack.length) return `Right command, ${COUNT[lack.length] ?? "a few options"} short.`; if (odd.length) return "Right command. Look at the options again.";
  if (want.to.length && !got.to.length && got.args.join() === want.args.join()) return "That is the right text. It went to the screen, and not into a file."; if (want.to.join() !== got.to.join() && got.args.join() === want.args.join()) return "Right command. Look at where the output goes.";
  if (want.args.length && !got.args.length) return "Right command. Now tell it what to work on."; if (got.args.length < want.args.length) return "Right command. It needs to know a bit more."; if (got.args.join() !== want.args.join()) return "Right command. Check the words after it.";
  const at = p.cwd; return at && (at !== HOME || from !== HOME) && want.args.every(a => a[0] !== "/") ? `Right command, but you are standing in ${at === HOME ? "your home folder" : at}.` : null;
}

/** The shell could not open a file, so the command did not even start. Says why, or null. */
function shut(step, p, got) {
  const tee = /\btee\b/.test([step.fix].flat().join(" ")), m = /^-?bash: (?:line \d+: )?(\S+): (Permission denied|No such file or directory)$/m.exec(p.err); if (!m) return null; const f = tidy(m[1]), L = got.flat(), sudo = L.some(c => c.sudo);
  if (L.some(c => c.to.some(([, t]) => t === f))) return m[2] !== "Permission denied" ? "There is no folder for that file. Check the path after the `>`." : `${sudo ? "`sudo` covered the command. The file was opened by your own shell, without root." : "Your own shell opens the file after the `>`, and it may not write there."}${tee ? sudo ? " `tee` solves this." : " `tee` with `sudo` in front may." : ""}`;
  return m[2] === "Permission denied" && /\//.test(m[1]) && L.some(c => c.name === f.split("/").pop()) ? "That file has no x bit yet. `ls -l` shows it." : null;
}

/** step: { fix }. p: a Probe. from: the folder you were in when the step began. Gives a sentence, or null when there is nothing true to say. */
export function closeTo(step, p, from = HOME) {
  const no = p.err && shut(step, p, pipelines(p.rec.line)); if (no) return no;
  const { BUILTINS = {}, COMMANDS = {} } = p.rec.sh?.con?.commands ?? {}, known = c => c.name in BUILTINS || c.name in COMMANDS, want = [step.fix].flat().filter(f => typeof f === "string").flatMap(pipelines).filter(P => known(P[0])), got = pipelines(p.rec.line); if (!want.length || !got.length) return null;
  const fits = (T, W) => T.length === W.length && T.every((t, i) => equal(t, W[i]) && t.to.join() === W[i].to.join()); if (want.length > 1 && p.rec.code === 0 && got.some(T => want.some(W => fits(T, W)))) return "That is one part of it. There is a little more to do.";
  for (const W of want) for (const T of got) {
    if (T.length < W.length && T.every((t, i) => equal(t, W[i]))) return W.length - T.length === 1 ? "Good so far. One more command belongs behind a pipe." : "Good so far. More commands belong behind a pipe.";
    if (T[0].name !== W[0].name && !(T.length === W.length && T.some((t, i) => t.name === W[i].name))) continue; for (const [i, w] of W.entries()) if (T[i]?.name === w.name && !(equal(T[i], w) && T[i].to.join() === w.to.join() && (T[i].sudo || !w.sudo) && T[i].as === w.as)) return compare(T[i], w, p, from); if (T.length === W.length && T.every((t, i) => t.name === W[i].name)) return compare(T[0], W[0], p, from);
  }
  return DENIED.test(p.err) && p.who !== "root" && want.flat().some(c => c.sudo && !c.as) && !got.flat().some(c => c.sudo) ? "That needs root. One word in front changes it." : null;
}
