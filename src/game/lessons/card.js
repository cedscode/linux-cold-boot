/**
 * One card of the command book.
 *
 *   card(id, name, what, parts, examples, more)
 *
 * id        the id of the recall prompt for this command, or a name of its own.
 * what      one plain sentence: what it does.
 * parts     the command piece by piece: [piece, what it means]. A 1 at the end glues a piece to the one before it.
 * examples  [command, what you see, { pre, first, look, then, feed, code }]. They run on a spare machine, see demo.js.
 *             pre    typed before, not shown
 *             first  shown before          then  shown after          look  shown before and after
 *             feed   what the command is told when it asks something, or the keys in an editor: { edit, say }
 *             say    the keys as the player reads them, when feed is a list
 *             code   its exit code, if that is not 0. fails, quiet: a command around it may end with an error
 * more      care   one thing to keep in mind
 *           find   other words somebody might look for
 *           list   the parts are keys or lines of their own, not one command
 *           file   the text of a file, and the parts explain its lines
 *           open   the command that opens this file
 *           setup  prepares the spare machine. on: borrow the machine of this recall prompt
 */
export const card = (id, name, what, parts, examples, more = {}) => ({ id, name, what, parts, examples: examples.map(([cmd, says, o]) => ({ cmd, says, ...o })), ...more });

/** Words in capitals that the reader has to fill in. */
export const BLANKS = /\b(?:ADDRESS|CARD|COMMAND|DAYS|DEVICE|DISK|FILE|FOLDER|GROUP|HOST|ID|LINE|NAME|NEW|NUMBER|OLD|PACKAGE|PID|POOL|PORT|SERVICE|SHELL|SIZE|SWITCH|TARGET|TEXT|TIME|TYPE|URL|USER|WORD)\b/g;
/** The whole command as one line. */
export const pattern = c => c.parts.map(([piece, , glued], i) => (i && !glued ? " " : "") + piece).join("");
