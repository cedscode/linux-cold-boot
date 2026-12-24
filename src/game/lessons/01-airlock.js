import { card } from "./card.js";

const bench = k => ["a.tmp", "b.tmp", "c.tmp", "lamp.txt", "plan.txt"].forEach(f => k.file(`bench/${f}`, "x\n"));
const F = "FOLDER", HERE = "which folder. Leave it out for the one you are in";

export default {
  a1: {
    cards: [
      card("ls", "ls", "Lists what is in a folder.", [["ls", "list"], [F, HERE]], [["ls /srv/station", "Looks into another folder without going there."]], { care: "Blue names are folders, plain ones are files.", find: "show files directory dir contents" }),
      card("cat", "cat", "Prints a whole file on the screen.", [["cat", "print it"], ["FILE", "which file"]], [["cat /srv/station/README.txt", "Five lines, straight to the screen."]], { care: "For long files take `less FILE`: arrow keys move, q leaves.", find: "read show open text file view" }),
      card("ls-a", "ls -a", "Lists a folder with its hidden files.", [["ls", "list"], ["-a", "all: also the names that start with a dot"], [F, HERE]], [["ls -a /etc/skel", "This is what every new user gets in their home folder. Without `-a` it looks empty."]], { care: "`.` is this folder and `..` is the one above. They are always in the list.", find: "show hidden dot files secret all invisible" }),
      card("ls-lah", "ls -lah", "Lists everything with its details: rights, owner, size and date.", [["ls", "list"], ["-l", "long: one line for each file"], ["a", "all: hidden ones too", 1], ["h", "human: 4.0K instead of 4096", 1], [F, HERE]], [["ls -lah /srv/station/docs", "From left to right: rights, links, owner, group, size, last change, name."]], { care: "The order of the letters does not matter. `-hal` works too.", find: "details size owner date permissions long" })
    ],
    steps: ["ls", "cat", "ls-a", "cat", "ls-lah"]
  },
  a2: {
    cards: [
      card("pwd", "pwd", "Prints the folder you are in.", [["pwd", "print working directory"]], [["pwd", "The full path, from the top of the system.", { first: "cd /usr/local/bin" }]], { find: "where am i current folder path directory" }),
      card("cd", "cd", "Goes to another folder.", [["cd", "change directory"], [F, "where to. With a / in front it counts from the top of the system, without one from where you are"]], [["cd /etc/ssh", "With a / in front: this works from anywhere.", { then: "pwd" }], ["cd ssh", "No / in front: this only works because you are in /etc.", { first: "cd /etc", then: "pwd" }]], { care: "No answer means that it worked.", find: "change directory go to enter folder open" }),
      card("cd-up", "cd ..", "Goes up one folder.", [["cd", "go"], ["..", "the folder above this one"]], [["cd ..", "From bin up to local.", { first: "cd /usr/local/bin", then: "pwd" }], ["cd ../..", "Two up at once.", { first: "cd /usr/local/bin", then: "pwd" }]], { care: "There is a space after cd. `cd..` is not a command.", find: "parent folder up back above" }),
      card("cd-home", "cd ~", "Takes you home, from anywhere.", [["cd", "go. With nothing behind it: home"], ["~", "short for your home folder. After cd you can leave it out"]], [["cd ~", "Home again.", { first: "cd /var/log", then: "pwd" }], ["ls ~", "The `~` works in every command, not only in cd.", { first: "cd /var/log" }]], { care: "`~zoe` is the home folder of zoe.", find: "home folder tilde go home" }),
      card("cd-back", "cd -", "Jumps back to the folder you were in before.", [["cd", "go"], ["-", "the folder you came from"]], [["cd -", "It also prints where you landed. Type it again and you are back in /var/log.", { first: ["cd /etc/ssh", "cd /var/log"] }]], { find: "previous last folder return toggle" })
    ],
    steps: ["pwd", "cd", "cd", "cd-up", "cd-home", "cd-back"]
  },
  a3: {
    cards: [
      card("mkdir-p", "mkdir -p", "Makes a folder, and every missing folder on the way to it.", [["mkdir", "make directory"], ["-p", "parents: make the folders above it too"], [F, "the path you want to have"]], [["mkdir -p tools/hand/small", "Three new folders from one line.", { then: "ls -R tools" }]], { care: "Without `-p` it stops as soon as one on the way is missing.", find: "create new folder directory make" }),
      card("cp", "cp", "Copies a file.", [["cp", "copy"], ["FILE", "what"], [F, "where to. A new file name works here as well"]], [["cp welcome.txt backup/", "The original stays where it is.", { then: "ls backup" }]], { setup: k => k.dir("backup"), care: "A file with the same name is replaced without a question. `cp -i` asks first. A whole folder needs `cp -r`.", find: "copy duplicate backup file folder" }),
      card("mv", "mv", "Moves a file, or gives it a new name.", [["mv", "move"], ["OLD", "the file as it is now"], ["NEW", "a folder, and it goes there. A name, and it is called that from now on"]], [["mv plan.txt desk/", "desk is a folder, so the file moves into it.", { look: "ls . desk" }], ["mv plan.txt plan-june.txt", "There is no folder with that name, so this is a new name for the file.", { look: "ls" }]], { setup: k => { k.dir("desk"); k.file("plan.txt", "sleep\n"); }, care: "If a file with the new name exists, it is replaced without a question.", find: "move rename file" }),
      card("rm", "rm", "Deletes files.", [["rm", "remove, for good"], ["FILE", "one name, several names, or a pattern with a star in it"]], [["rm bench/lamp.txt", "One file less. Nobody asked you anything.", { look: "ls bench" }]], { setup: bench, care: "There is no trash can on the command line. What is gone is gone.", find: "delete remove erase file" }),
      card("glob", "*", "Stands for any text in a file name.", [["COMMAND", "`ls`, `cp`, `mv`, `rm`, any command that takes files"], ["*", "any text at all"], [".TYPE", "and then this ending", 1]], [["ls bench/*.tmp", "Only the names that end in .tmp. This is how you test a pattern."], ["rm bench/*.tmp", "The same pattern again, this time for real.", { look: "ls bench" }]], { setup: bench, care: "The shell puts in the names before the command starts. So `ls` with the same pattern shows you what `rm` would delete.", find: "wildcard star pattern many files all delete several" }),
      card("rm-r", "rm -r", "Deletes a folder and everything in it.", [["rm", "remove, for good"], ["-r", "recursive: the folder, what is in it, and what is in that"], [F, "which one"]], [["rm -r attic", "The folder and both files are gone. Nobody asked you anything.", { look: "ls" }]], { setup: k => { k.file("attic/box/hat.txt", "x\n"); k.file("attic/lamp.txt", "x\n"); }, care: "No undo. Look for a stray space before you press Enter: `rm -r old *` deletes old, and then everything else.", find: "delete remove folder directory erase recursive" })
    ],
    steps: ["mkdir-p", "cp", "mv", "mv", "rm glob", "rm-r"]
  },
  a4: {
    cards: [
      card("wc-l", "wc -l", "Counts the lines of a file.", [["wc", "word count"], ["-l", "lines only"], ["FILE", "which file"]], [["wc -l /srv/station/generator/fuel.csv", "The number, then the name."]], { find: "count lines number how many length" }),
      card("head", "head -n", "Shows the first lines of a file.", [["head", "the top of it"], ["-n NUMBER", "this many lines. Without it you get 10"], ["FILE", "which file"]], [["head -n 3 /srv/station/kitchen/inventory.csv", "Enough to see what kind of file it is."]], { find: "first top begin start lines" }),
      card("tail", "tail -n", "Shows the last lines of a file.", [["tail", "the end of it"], ["-n NUMBER", "this many lines. Without it you get 10"], ["FILE", "which file"]], [["tail -n 2 /srv/station/generator/fuel.csv", "The two latest days."]], { care: "Logs grow at the bottom. The last lines are the news.", find: "last end bottom lines log newest" }),
      card("pipe", "|", "Hands what one command prints to the next command.", [["COMMAND", "runs first. You do not see what it prints"], ["|", "the pipe: pass it on"], ["COMMAND", "works on what came through"]], [["ls /etc/ssh | wc -l", "`ls` lists, `wc` counts. Neither knows about the other."], ["head -n 5 /etc/passwd | tail -n 1", "The first five lines, and of those the last one: that is line 5."]], { care: "You can build longer chains, one pipe after the other.", find: "pipe combine connect chain filter middle lines" }),
      card("tail-f", "tail -f", "Shows the end of a file, then every new line as it arrives.", [["tail", "the end of it"], ["-f", "follow: stay and wait for more"], ["FILE", "which file"]], [["tail -f /srv/station/radio/calls.log", "It does not give the prompt back until you press Ctrl+C.", { feed: { press: "INT", say: "Ctrl+C" }, code: 130 }]], { setup: k => k.file("/srv/station/radio/calls.log", "02:10 call from outpost\n02:12 call from outpost\n02:14 wrong number\n"), care: "Ctrl+C ends the watching. The log does not notice.", find: "follow live watch log monitor stream" })
    ],
    steps: ["wc-l", "head", "tail", "pipe", "tail-f"]
  },
  a5: {
    cards: [
      card("man", "man", "Opens the manual of a command.", [["man", "manual"], ["COMMAND", "the one you want to know about"]], [["man pwd", "What it does first, then the options."]], { care: "Inside: arrow keys move, / searches, n goes to the next hit, q leaves.", find: "manual help documentation options" }),
      card("ls-lt", "ls -lt", "Lists a folder, the latest change on top.", [["ls", "list"], ["-l", "long: with the dates"], ["t", "time: newest first", 1], [F, HERE]], [["ls -lt /usr/share", "The date of the last change stands in front of the name."]], { care: "`ls -ltr` turns it around: the newest is at the bottom, right above your prompt.", find: "newest latest recent changed modified date sort time" }),
      card("man-k", "man -k", "Finds a command when you only know what it is for.", [["man", "manual"], ["-k", "keyword: search the short descriptions"], ["WORD", "what it should be about"]], [["man -k compress", "The name, the chapter of the manual, and one line about it."]], { care: "`apropos WORD` is the same thing.", find: "search find command forgot name apropos keyword" }),
      card("which", "which", "Shows which file runs when you type a command.", [["which", "which one is it?"], ["COMMAND", "the name you would type"]], [["which vim", "Commands are files, and most of them live in /usr/bin."]], { care: "Some commands are built into the shell and have no file. `type cd` tells you so.", find: "where is command path location program" }),
      card("file", "file", "Says what a file really contains.", [["file", "what is it?"], ["FILE", "which one"]], [["file photo.jpg", "Somebody gave a text file the wrong name. `file` looks inside."]], { setup: k => k.file("photo.jpg", "this is not a photo\n"), find: "type kind content format binary text what is" })
    ],
    steps: ["man", "ls-lt", "man-k", "which", "file"]
  },
  a6: {
    cards: [
      card("vim-quit", "vim :q", "Opens a file in vim, and gets you out again.", [["vim FILE", "open the file. You can look around, typing does not write text yet"], ["Escape", "back to normal, wherever you are"], [":q", "then Enter: quit"], [":q!", "then Enter: quit, and throw away what you changed"]], [], { list: true, care: "Something is strange? Escape, then `:q!`. Nothing has happened to the file.", find: "exit leave quit stuck editor vi close" }),
      card("vim-edit", "vim :wq", "Changes a word in a file, and saves it.", [["vim FILE", "open the file"], ["arrow keys", "go to the first letter of the word"], ["cw", "change word: it disappears, and you can type"], ["Escape", "you are done typing"], [":wq", "then Enter: write the file and quit"]], [["vim sign.txt", "The cursor stands on the l of left. Then `cw`, right, Escape, `:wq`.", { look: "cat sign.txt", feed: { edit: t => t.replace("left", "right"), say: "cw  right  Escape  :wq  Enter" } }]], { list: true, setup: k => k.file("sign.txt", "turn left at the generator\n"), care: "Letters are commands until you press something like `cw` or `i`. Escape takes you back to commands.", find: "edit change text save write editor vi insert replace word" }),
      card("vim-dd", "vim dd", "Deletes a line in vim.", [["dd", "delete the line you are on"], ["3dd", "delete three lines"], ["u", "undo, if that was the wrong one"], [":wq", "then Enter: write the file and quit"]], [["vim doors.txt", "One key press down to the second line, then `dd`.", { look: "cat doors.txt", feed: { edit: t => t.replace("hatch\n", ""), say: "down  dd  :wq  Enter" } }]], { list: true, setup: k => k.file("doors.txt", "airlock\nhatch\nhangar\n"), care: "The line is not lost yet: `p` puts it back in below the cursor.", find: "delete remove cut line editor vi undo" }),
      card("vim-o", "vim o", "Adds a new line in vim.", [["G", "go to the last line"], ["o", "open a new line below, and start typing"], ["Escape", "you are done typing"], [":wq", "then Enter: write the file and quit"]], [["vim doors.txt", "A new line at the very end.", { look: "cat doors.txt", feed: { edit: t => t + "kitchen\n", say: "G  o  kitchen  Escape  :wq  Enter" } }]], { list: true, setup: k => k.file("doors.txt", "airlock\nhangar\n"), care: "A capital `O` opens the line above. `gg` goes to the top.", find: "add insert append new line editor vi end" })
    ],
    steps: ["vim-quit", "vim-edit", "vim-dd", "vim-o"]
  },
  "a-boss": {
    cards: [
      card("find-hidden", "find -name '.*'", "Finds hidden files, however deep they are.", [["find", "search"], [F, "where to start. It looks into every folder below"], ["-name", "the name has to look like this"], ["'.*'", "a dot, then anything. In quotes, so that find gets the star and not the shell"]], [["find /etc/skel -name '.*'", "One path per line, ready to be used in the next command."]], { care: "`ls -aR FOLDER` shows the same place as lists, one folder after the other.", find: "search hidden dot files deep recursive locate" }),
      card("mv-many", "mv A B FOLDER", "Moves several files into one folder.", [["mv", "move"], ["FILE FILE", "as many as you like, with a space between them"], [F, "the last name is where they go. It has to exist already"]], [["mv red.txt blue.txt box/", "Both are in the box now.", { look: "ls . box" }]], { setup: k => { k.dir("box"); k.file("red.txt", "x\n"); k.file("blue.txt", "x\n"); }, care: "`cp` works the same way.", find: "move several many files at once collect" })
    ],
    steps: ["find-hidden cat", "rm glob", "mv-many mkdir-p", "tail", "mv vim-edit"]
  }
};
