/**
 * The in-game manual. One entry per simulated command.
 *   @name package dir section      dir: bin | sbin | builtin
 *   one-line description
 *   synopsis
 *   option|what it does
 *   > example
 *   ~ note
 * It feeds man, --help, apropos, rpm -qf and tab completion, so each fact lives in one place.
 */
const RAW = String.raw`
@ls coreutils bin 1
list directory contents
ls [OPTION]... [FILE]...
-a, --all|show everything, including names starting with a dot
-A|like -a but without . and ..
-l|long format: type and permissions, links, owner, group, size, time, name
-h|with -l, print sizes like 1K 234M 2G
-t|sort by modification time, newest first
-S|sort by file size, largest first
-r|reverse the order while sorting
-R|list subdirectories recursively
-d|list directories themselves, not their contents
-i|print the inode number of each file
-n|like -l, but numeric user and group IDs
-1|one file per line
-X|sort by extension
-v|sort version numbers inside names the natural way
--full-time|like -l, with the exact time
--group-directories-first|folders before files
-F|append a type indicator (/ directory, * executable, @ link)
-Z|print the SELinux context
> ls -lah /var/log
> ls -ltr
@cat coreutils bin 1
concatenate files and print them
cat [OPTION]... [FILE]...
-n|number all output lines
-A|show tabs as ^I and line ends as $
> cat /etc/hostname
@tac coreutils bin 1
print files with the last line first
tac [FILE]...
@pwd coreutils builtin 1
print the name of the current directory
pwd [-LP]
-P|resolve symbolic links to the real path
@cd bash builtin 1
change the current directory
cd [DIR]
-|go back to the previous directory
~ With no argument, cd goes to your home directory. ".." is the parent directory.
> cd /var/log
> cd -
@mkdir coreutils bin 1
make directories
mkdir [OPTION]... DIRECTORY...
-p, --parents|make parent directories as needed, no error if they exist
-m MODE|set the permission mode, like chmod
-v|print a message for each directory
> mkdir -p parts/2026/june
@rmdir coreutils bin 1
remove empty directories
rmdir [OPTION]... DIRECTORY...
-p|remove the parents too if they become empty
@touch coreutils bin 1
create empty files or update file times
touch [OPTION]... FILE...
-c|do not create files
-d STRING|use this time instead of now
@cp coreutils bin 1
copy files and directories
cp [OPTION]... SOURCE... DEST
-r, -R|copy directories recursively
-a, --archive|recursive, and keep owner, mode, times, links and SELinux context
-p|preserve mode, ownership and timestamps
-i|ask before overwriting
-n|never overwrite
-v|explain what is being done
> cp -a /etc/httpd /root/httpd.bak
@install coreutils bin 1
copy files and set their mode and owner
install [OPTION]... SOURCE... DEST
-m MODE|permissions of the copy, 755 by default
-o OWNER|owner of the copy
-g GROUP|group of the copy
-d|create directories instead
> install -m 755 report.sh /usr/local/bin/report
@mv coreutils bin 1
move or rename files
mv [OPTION]... SOURCE... DEST
-i|ask before overwriting
-n|never overwrite
-v|explain what is being done
~ mv keeps the old SELinux label. cp gives the copy the label of its new directory.
@rm coreutils bin 1
remove files or directories
rm [OPTION]... FILE...
-r, -R|remove directories and their contents recursively
-f|ignore missing files, never ask
-i|ask before every removal
-v|explain what is being done
~ There is no undo and no trash. Run ls with the same pattern first.
@ln coreutils bin 1
make links between files
ln [OPTION]... TARGET LINK_NAME
-s|make a symbolic link instead of a hard link
-f|remove an existing destination
> ln -s /opt/app/current/app.conf /etc/app.conf
@readlink coreutils bin 1
print where a symbolic link points
readlink [OPTION]... FILE...
-f|follow every link and print the final absolute path
@realpath coreutils bin 1
print the resolved absolute path
realpath FILE...
@basename coreutils bin 1
strip directory and suffix from a file name
basename NAME [SUFFIX]
@dirname coreutils bin 1
strip the last component from a file name
dirname NAME...
@stat coreutils bin 1
show file status: size, inode, mode, owner, times
stat [OPTION]... FILE...
-c FORMAT|use a format: %a octal mode, %A mode, %U owner, %G group, %s size, %n name, %i inode
> stat -c '%a %U:%G %n' /etc/shadow
@file file bin 1
work out what kind of file something is
file FILE...
@tree tree bin 1
list directory contents as a tree
tree [OPTION]... [DIRECTORY]
-L N|go at most N levels deep
-d|directories only
-a|include hidden files
@find findutils bin 1
search for files in a directory tree
find [PATH...] [EXPRESSION]
-name PATTERN|name matches a shell pattern (quote it)
-iname PATTERN|same, ignoring case
-type f|d|l|only files, directories or links
-size +100M|larger than 100 MiB (-size -10k for smaller)
-mtime -1|changed in the last 24 hours (+30 means more than 30 days ago)
-mmin -60|changed in the last 60 minutes
-user NAME|owned by NAME (-group, -nouser, -nogroup too)
-perm -4000|has the SUID bit (-perm -0002 is world-writable)
-maxdepth N|go at most N levels down
-newer FILE|modified more recently than FILE
-empty|empty files or directories
-exec CMD {} \;|run CMD on each match ({} + passes many at once)
-delete|delete each match
> find /var/log -type f -size +50M
> find / -perm -4000 -type f 2>/dev/null
@which which bin 1
show the full path of a command
which COMMAND...
@whereis util-linux bin 1
locate the binary and manual page for a command
whereis COMMAND...
@type bash builtin 1
show how the shell would interpret a name
type NAME...
-a|show every match in PATH
@du coreutils bin 1
estimate file space usage
du [OPTION]... [FILE]...
-s|only a total for each argument
-h|print sizes like 1K 234M 2G
-a|show files too, not just directories
-x|stay on one filesystem
-d N|show directories down to N levels
-c|produce a grand total
-t SIZE|only what is at least this big
--exclude=PATTERN|leave these out
> du -xh -d1 / | sort -h
@df coreutils bin 1
report filesystem disk space usage
df [OPTION]... [FILE]...
-h|print sizes like 1K 234M 2G
-T|print the filesystem type
-i|show inodes instead of blocks
-x TYPE|leave out this type, such as tmpfs
--total|add a line with the sum
--output=LIST|only these columns, such as source,pcent
> df --output=pcent /
> df -h /var
@dd coreutils bin 1
convert and copy a file, block by block
dd if=INPUT of=OUTPUT bs=SIZE count=N
> dd if=/dev/zero of=/swapfile bs=1M count=512
~ dd overwrites its output without asking. Check of= twice.
@tee coreutils bin 1
copy standard input to files and also to the screen
tee [OPTION]... FILE...
-a|append instead of overwriting
> echo "10.40.0.20 outpost" | sudo tee -a /etc/hosts
@truncate coreutils bin 1
shrink or extend a file to a given size
truncate -s SIZE FILE...
-s SIZE|set the size, for example 0 or 10M
> truncate -s 0 /var/log/big.log
@sha256sum coreutils bin 1
print or check SHA-256 checksums
sha256sum [OPTION]... [FILE]...
-c|read checksums from a file and check them
@diff diffutils bin 1
compare files line by line
diff [OPTION]... FILE1 FILE2
-u|unified format, the kind used in patches
-q|only say whether they differ
-r|compare directories recursively
-s|say so when two files are identical
@head coreutils bin 1
print the first part of files
head [OPTION]... [FILE]...
-n N|print the first N lines (default 10)
-c N|print the first N bytes
@tail coreutils bin 1
print the last part of files
tail [OPTION]... [FILE]...
-n N|print the last N lines (default 10); +N starts at line N
-f|keep watching and print new lines as they arrive
-c N|print the last N bytes
> tail -f /var/log/messages
@less less bin 1
view a file one screen at a time
less FILE
/PATTERN|search forward, then n for the next match
G|jump to the end (g for the start)
q|quit
@more util-linux bin 1
view a file one screen at a time
more FILE
@wc coreutils bin 1
count lines, words and bytes
wc [OPTION]... [FILE]...
-l|count lines
-w|count words
-c|count bytes
> grep -c ERROR app.log    # same idea, one step
@grep grep bin 1
print lines that match a pattern
grep [OPTION]... PATTERN [FILE]...
-i|ignore case
-v|print lines that do NOT match
-r|search directories recursively
-n|show line numbers
-c|count matching lines
-l|print only the names of files that match
-o|print only the matching part
-w|match whole words
-E|extended regular expressions: a|b, x+, (group)
-F|treat the pattern as plain text
-A N|also print N lines after each match (-B before, -C both)
-q|say nothing, just set the exit status
> grep -ri 'permitroot' /etc/ssh
@egrep grep bin 1
grep with extended regular expressions (same as grep -E)
egrep PATTERN [FILE]...
@fgrep grep bin 1
search for plain text, not for a pattern (same as grep -F)
fgrep TEXT [FILE]...
@sort coreutils bin 1
sort lines of text
sort [OPTION]... [FILE]...
-n|compare as numbers
-r|reverse the result
-h|compare sizes like 2K and 1G
-u|drop duplicate lines
-k N|sort by column N
-t C|use C as the column separator
> du -sh * | sort -rh | head
@uniq coreutils bin 1
collapse repeated neighbouring lines
uniq [OPTION]... [INPUT]
-c|prefix lines with the number of times they occur
-d|only print duplicated lines
-u|only print unique lines
~ uniq only sees neighbours, so sort first: sort | uniq -c | sort -rn
@cut coreutils bin 1
remove sections from each line
cut OPTION... [FILE]...
-d C|use C as the delimiter instead of TAB
-f LIST|select these fields, like 1 or 1,3 or 2-
-c LIST|select these characters
> cut -d: -f1 /etc/passwd
@tr coreutils bin 1
translate or delete characters
tr [OPTION]... SET1 [SET2]
-d|delete the characters in SET1
-s|squeeze repeats into one
> tr 'a-z' 'A-Z' < file
@sed sed bin 1
stream editor for filtering and changing text
sed [OPTION]... SCRIPT [FILE]...
s/old/new/g|replace every match on each line
-i|edit the file in place (-i.bak keeps a backup)
-n '5,10p'|print only lines 5 to 10
/pattern/d|delete matching lines
-E|extended regular expressions
> sed -i 's/^#Port 22/Port 2222/' /etc/ssh/sshd_config
@awk gawk bin 1
pattern scanning and text processing
awk [-F SEP] 'PATTERN { ACTION }' [FILE]...
-F C|use C as the field separator
$1, $2, $NF|first field, second field, last field
NR, NF|current line number, number of fields
BEGIN / END|run before the first line / after the last line
> awk -F: '$3 >= 1000 {print $1}' /etc/passwd
> awk '{sum += $5} END {print sum}' sizes.txt
@xargs findutils bin 1
build and run commands from standard input
xargs [OPTION]... [COMMAND [ARGS]...]
-n N|use at most N arguments per command
-I {}|replace {} with each input line
-0|input items end with a null, pairs with find -print0
> find . -name '*.tmp' -print0 | xargs -0 rm
@echo coreutils builtin 1
display a line of text
echo [OPTION]... [STRING]...
-n|do not output the trailing newline
-e|interpret escapes like \n and \t
@printf coreutils builtin 1
format and print data
printf FORMAT [ARGUMENT]...
> printf '%-10s %5d\n' fuel 42
@seq coreutils bin 1
print a sequence of numbers
seq [FIRST [STEP]] LAST
@nl coreutils bin 1
number lines of files
nl [FILE]...
@rev util-linux bin 1
reverse each line character by character
rev [FILE]...
@paste coreutils bin 1
merge lines of files side by side
paste [OPTION]... [FILE]...
-d C|use C instead of TAB
-s|paste one file at a time, on one line
@column util-linux bin 1
line text up in columns
column [OPTION]... [FILE]...
-t|make a table
-s C|input columns are separated by C
@strings binutils bin 1
print the readable text inside a binary file
strings FILE
@tar tar bin 1
an archiving utility
tar [OPTION]... -f ARCHIVE [FILE]...
-c|create an archive
-x|extract from an archive
-t|list the contents of an archive
-f FILE|use this archive file (put it last in the group)
-z|gzip (.tar.gz); -j is bzip2, -J is xz
-v|list files as they are processed
-C DIR|change to DIR first
-p|keep permissions when extracting
> tar -czf etc-backup.tar.gz /etc
> tar -xzf etc-backup.tar.gz -C /tmp/restore
~ Create, eXtract, lisT. File always comes last.
@gzip gzip bin 1
compress files
gzip [OPTION]... FILE...
-d|decompress
-k|keep the original file
-c|write to the output and leave the file alone
-l|show the size before and after
@gunzip gzip bin 1
decompress .gz files
gunzip [OPTION]... FILE...
-k|keep the .gz file
@zless gzip bin 1
read compressed files page by page
zless FILE...
@zcat gzip bin 1
print a compressed file without unpacking it
zcat FILE...
@bzip2 bzip2 bin 1
compress files, smaller and slower than gzip
bzip2 [OPTION]... FILE...
-d|decompress
-k|keep the original file
-c|write to the output and leave the file alone
@bunzip2 bzip2 bin 1
decompress .bz2 files
bunzip2 [OPTION]... FILE...
@bzcat bzip2 bin 1
print a .bz2 file without unpacking it
bzcat FILE...
@xz xz bin 1
compress files as small as it gets
xz [OPTION]... FILE...
-d|decompress
-k|keep the original file
-c|write to the output and leave the file alone
@unxz xz bin 1
decompress .xz files
unxz [OPTION]... FILE...
@xzcat xz bin 1
print a .xz file without unpacking it
xzcat FILE...
@zgrep gzip bin 1
search in compressed files, such as rotated logs
zgrep [OPTION]... PATTERN FILE...
> zgrep -i error /var/log/*.gz
@split coreutils bin 1
cut a file into pieces
split [OPTION]... [FILE [PREFIX]]
-l N|N lines per piece
-b SIZE|SIZE bytes per piece, such as 100M
-d|number the pieces instead of using letters
> split -l 1000 big.log part-
@shuf coreutils bin 1
put lines in a random order
shuf [OPTION]... [FILE]
-n N|only N lines
-i LO-HI|the numbers from LO to HI
-e|use the words on the command line
> shuf -n 1 names.txt
@rename util-linux bin 1
swap one bit of text in many file names
rename FROM TO FILE...
-n|only show what would happen, with -v
-v|say what it does
> rename .txt .bak *.txt
~ It replaces the first hit in each name, and it asks nothing.
@fold coreutils bin 1
break long lines
fold [OPTION]... [FILE]...
-w N|at N characters (80 without it)
-s|only at spaces
@fmt coreutils bin 1
fill paragraphs to an even width
fmt [OPTION]... [FILE]...
-w N|at most N characters per line (75 without it)
@expand coreutils bin 1
turn tabs into spaces
expand [OPTION]... [FILE]...
-t N|a tab every N columns (8 without it)
@join coreutils bin 1
put together the lines of two sorted files that share a field
join [OPTION]... FILE1 FILE2
-t CHAR|the character between fields
-1 N|the shared field in FILE1
-2 N|the shared field in FILE2
@od coreutils bin 1
show the bytes of a file
od [OPTION]... [FILE]...
-c|as characters, with \n and \t spelled out
-A d|count the bytes in decimal
-t x1|as hex, byte by byte
-N COUNT|only the first COUNT bytes
@hexdump util-linux bin 1
show the bytes of a file in hex
hexdump [OPTION]... [FILE]...
-C|hex on the left, text on the right
-n N|only the first N bytes
@xxd vim-common bin 1
show the bytes of a file in hex
xxd [OPTION]... [FILE]
-l N|only the first N bytes
-p|only the hex, nothing else
@printenv coreutils bin 1
print environment variables
printenv [VARIABLE]...
> printenv PATH
@arch coreutils bin 1
print the kind of processor
arch
@man man-db bin 1
read the manual page for a command
man [OPTION]... PAGE
-k WORD|search every page name and description (same as apropos)
> man -k partition
~ Type /word to search inside a page and q to leave.
@apropos man-db bin 1
search manual page names and descriptions
apropos KEYWORD
@whatis man-db bin 1
show the one-line description of a command
whatis COMMAND
@clear ncurses bin 1
clear the terminal screen
clear
@history bash builtin 1
show the commands you have run
history [N]
!!|repeat the last command (sudo !! is the classic)
!$|the last argument of the previous command
Ctrl+R|search backwards through history
@vim vim-enhanced bin 1
a text editor with modes
vim [FILE]
i|start typing (insert mode); Esc goes back to normal mode
:w|save
:q|quit (:q! throws changes away)
:wq|save and quit
dd|delete a line (yy copies it, p pastes it)
u|undo
/word|search, then n for the next match
:%s/old/new/g|replace everywhere
@vi vim-minimal bin 1
a text editor with modes, on every Linux machine
vi [FILE]
i|start typing (insert mode); Esc goes back to normal mode
:wq|save and quit (:q! quits without saving)
@nano nano bin 1
a small, friendly text editor
nano [FILE]
Ctrl+O|save (Enter confirms the name)
Ctrl+X|exit
@whoami coreutils bin 1
print your user name
whoami
@id coreutils bin 1
print user and group IDs
id [OPTION]... [USER]
-u|only the user ID
-g|only the primary group ID
-G|all group IDs
-n|names instead of numbers
@lastlog shadow-utils bin 8
show when each account logged in last
lastlog [-u USER] [-t DAYS]
-u USER|only this account
-t DAYS|only accounts that logged in within this many days
@who coreutils bin 1
show who is logged in
who [OPTION]...
-b|only when the machine started
-H|with column titles
-q|only the names and how many
@w procps-ng bin 1
show who is logged in and what they are doing
w
@last util-linux bin 1
show past logins
last [OPTION]... [USER]
-n N|show N lines
-F|with the full date and time
-a|put the address last, in full
@lastb util-linux sbin 1
show failed logins
lastb [OPTION]... [USER]
-n N|show N lines
@groups coreutils bin 1
print the groups a user is in
groups [USER]
@getent glibc-common bin 1
look up entries the way the system does (files, DNS and so on)
getent DATABASE [KEY]
> getent passwd pip
> getent hosts mirror
@useradd shadow-utils sbin 8
create a new user
useradd [OPTION]... LOGIN
-m|create the home directory (the default on Red Hat systems)
-s SHELL|login shell
-G GROUPS|extra groups, comma separated
-g GROUP|primary group
-u UID|user ID
-c TEXT|comment, usually the full name
-d DIR|home directory
-e DATE|account expiry date, YYYY-MM-DD
-r|system account
-M|do not create the home directory
@adduser shadow-utils sbin 8
create a new user (another name for useradd)
adduser [OPTION]... LOGIN
@usermod shadow-utils sbin 8
modify a user account
usermod [OPTION]... LOGIN
-aG GROUPS|add to extra groups and keep the current ones
-G GROUPS|REPLACE the whole list of extra groups
-s SHELL|new login shell
-L|lock the password
-U|unlock the password
-l NAME|new login name
-d DIR|new home directory (-m moves the files)
-e DATE|account expiry date
-g GROUP|new primary group
~ Forgetting -a with -G is a classic way to lose sudo.
@userdel shadow-utils sbin 8
delete a user account
userdel [OPTION]... LOGIN
-r|remove the home directory and mail spool too
@groupadd shadow-utils sbin 8
create a new group
groupadd [OPTION]... GROUP
-g GID|use this group ID
-r|system group
@groupdel shadow-utils sbin 8
delete a group
groupdel GROUP
@groupmod shadow-utils sbin 8
modify a group
groupmod [OPTION]... GROUP
-n NAME|new name
-g GID|new group ID
@gpasswd shadow-utils bin 1
manage group membership
gpasswd [OPTION] GROUP
-a USER|add a user to the group
-d USER|remove a user from the group
@passwd passwd bin 1
change a password
passwd [OPTION]... [USER]
-l|lock the account's password
-u|unlock it
-e|expire it, so the user must change it at next login
-S|show password status
--stdin|read the new password from standard input (Red Hat only)
@chpasswd shadow-utils sbin 8
set passwords in bulk
chpasswd
> echo 'pip:N3wPass!' | sudo chpasswd
@chage shadow-utils bin 1
change password expiry settings
chage [OPTION]... LOGIN
-l|list the current settings
-M DAYS|maximum days before a password must change
-m DAYS|minimum days between changes
-W DAYS|days of warning before expiry
-d DAY|date of last change; 0 forces a change at next login
-E DATE|account expiry date, YYYY-MM-DD (-1 removes it)
@su util-linux bin 1
become another user
su [-] [USER]
-|start a full login shell with that user's environment
-c CMD|run one command
@sudo sudo bin 8
run a command as another user, root by default
sudo [OPTION]... COMMAND
-i|start a root login shell
-u USER|run as USER
-l|list what you may run (-U USER for someone else)
> sudo !!
@vipw shadow-utils sbin 8
edit /etc/passwd directly, with a lock
vipw [-s]
-s|edit /etc/shadow instead
@vigr shadow-utils sbin 8
edit /etc/group directly, with a lock
vigr [-s]
-s|edit /etc/gshadow instead
@visudo sudo sbin 8
edit the sudoers file safely
visudo [OPTION]...
-c|only check the syntax
-f FILE|edit this file, for example in /etc/sudoers.d
@sudoers sudo doc 5
who may use sudo, and for what
WHO  HOST=(RUNAS)  [NOPASSWD:] COMMANDS
%wheel ALL=(ALL) ALL|everyone in group wheel may run anything
pip ALL=(root) /usr/bin/systemctl restart httpd|one exact command
~ Put your own rules in /etc/sudoers.d/, and always check with visudo -c.
@chmod coreutils bin 1
change file permissions
chmod [OPTION]... MODE FILE...
u, g, o, a|user, group, other, all
+ - =|add, remove, set exactly
r=4 w=2 x=1|add the numbers: 7 = rwx, 6 = rw-, 5 = r-x, 4 = r--
-R|change files and directories recursively
4000 / 2000 / 1000|SUID, SGID, sticky bit
> chmod 640 secret.conf
> chmod u+x script.sh
> chmod g+s /srv/shared
@chown coreutils bin 1
change owner and group
chown [OPTION]... [OWNER][:[GROUP]] FILE...
-R|operate recursively
> chown -R apache:apache /var/www/html
@chgrp coreutils bin 1
change group ownership
chgrp [OPTION]... GROUP FILE...
-R|operate recursively
@umask bash builtin 1
set the default permissions taken away from new files
umask [MODE]
-S|show in symbolic form
~ New files start at 666 and directories at 777, minus the umask. 022 gives 644 and 755. 027 gives 640 and 750.
@getfacl acl bin 1
show access control lists
getfacl FILE...
@setfacl acl bin 1
set access control lists
setfacl [OPTION]... FILE...
-m u:NAME:rw|add or change an entry (g:GROUP:perms for groups)
-x u:NAME|remove an entry
-b|remove all extra entries
-d|work on the default ACL that new files inherit
-R|operate recursively
> setfacl -m u:pip:r report.txt
@lsattr e2fsprogs bin 1
list file attributes
lsattr [-d] [FILE]...
@chattr e2fsprogs bin 1
change file attributes
chattr [+-=][ai] FILE...
+i|immutable: nobody can change or delete it, not even root
+a|append only
@ps procps-ng bin 1
show running processes
ps [OPTION]...
aux|every process, with CPU, memory and owner
-ef|every process, with parent PID
-u USER|only this user's processes
-p PID|only this process
-C NAME|only processes with this command name
-o LIST|choose columns, like pid,ppid,user,%cpu,%mem,cmd
--sort=-%cpu|sort, biggest first
--forest|draw the parent and child tree
> ps aux --sort=-%mem | head
@top procps-ng bin 1
live view of processes
top [OPTION]...
-b -n 1|print once and exit (good for scripts)
P / M|sort by CPU / memory
q|quit
@pgrep procps-ng bin 1
find process IDs by name
pgrep [OPTION]... PATTERN
-a|show the full command line
-f|match against the full command line
-u USER|only this user's processes
-l|show the process name
@pidof procps-ng bin 1
find the process ID of a running program
pidof NAME
@pkill procps-ng bin 1
signal processes by name
pkill [OPTION]... PATTERN
-f|match against the full command line
-u USER|only this user's processes
-9|send SIGKILL instead of SIGTERM
@kill util-linux builtin 1
send a signal to a process
kill [-SIGNAL] PID...
-15, -TERM|ask it to stop (the default)
-9, -KILL|kill it on the spot, no cleanup
-1, -HUP|many daemons reload their config
-l|list signal names
@killall psmisc bin 1
signal processes by exact name
killall [OPTION]... NAME...
-9|send SIGKILL
@pstree psmisc bin 1
show processes as a tree
pstree [-p] [PID]
-p|show PIDs
@nice coreutils bin 1
start a command with a different priority
nice [-n N] COMMAND
-n N|niceness from -20 (greedy) to 19 (polite)
@renice util-linux bin 1
change the priority of a running process
renice [-n] N -p PID
@nohup coreutils bin 1
run a command that survives logging out
nohup COMMAND &
@setsid util-linux bin 1
run a command in a session of its own, away from this terminal
setsid COMMAND
~ Closing the terminal cannot reach it. nohup does nearly the same.
@jobs bash builtin 1
list jobs started from this shell
jobs [-l]
@bg bash builtin 1
resume a stopped job in the background
bg [%N]
@fg bash builtin 1
bring a job to the foreground
fg [%N]
@free procps-ng bin 1
show memory usage
free [OPTION]...
-h|print sizes like 1.5Gi
-m|in MiB
~ Look at "available", not "free". Linux uses spare memory as cache on purpose.
@uptime procps-ng bin 1
show how long the system has been up, and its load
uptime
~ Load averages cover 1, 5 and 15 minutes. Compare them with the number of CPUs.
@vmstat procps-ng bin 8
report memory, swap, IO and CPU activity
vmstat [DELAY [COUNT]]
@lscpu util-linux bin 1
show CPU information
lscpu
@nproc coreutils bin 1
print the number of CPUs
nproc
@lsof lsof bin 8
list open files, and the processes that hold them
lsof [OPTION]... [FILE]
-i :80|who is using port 80
-p PID|files opened by one process
-u USER|files opened by one user
+L1|open files that were deleted but still use space
@fuser psmisc sbin 1
show which processes use a file or mount
fuser [OPTION]... FILE
-m|everything on that filesystem
-v|show details
-k|kill them
@systemctl systemd bin 1
control services and the system
systemctl COMMAND [UNIT]...
status UNIT|state, main PID and the latest log lines
start / stop / restart UNIT|act on it now
reload UNIT|re-read the config without stopping
enable / disable UNIT|start it at boot, or not
enable --now UNIT|both at once
is-active / is-enabled UNIT|one-word answers for scripts
mask / unmask UNIT|make starting it impossible, or possible again
daemon-reload|re-read unit files after you edit them
cat UNIT|print the unit file
edit UNIT|add an override file (drop-in)
list-units --failed|what is broken
list-timers|scheduled timers
get-default / set-default TARGET|what to boot into
@journalctl systemd bin 1
read the system journal
journalctl [OPTION]...
-u UNIT|only one unit
-b|only this boot (-b -1 is the previous one)
-n N|the last N lines
-f|follow new lines
-p err|only errors and worse
-r|newest first
-k|kernel messages only
-x|add explanations
-e|jump to the end
--since "1 hour ago"|limit by time (--until too)
--no-pager|print straight to the terminal
--disk-usage|how much space logs take
--vacuum-size=100M|shrink old logs to this size
> journalctl -u httpd -n 20 --no-pager
@systemd-analyze systemd bin 1
inspect boot speed and unit files
systemd-analyze [COMMAND]
blame|which units took longest to start
calendar EXPR|show when an OnCalendar expression fires
verify FILE|check a unit file for mistakes
@systemd.service systemd doc 5
service unit files
[Unit] [Service] [Install]
Description=|one line about the service
After=|start after these units
ExecStart=|full path of the program to run
Type=|simple (default), oneshot, forking, notify
User=|run as this user instead of root
DynamicUser=yes|run as a user that exists only while the service runs
Restart=|on-failure or always
Environment=|KEY=value for the program
WantedBy=multi-user.target|what enable hooks it into
~ Own units go in /etc/systemd/system/. Run systemctl daemon-reload after each edit.
@systemd.timer systemd doc 5
timer unit files
[Unit] [Timer] [Install]
OnCalendar=|when to run, like daily or *-*-* 02:00:00
OnBootSec=|this long after boot
Persistent=true|catch up after downtime
WantedBy=timers.target|what enable hooks it into
~ backup.timer starts backup.service. Enable the timer, not the service.
@wall util-linux bin 1
write a message to all terminals
wall [MESSAGE]
@logger util-linux bin 1
write a message to the system log
logger [OPTION]... MESSAGE
-t TAG|mark the line with TAG
-p PRIORITY|for example user.err
@dmesg util-linux bin 1
print kernel messages
dmesg [OPTION]...
-T|human readable timestamps
@dnf dnf bin 8
package manager for Red Hat style systems
dnf [OPTION]... COMMAND
install PKG|install a package and what it needs
remove PKG|uninstall it
upgrade|update everything (check-update only looks)
search WORD|find packages by name or summary
info PKG|details about a package
provides FILE|which package owns or ships a file
list --installed|what is installed
repolist|enabled repositories (--all shows every one)
history|past transactions; history undo N reverses one
group list|package groups
config-manager --add-repo URL|add a repository
clean all|empty the cache
-y|answer yes to everything
@yum dnf bin 8
the old name of dnf
yum COMMAND
@rpm rpm bin 8
query and verify installed packages
rpm [OPTION]... [PACKAGE]
-qa|list every installed package
-qi PKG|information
-ql PKG|files in the package
-qc PKG|config files only
-qf FILE|which package owns this file
-V PKG|verify files against the package database
-ivh FILE|install a .rpm file
--import KEY|trust a signing key
~ In rpm -V output, S = size, 5 = checksum, M = mode, U = owner, G = group, T = time.
@lsblk util-linux bin 8
list block devices as a tree
lsblk [OPTION]... [DEVICE]
-f|show filesystem, label, UUID and mount point
-p|print full device paths
-m|show who owns each device
-o LIST|only these columns, such as NAME,SIZE,UUID
@blkid util-linux sbin 8
show UUID and type of block devices
blkid [DEVICE]...
@fdisk util-linux sbin 8
partition a disk interactively
fdisk DISK
-l|list partition tables
n|new partition
p|print the table
d|delete a partition
t|change a partition type
g|new empty GPT table
w|write changes and exit
q|quit without saving
~ Nothing is written until you press w.
@parted parted sbin 8
partition a disk, scripts welcome
parted [-s] DISK [COMMAND]...
-s|never ask questions
print|show the table
mklabel gpt|new partition table
mkpart NAME FSTYPE START END|new partition
> sudo parted -s /dev/vdb mklabel gpt mkpart primary xfs 1MiB 100%
@sfdisk util-linux sbin 8
partition a disk from text, made for scripts
sfdisk [-l|-d] DISK
-l|list partition tables
-d|print a table in a form sfdisk can read again
--label gpt|start with a new GPT table
START,SIZE,TYPE|one line on standard input for each partition, empty means default
> echo ',5G,L' | sudo sfdisk /dev/vdb
@wipefs util-linux sbin 8
show or erase filesystem signatures on a device
wipefs [-a] DEVICE
-a|erase every signature (the data becomes unreachable)
-n|with -a: only show what it would erase
@udevadm systemd sbin 8
talk to the device manager
udevadm settle|wait until new devices have appeared in /dev
@partprobe parted sbin 8
tell the kernel about partition table changes
partprobe [DISK]
@mkfs.xfs xfsprogs sbin 8
make an XFS filesystem
mkfs.xfs [OPTION]... DEVICE
-L LABEL|set a label
-f|overwrite an existing filesystem
-N|only show what it would do, write nothing
~ XFS can grow, but it can never shrink.
@mkfs.ext4 e2fsprogs sbin 8
make an ext4 filesystem
mkfs.ext4 [OPTION]... DEVICE
-L LABEL|set a label
-n|only show what it would do, write nothing
@mkfs.ext3 e2fsprogs sbin 8
make an ext3 filesystem
mkfs.ext3 [OPTION]... DEVICE
@mkfs.ext2 e2fsprogs sbin 8
make an ext2 filesystem
mkfs.ext2 [OPTION]... DEVICE
@mkfs util-linux sbin 8
make a filesystem
mkfs -t TYPE DEVICE
@mount util-linux bin 8
attach a filesystem to the tree
mount [OPTION]... [DEVICE] [DIR]
-a|mount everything in /etc/fstab
-o OPTS|options such as ro, noexec, remount,rw
-t TYPE|filesystem type
> mount /dev/vdb1 /mnt/cargo
@umount util-linux bin 8
detach a filesystem
umount DEVICE|DIR
~ "target is busy" means a process or a shell is still in there. Try fuser -vm DIR.
@findmnt util-linux bin 8
list mounted filesystems
findmnt [OPTION]... [TARGET]
--verify|check /etc/fstab for mistakes
@fstab util-linux doc 5
filesystems to mount at boot
DEVICE  MOUNTPOINT  TYPE  OPTIONS  DUMP  PASS
UUID=... /data xfs defaults 0 0|a normal line
nofail|do not stop the boot if the device is missing
~ Test every edit with mount -a before you reboot. A bad line can drop the machine into emergency mode.
@mkswap util-linux sbin 8
prepare a device or file as swap
mkswap DEVICE
@fallocate util-linux bin 1
reserve space for a file instantly
fallocate -l SIZE FILE
-l SIZE|how big, like 512M
> fallocate -l 512M /swapfile
@swapon util-linux sbin 8
turn swap on
swapon [OPTION]... [DEVICE]
-a|everything marked swap in /etc/fstab
--show|list active swap
@swapoff util-linux sbin 8
turn swap off
swapoff DEVICE
@pvcreate lvm2 sbin 8
prepare a disk or partition for LVM
pvcreate DEVICE...
~ Physical volumes go into volume groups, and logical volumes are cut from them. PV, then VG, then LV.
@pvs lvm2 sbin 8
show physical volumes
pvs
-o +FIELD|one column more, such as pv_used
@pvscan lvm2 sbin 8
find every physical volume
pvscan
@pvdisplay lvm2 sbin 8
show physical volumes in detail
pvdisplay [DEVICE]
@pvremove lvm2 sbin 8
remove the LVM label from a device
pvremove DEVICE
@vgcreate lvm2 sbin 8
create a volume group from physical volumes
vgcreate VG DEVICE...
@vgextend lvm2 sbin 8
add physical volumes to a volume group
vgextend VG DEVICE...
@vgreduce lvm2 sbin 8
take an unused physical volume out of a volume group
vgreduce VG DEVICE
@vgs lvm2 sbin 8
show volume groups
vgs
--units m|sizes in megabytes (g for gigabytes)
~ VFree is how much room is left to hand out.
@vgdisplay lvm2 sbin 8
show volume groups in detail
vgdisplay [VG]
@vgremove lvm2 sbin 8
remove a volume group
vgremove VG
@lvcreate lvm2 sbin 8
create a logical volume
lvcreate -n NAME -L SIZE VG
-n NAME|name of the new volume
-L SIZE|size, like 2G
-l 100%FREE|use all remaining space
> lvcreate -n logs -L 2G cargo
@lvextend lvm2 sbin 8
grow a logical volume
lvextend [OPTION]... LV
-L +SIZE|grow by this much (without + it means "to this size")
-l +100%FREE|grow into all free space
-r|resize the filesystem at the same time
> lvextend -r -L +2G /dev/cargo/logs
@lvresize lvm2 sbin 8
change the size of a logical volume, up or down
lvresize [OPTION]... LV
-L SIZE|new size, or +SIZE / -SIZE
-r|resize the filesystem at the same time
@lvreduce lvm2 sbin 8
shrink a logical volume (destroys data if the filesystem is bigger)
lvreduce -L SIZE LV
@lvremove lvm2 sbin 8
delete a logical volume
lvremove [-y] LV
@vgscan lvm2 sbin 8
find every volume group
vgscan
@lvs lvm2 sbin 8
show logical volumes
lvs
-o +devices|also show which disk each one sits on
@lvscan lvm2 sbin 8
find every logical volume
lvscan
@lvrename lvm2 sbin 8
give a logical volume a new name
lvrename VG OLD NEW
~ /etc/fstab does not follow the new name. Change that line yourself.
@lvdisplay lvm2 sbin 8
show logical volumes in detail
lvdisplay [LV]
@xfs_growfs xfsprogs sbin 8
grow a mounted XFS filesystem to fill its device
xfs_growfs MOUNTPOINT
-n|only show how it is laid out, change nothing
@xfs_info xfsprogs sbin 8
show how an XFS filesystem is laid out
xfs_info MOUNTPOINT
@mountpoint util-linux bin 1
tell whether a folder is a mount point
mountpoint [-q] FOLDER
-q|print nothing, only set the exit code
@resize2fs e2fsprogs sbin 8
resize an ext4 filesystem
resize2fs DEVICE
@xfs_repair xfsprogs sbin 8
repair an XFS filesystem (unmount it first)
xfs_repair DEVICE
@xfs_admin xfsprogs sbin 8
show or change the label and UUID of an unmounted XFS filesystem
xfs_admin [-lu] [-L LABEL] [-U UUID] DEVICE
-u|print the UUID
-l|print the label
-L LABEL|set the label
@fsck util-linux sbin 8
check a filesystem
fsck DEVICE
-n|look only, repair nothing
-y|say yes to every repair
@e2fsck e2fsprogs sbin 8
check and repair an ext4 filesystem (unmount it first)
e2fsck [OPTION]... DEVICE
-n|look only, repair nothing
-y|say yes to every repair
@fsck.ext4 e2fsprogs sbin 8
check and repair an ext4 filesystem (same as e2fsck)
fsck.ext4 [OPTION]... DEVICE
@ip iproute sbin 8
show and change network interfaces, addresses and routes
ip [OPTION]... OBJECT COMMAND
addr (a)|addresses on each interface
route (r)|the routing table
link (l)|interfaces and their state
link set DEV up|down|turn an interface on or off
addr add 10.0.0.5/24 dev DEV|add an address until reboot
route add default via IP|add a default route until reboot
-br|brief output
-o|one line for each entry
~ Changes made with ip vanish at reboot. Use nmcli to keep them.
@ping iputils bin 8
check whether a host answers
ping [OPTION]... HOST
-c N|send N packets, then stop
@traceroute traceroute bin 8
show the path packets take to a host
traceroute HOST
@tracepath iputils bin 8
show the path packets take to a host
tracepath HOST
@ss iproute sbin 8
show sockets: who is listening and who is connected
ss [OPTION]...
-t|TCP
-u|UDP
-l|listening sockets only
-n|numbers, not service names
-p|show the process (needs sudo for other users)
-a|all sockets
> sudo ss -tulpn
@dig bind-utils bin 1
ask a DNS server a question
dig [@SERVER] NAME [TYPE]
+short|only the answer
-x IP|reverse lookup
MX, NS, TXT|other record types
> dig +short mirror.kernelpoint.aq
@host bind-utils bin 1
simple DNS lookup
host NAME [SERVER]
@nslookup bind-utils bin 1
query DNS servers
nslookup NAME [SERVER]
@curl curl bin 1
transfer data from a URL
curl [OPTION]... URL
-I|headers only
-s|quiet, no progress
-o FILE|save to a file
-O|save under the remote name
-L|follow redirects
-v|show the whole conversation
-w FORMAT|print details afterwards, like '%{http_code}\n'
> curl -I http://localhost
@wget wget bin 1
download files
wget [OPTION]... URL
-O FILE|save under this name
-q|quiet
@nc nmap-ncat bin 1
read and write raw network connections
nc [OPTION]... HOST PORT
-z|only check whether the port is open
-v|say what happens
-l|listen
@nmcli NetworkManager bin 1
control NetworkManager
nmcli OBJECT COMMAND
con show|list connections (add a name for details)
dev status|list devices
con mod NAME ipv4.addresses IP/PREFIX|change a saved setting
con mod NAME ipv4.gateway IP|default gateway
con mod NAME ipv4.dns IP|DNS server (+ipv4.dns adds one)
con mod NAME ipv4.method manual|static address (auto means DHCP)
con up NAME|apply it
con add type ethernet con-name N ifname DEV|new connection
> nmcli con mod ens192 ipv4.dns 10.40.0.2 && nmcli con up ens192
@hostname hostname bin 1
show or set the host name until reboot
hostname [NAME]
-I|all IP addresses
@hostnamectl systemd bin 1
show or set the host name permanently
hostnamectl [set-hostname NAME]
@timedatectl systemd bin 1
show or set time, time zone and NTP
timedatectl [COMMAND]
set-timezone ZONE|for example Antarctica/McMurdo
set-ntp true|turn on time sync
list-timezones|every zone name
@chronyc chrony bin 1
talk to the chrony time service
chronyc sources|tracking
@ssh openssh-clients bin 1
log in to another machine securely
ssh [OPTION]... [USER@]HOST [COMMAND]
-i KEY|use this private key
-p PORT|port to connect to
-v|verbose, for debugging
> ssh outpost uptime
@ssh-keygen openssh bin 1
create SSH keys
ssh-keygen [OPTION]...
-t TYPE|ed25519 is a good default
-f FILE|where to save the key
-N PASS|passphrase, '' for none
-C TEXT|comment
@ssh-copy-id openssh-clients bin 1
install your public key on another machine
ssh-copy-id [-i KEY.pub] [USER@]HOST
@scp openssh-clients bin 1
copy files over SSH
scp [OPTION]... SOURCE... TARGET
-r|copy directories
> scp report.txt outpost:/tmp/
@rsync rsync bin 1
copy only what changed, locally or over SSH
rsync [OPTION]... SOURCE... DEST
-a|archive: recursive, keeps permissions, times and links
-v|verbose
-z|compress in transit
--delete|remove files in DEST that are gone from SOURCE
-n|dry run, change nothing
> rsync -av --delete /srv/data/ outpost:/backup/data/
~ A trailing slash on the source means "the contents of".
@sshd openssh-server sbin 8
the SSH server
sshd [OPTION]...
-t|check the config file and exit
-T|print the effective settings
@sshd_config openssh-server doc 5
settings of the SSH server
/etc/ssh/sshd_config
PermitRootLogin no|root cannot log in directly
PasswordAuthentication no|keys only
Port 22|port to listen on
AllowUsers NAME...|only these users may log in
~ Check with sshd -t, then systemctl reload sshd. Keep your current session open while you test.
@firewall-cmd firewalld bin 1
control the firewall
firewall-cmd [OPTION]...
--list-all|everything allowed in the default zone
--add-service=http|allow a service
--add-port=8080/tcp|allow a port
--remove-service= / --remove-port=|take it away
--permanent|change the saved config instead of the running one
--reload|load the saved config
--state|is it running
--get-services|names you can use
> firewall-cmd --permanent --add-service=http && firewall-cmd --reload
@getenforce libselinux-utils sbin 8
show the SELinux mode
getenforce
@setenforce libselinux-utils sbin 8
switch SELinux mode until reboot
setenforce Enforcing|Permissive
@sestatus policycoreutils sbin 8
show SELinux status
sestatus
@restorecon policycoreutils sbin 8
reset SELinux labels to what the policy says
restorecon [OPTION]... PATH...
-R, -r|recursive
-v|show changes
-n|only show what would change
@chcon coreutils bin 1
change an SELinux label by hand (restorecon will undo it)
chcon [OPTION]... FILE...
-t TYPE|new type
-R|recursive
--reference=FILE|copy the label from FILE
@semanage policycoreutils-python-utils sbin 8
change SELinux policy settings for good
semanage fcontext|port|boolean [OPTION]...
fcontext -a -t TYPE 'REGEX'|new default label, then run restorecon
fcontext -l|list label rules (-C for local changes)
port -a -t http_port_t -p tcp 8888|let a service use a port
port -l|list port types
> semanage fcontext -a -t httpd_sys_content_t '/srv/web(/.*)?'
@getsebool libselinux-utils sbin 8
show SELinux booleans
getsebool -a | NAME
@setsebool policycoreutils sbin 8
flip an SELinux boolean
setsebool [-P] NAME on|off
-P|keep it after a reboot
@ausearch audit sbin 8
search the audit log
ausearch [OPTION]...
-m avc|SELinux denials
-ts recent|the last 10 minutes (today works too)
-c NAME|by command name
@crontab cronie bin 1
schedule commands
crontab [OPTION]
-e|edit your crontab
-l|list it
-r|remove ALL of it, without asking
-u USER|someone else's (root only)
* * * * *|minute, hour, day of month, month, day of week
*/15|every 15
> 30 2 * * * /usr/local/bin/backup.sh
~ cron has a tiny PATH. Use full paths, and send output to a log.
@at at bin 1
run a command once, later
at TIME
> echo '/usr/local/bin/defrost.sh' | at now + 1 hour
@atq at bin 1
list pending at jobs
atq
@atrm at bin 1
remove a pending at job
atrm JOB
@bash bash bin 1
the shell, and its scripts
bash [OPTION]... [FILE]
-c STRING|run this command
-n|check the syntax only
-x|print each command as it runs
~ Scripts start with #!/bin/bash and need the x permission. set -euo pipefail makes them stop at the first failure.
@sh bash bin 1
the shell, POSIX flavour
sh [FILE]
@test bash builtin 1
check files and compare values, also written [ ... ]
[ EXPRESSION ]
-f FILE|exists and is a regular file
-d DIR|exists and is a directory
-z STR|empty string (-n is not empty)
-eq -ne -lt -gt|compare numbers
= !=|compare text
@export bash builtin 1
make a variable visible to child programs
export NAME=VALUE
@env coreutils bin 1
show or change the environment
env [NAME=VALUE]... [COMMAND]
@alias bash builtin 1
give a command a short name
alias NAME='COMMAND'
@source bash builtin 1
run a file in the current shell
source FILE
@read bash builtin 1
read a line of input into variables
read [-p PROMPT] [-r] [-s] NAME...
@set bash builtin 1
change shell options
set [-e] [-u] [-x] [-o pipefail]
-e|stop when a command fails
-u|treat unset variables as errors
-x|print each command first
-o pipefail|a pipeline fails if any part fails
@sleep coreutils bin 1
wait
sleep SECONDS
@date coreutils bin 1
print the date and time
date [+FORMAT]
+%F|2026-06-21
+%H:%M|time
-d STRING|another date, like "2 days ago"
@cal util-linux bin 1
show a calendar
cal
@uname coreutils bin 1
print system information
uname [OPTION]
-r|kernel release
-a|everything
-m|machine type
@sysctl procps-ng sbin 8
read and change kernel settings
sysctl [OPTION]... [NAME[=VALUE]]
-a|show all
-w NAME=VALUE|change it until reboot
-p [FILE]|load settings from a file
--system|load every settings file
~ To keep a value, put it in /etc/sysctl.d/NAME.conf.
@lsmod kmod sbin 8
list loaded kernel modules
lsmod
@modprobe kmod sbin 8
load a kernel module
modprobe [-r] MODULE
@reboot systemd sbin 8
restart the machine
reboot
@shutdown systemd sbin 8
power off or reboot, now or later
shutdown [-r|-h] TIME
-r now|reboot now
-c|cancel
-k|only warn everybody, stop nothing
@poweroff systemd sbin 8
turn the machine off
poweroff
@halt systemd sbin 8
stop the machine
halt
-w|only write it into the logbook, stop nothing
@httpd httpd-core sbin 8
the Apache web server
httpd [OPTION]
-t|check the config syntax
@apachectl httpd-core sbin 8
control Apache
apachectl configtest
@time bash builtin 1
measure how long a command takes
time COMMAND
@watch procps-ng bin 1
run a command again and again
watch [-n SECONDS] COMMAND
@logrotate logrotate sbin 8
rotate, compress and remove old logs
logrotate [OPTION]... CONFIG
-f|rotate now
-d|dry run
@tuned-adm tuned sbin 8
switch performance profiles
tuned-adm active|list|recommend|profile NAME
@openssl openssl bin 1
cryptography toolkit
openssl COMMAND
@timeout coreutils bin 1
stop a command if it runs too long
timeout DURATION COMMAND
> timeout 10s ping ns1
@base64 coreutils bin 1
encode or decode text as base64
base64 [OPTION]... [FILE]
-d, --decode|decode
-w COLS|wrap lines after COLS characters (0 for no wrapping)
@mktemp coreutils bin 1
create a temporary file with a safe, unique name
mktemp [OPTION]... [TEMPLATE]
-d|create a directory instead
> tmp=$(mktemp -d)
@expr coreutils bin 1
evaluate an expression (in bash, prefer $(( )))
expr EXPRESSION
@yes coreutils bin 1
print y until stopped
yes [STRING]
@comm coreutils bin 1
compare two sorted files line by line
comm [OPTION]... FILE1 FILE2
-12|only the lines both files have
@cmp diffutils bin 1
compare two files byte by byte
cmp [OPTION]... FILE1 FILE2
-s|print nothing, only set the exit status
@sync coreutils bin 1
write cached data to disk
sync
@tty coreutils bin 1
print the name of this terminal
tty
@cowsay cowsay bin 1
a cow with something to say
cowsay [TEXT]
@sl sl bin 1
what you get for mistyping ls
sl
@fortune fortune-mod bin 6
print a random thought
fortune
`;

