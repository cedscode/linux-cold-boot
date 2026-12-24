/** Every simulated command, keyed by the program name stored in the file that runs it. */
import { BUILTINS, kill, test, testBinary, testUnary } from "./builtins.js";
import text from "./text.js";
import { awk } from "./awk.js";
import disks from "./disks.js";
import files from "./files.js";
import misc, { warp } from "./misc.js";
import network from "./network.js";
import packages from "./packages.js";
import perms from "./perms.js";
import procs from "./procs.js";
import remote from "./remote.js";
import security from "./security.js";
import { sed } from "./sed.js";
import services from "./services.js";
import small from "./small.js";
import users from "./users.js";
import { MAN, helpText } from "../manual.js";
import { connect, lookup } from "../net.js";
import { syncDev } from "../storage.js";

BUILTINS.warp = warp;
export const COMMANDS = {
  ...files, ...text, ...small, ...perms, ...users, ...procs, ...services, ...packages, ...disks, ...network, ...remote, ...security, ...misc,
  sed, awk, gawk: awk, kill, test, "[": test, true: () => 0, false: () => 1, pwd: BUILTINS.pwd, echo: BUILTINS.echo, printf: BUILTINS.printf
};
export const registry = { BUILTINS, COMMANDS, help: n => MAN[n] ? helpText(n) : null, testUnary, testBinary, lookup, connect, syncDev };
