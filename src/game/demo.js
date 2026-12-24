/** Runs the example of a card on a spare machine, so the player sees what really comes out. The machine of the mission is never touched. */
import { Bench } from "../sim/headless.js";
import { eggById } from "./missions/index.js";
import { Kit } from "./kit.js";

const MARK = "\u0001", list = x => [x ?? []].flat();
export const WIDTH = 62;

/** A clean machine with everything the card needs. */
async function spare(card) { const b = await Bench.fresh(), setup = card.setup ?? eggById[card.on ?? card.id]?.setup; await setup?.(new Kit(b)); b.con.jobs = []; await b.login(); b.io.cols = WIDTH; return b; }

/** Gives [{ cmd, out, code }], one entry per command that is shown. */
export async function demo(card, i = 0) {
  const x = card.examples[i], b = await spare(card), read = b.io.readCommand.bind(b.io), codes = []; if (x.pre) await b.run(...list(x.pre));
  b.io.text = ""; b.io.readCommand = async () => { const line = await read(); if (line !== null) { b.io.text += `${b.io.text && !b.io.text.endsWith("\n") ? "\n" : ""}${MARK}${line}\n`; codes.push(null); } return line; };
  const { after } = b.con.hooks; b.con.hooks.after = async r => { codes[codes.length - 1] = r.code; await after?.(r); };
  await b.run(...list(x.first), ...list(x.look), x.cmd, ...list(x.feed), ...list(x.then), ...list(x.look));
  return b.io.text.replace(/(?:^|\n)logout\n$/, "\n").split(MARK).slice(1).map((t, k) => { const at = t.indexOf("\n"); return { cmd: t.slice(0, at), out: t.slice(at + 1).replace(/\n+$/, ""), code: codes[k] }; });
}

/** The first lines of an output, and how many more there are. */
export function brief(out, max = 8) { const L = out.split("\n"); return L.length <= max + 1 ? { lines: L, more: 0 } : { lines: L.slice(0, max), more: L.length - max }; }
