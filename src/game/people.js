/** Questions about sudo rights, for mission checks. */
import { here, maySudo, rulesFor, sudoFiles } from "../sim/sudoers.js";

import { PLAYER } from "./config.js";

/** May this user run exactly this command line as root? */
export const canRun = (sys, user, line) => { const [bin, ...args] = line.split(" "); return !!sys.user(user) && maySudo(sys, user, bin, args, "root").ok; };
/** What the sudo rules give this user, beyond the one command that was asked for: -> { more: a command that is too much, all: the rule is for others as well }. */
export const extra = (sys, user, line) => { const R = rulesFor(sys, user), own = [user, `%${user}`, `#${sys.user(user)?.uid}`]; return { more: R.flatMap(r => r.cmds).find(c => c[0] !== "!" && c.replace(/^\/bin\//, "/usr/bin/").replace(/\s+/g, " ") !== line), all: R.some(r => !own.includes(r.who)) }; };
/** Can the player still become root? */
export const hasSudo = sys => { const b = sys.vfs.get("/usr/bin/sudo"), f = sys.vfs.get("/etc/sudoers"); return b?.u === 0 && !!(b.m & 0o4000) && !!f && !(f.m & 0o022) && canRun(sys, PLAYER, "/bin/bash"); };
/** Is there a sudo rule for this person that is meant for another machine? */
export const elsewhere = (sys, user) => sudoFiles(sys).files.flatMap(f => f.rules).some(r => r.who === user && !here(sys, r.on));
export const sudoErrors = sys => sudoFiles(sys).files.flatMap(f => f.errs);