export const MAN = {};
export const ORDER = [];
let cur = null, field = 0;
for (const ln of RAW.split("\n")) {
  if (!ln) continue;
  if (ln[0] === "@") {
    const [name, pkg, dir, sec] = ln.slice(1).split(" ");
    cur = MAN[name] = { name, pkg, dir, sec, desc: "", syn: "", opts: [], ex: [], notes: [] };
    ORDER.push(name); field = 0; continue;
  }
  if (field === 0) { cur.desc = ln; field++; } else if (field === 1) { cur.syn = ln; field++; }
  else if (ln.startsWith("> ")) cur.ex.push(ln.slice(2));
  else if (ln.startsWith("~ ")) cur.notes.push(ln.slice(2));
  else { const i = ln.lastIndexOf("|", ln.length); const j = ln.indexOf("|"); const cut = splitAt(ln, i, j); cur.opts.push([ln.slice(0, cut), ln.slice(cut + 1)]); }
}
/** Options such as "-type f|d|l|only files" contain pipes themselves: split at the last one that starts prose. */
function splitAt(ln, last, first) { return /\s/.test(ln.slice(last + 1)) || last === first ? last : first; }

const wrap = (text, width, indent) => {
  const out = []; let line = "";
  for (const w of text.split(" ")) { if ((line + " " + w).trim().length > width) { out.push(line); line = w; } else line = (line + " " + w).trim(); }
  if (line) out.push(line);
  return out.map(l => " ".repeat(indent) + l).join("\n");
};

