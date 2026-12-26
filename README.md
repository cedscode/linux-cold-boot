# Cold Boot

You are the only sysadmin wintering at Kernel Point, an Antarctic station. The crew brings you problems, and you solve them by typing real Linux commands. Every command is explained before you need it.

The server is simulated in the browser. Nothing you type there touches your own computer.

## Start

```powershell
npm run dev
```

It opens at http://localhost:5178. Ctrl+C in the terminal stops it.

On a fresh copy of the folder, run `npm install` once first.

## What is in it

- **11 pods, 54 missions, 11 bosses.** Files and vim, text tools, users and sudo, permissions, processes and services, packages, storage, networking and firewall, SELinux and SSH, scripts and cron, and one long night with everything at once. About 10 hours in total, around ten minutes per mission.
- **Commands.** 298 of them, each with a short explanation: what it does, what every piece of it means, and an example with its real output. They start locked, and every step you finish unlocks the ones it used. You can search them by name or by what they are for ("copy a folder", "disk full").
- **Rounds.** A finished mission comes back after 3 days, a boss after 7, this time without explanations. When a round goes well, the next break gets longer. When you needed a lot of help, it comes back in 2 days.
- **Night shift.** 28 broken machines. Nobody tells you what is wrong. The shift ends when every lamp is green, also after a reboot.
- **Huddle.** 156 short questions, six at a time, about a minute. A command you used comes back two days later. If you still know it, it counts as known. If you forgot it, its explanation opens right there.
- **Field notes.** Five lines after each mission, ready to copy into your notes.

The machine behaves like RHEL 9 (here it is called Polar Linux 9.6). The notes say where Debian and Ubuntu differ.

## While you play

- **Any way that works counts.** The game looks at the machine, not at which command you typed.
- **Breaking something else does not count.** If a file, an account or a service got lost on the way, Dash names it. Repair it, or press Rewind.
- **Forgot a command?** F2 opens the command book next to the terminal. The first time you play a mission, looking something up is free. In a round from memory it counts as help.
- **What does this word do?** While you type, the panel under the prompt explains every word: the command, each option, each file. An unfinished word shows what it can become, except in rounds from memory, in boss fights and in the night shift.
- **Stuck?** F1 asks Dash, the penguin. The help comes in four levels: a question, the tool, the option, the answer.
- **Not in the mood for a round?** "Something new" on the station takes you to the next mission instead. The round waits until tomorrow.
- **You know most of it already?** Settings, "Explain new commands first", off. Or go straight for the boss of a pod: beating it finishes the whole pod.
- **The terminal looks frozen?** Ctrl+C stops a running command. `q` leaves a page. Esc, then `:q!`, leaves vim.

Rewind puts the machine back to the start of the step. In the Huddle it is called "Fresh machine", in the night shift "Start the night over".

## Your progress

It is saved in `progress.json` in this folder, with a second copy in the browser. To begin again from zero: Settings, then "Start over".

`npm run report` prints where you stand: what is finished and unlocked, which commands you still knew two days later, how your rounds from memory went, and what to look at again. It only reads the save file. The same numbers are on the Notion page "Linux Administration Skill".

`npm run status` says in a few lines whether you are comfortable: the four core topics (marked "core") have to be known, which means finished and still right two days later. The other topics are a bonus.

`npm run check` updates a study page in small steps: it remembers what the page said last time (`page.json`, only on your computer) and prints just the lines that changed.

The home screen has practice for today and for this week. The game picks it from what needed hints or was looked up. `npm run coach` prints the weak spots in a few lines, and `npm run coach -- set` reads a plan with a note, commands to focus on and extra tasks (`plan.json`, only on your computer). The format is at the top of `coach.js`.

Your name on the server is `PLAYER` in `src/game/config.js`.

## Folders

| Folder | What it holds |
|---|---|
| `src/sim` | The simulated machine: shell, files, users, services, disks, network, commands |
| `src/game` | Missions, checks, hints, rounds, Huddle, night shift, progress, report |
| `src/game/lessons` | The command cards, one file per pod |
| `src/term` | The terminal itself |
| `src/art` | Pixel art, drawn by code |
| `src/components`, `src/views` | The screens (React) |
| `test` | Tests |

## Add a mission

Missions live in `src/game/missions/`, one file per pod. Add an entry to the `missions` list of a pod. A step looks like this:

```js
S("What should be true afterwards.",
  ["A question.", "The tool.", "The exact command."],
  "the command that solves it",
  "One sentence on why it matters.",
  p => p.has("some/file"),            // looks at the machine, not at what was typed
  {
    alt: ["another command that must count"],
    near: p => p.has("other/file") && "What to say when it is almost right."
  })
```

Then give it its explanations in the file with the same name in `src/game/lessons/`. A mission needs at least one new command, and every step names the cards it uses:

```js
a7: {
  cards: [
    card("tac", "tac", "Prints a file backwards, the last line first.",
      [["tac", "cat, backwards"], ["FILE", "which file"]],                     // the command piece by piece
      [["tac /srv/station/README.txt", "The same five lines, upside down."]],  // examples: they really run
      { care: "The file itself stays as it is.", find: "reverse order newest first" })
  ],
  steps: ["tac", "tac head"]                                   // the cards for step 1 and for step 2
}
```

`src/game/lessons/card.js` lists every field. Words in capitals, such as `FILE`, are what the player has to fill in.

Two more fields of a step, for the rare case:

- `free: ["file /tmp/old"]` names what this step may take away. Anything else that goes missing stops the step.
- `gone: 3` says that step 3 takes away what this step asks about. Whoever did step 3 first gets this one as well.

Then run the tests. They play every mission with its own solution, run every example, and fail if a step cannot be won or has no explanation.

## Add a command

1. Write the function in one of the files in `src/sim/commands/`.
2. Give it a manual page in `src/sim/manual.js`. That also puts the program on the disk.
3. List the real options you leave out in `src/sim/real.js`. The machine then says that it does not have them, instead of calling a real option invalid.

A real tool that is missing altogether gets a sentence in `src/game/notfound.js`.

## Tests

```powershell
npm test
```

All of them take about a minute and a half. Only one pod (the letter is the first one of the mission id):

```powershell
$env:ONLY = "g"; node --test test/missions.test.js; $env:ONLY = $null
```

`test/answers.json` lists answers that must count and wrong ones that must not, per step and per recall prompt. If the game ever judges you unfairly, add your line there first.

## What the machine cannot do

- It runs shell scripts, not Python or Perl.
- Not every option of every tool is there. A missing one says so by name.
- Commands after a `sleep` in a background job never run.