export function manPage(name) {
  const e = MAN[name];
  if (!e) return null;
  const T = `${name.toUpperCase()}(${e.sec})`;
  let s = T + " ".repeat(Math.max(2, 74 - T.length * 2)) + T + "\n\n";
  s += `NAME\n       ${name} - ${e.desc}\n\nSYNOPSIS\n       ${e.syn}\n`;
  if (e.opts.length) s += "\nOPTIONS\n" + e.opts.map(([o, d]) => `       ${o}\n${wrap(d, 58, 14)}\n`).join("\n");
  if (e.ex.length) s += "\nEXAMPLES\n" + e.ex.map(x => `       ${x}\n`).join("");
  if (e.notes.length) s += "\nNOTES\n" + e.notes.map(n => wrap(n, 66, 7) + "\n").join("");
  return s;
}
export function helpText(name) {
  const e = MAN[name];
  if (!e) return `No help for ${name}.\n`;
  const w = Math.min(26, Math.max(4, ...e.opts.map(o => o[0].length)));
  return `Usage: ${e.syn}\n${e.desc[0].toUpperCase() + e.desc.slice(1)}.\n` +
    (e.opts.length ? "\n" + e.opts.map(([o, d]) => o.length > w ? `  ${o}\n  ${" ".repeat(w)}  ${d}` : `  ${o.padEnd(w)}  ${d}`).join("\n") + "\n" : "") +
    (e.ex.length ? "\nExamples:\n" + e.ex.map(x => "  " + x + "\n").join("") : "");
}
/** Command name -> package that ships it. */
export const pkgOf = name => MAN[name]?.pkg ?? null;
