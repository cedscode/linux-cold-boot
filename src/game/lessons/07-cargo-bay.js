import { card } from "./card.js";

const DEV = ["DEVICE", "the partition or volume, for example /dev/vdb1"], VOL = ["DEVICE", "the volume: /dev/POOL/NAME"], POOL = ["POOL", "which pool"];
const film = k => { k.disk("vdc", 5, [5]); k.mkfs("/dev/vdc1"); }, line = "UUID=$(blkid -s UUID -o value /dev/vdc1) /media xfs defaults 0 0";
const films = async k => { film(k); await k.sh(`echo "${line}" >> /etc/fstab`, "systemctl daemon-reload"); };
const shed = async k => { k.disk("vdc", 10); k.disk("vdd", 5); await k.sh("pvcreate /dev/vdc", "vgcreate shed /dev/vdc"); };
const tools = async k => { await shed(k); await k.sh("lvcreate -L 3G -n tools shed", "mkfs.xfs /dev/shed/tools", "mkdir /srv/tools", "mount /dev/shed/tools /srv/tools"); };
const spare = async k => { await k.sh("fallocate -l 1G /extra.swap", "chmod 600 /extra.swap"); };

export default {
  g1: {
    cards: [
      card("df-h", "df -h", "Shows how full the disks are.", [["df", "disk free"], ["-h", "human: G and M instead of long numbers"], ["FOLDER", "only the disk that this folder is on. Leave it out for all"]], [["df -h /boot", "Size, used, free, and the percentage."]], { find: "disk full space free usage how much left storage" }),
      card("du", "du --max-depth", "Shows how much space the folders take.", [["sudo du", "disk usage. As root, to see into every folder"], ["-h", "human: G and M instead of long numbers"], ["--max-depth=1", "one line for each folder on the first level"], ["FOLDER", "where to look"], ["| sort -h", "by size, the biggest last"]], [["du -h --max-depth=1 /usr | sort -h", "The last line is the sum of all."]], { care: "Then go into the biggest one, and ask again. After three rounds you have found it.", find: "folder size directory big space what takes disk usage" }),
      card("find-xdev", "find -xdev", "Finds the giant files on one disk.", [["sudo find", "search, as root"], ["/", "the whole system"], ["-xdev", "but stay on this disk, and skip all the others"], ["-type f", "files only"], ["-size +1G", "bigger than one gigabyte"]], [["sudo find / -xdev -type f -size +500M", "Straight to the point."]], { setup: k => k.big("/opt/films/penguins.mkv", 0.7 * k.G), find: "big large huge files disk full space search" }),
      card("df-i", "df -i", "Shows how many files a disk can still take.", [["df", "disk free"], ["-i", "inodes: every file needs one"], ["FOLDER", "only the disk that this folder is on. Leave it out for all"]], [["df -i /boot", "IFree is how many files still fit."]], { care: "\"No space left on device\", but `df -h` shows space? Then this is why: too many tiny files.", find: "inodes no space left on device many small files" })
    ],
    steps: ["df-h", "du", "find-xdev", "rm", "df-i"]
  },
  g2: {
    cards: [
      card("lsblk", "lsblk", "Draws all disks and their partitions as a tree.", [["lsblk", "list block devices"]], [["lsblk", "vdc has nothing below it. That is the empty one."]], { setup: k => k.disk("vdc", 5), find: "disks partitions list new disk devices which" }),
      card("fdisk", "fdisk", "Cuts a disk into partitions.", [["sudo fdisk DISK", "open the disk, for example /dev/vdb"], ["n", "new partition. Then Enter at every question: it takes the whole disk"], ["p", "print how it would look"], ["w", "write it, and leave. Only now something happens"], ["q", "leave, and write nothing"]], [["sudo fdisk /dev/vdc", "vdc1 is the new partition.", { feed: ["n", "", "", "", "", "w"], say: "n  Enter  Enter  Enter  Enter  w", then: "lsblk /dev/vdc" }]], { list: true, setup: k => k.disk("vdc", 5), care: "Look at `lsblk` first. The wrong disk is a bad day.", find: "partition create disk split new format" }),
      card("mkfs", "mkfs.xfs", "Puts an empty filesystem on a partition.", [["sudo mkfs.xfs", "make a filesystem of the type XFS"], DEV], [["sudo mkfs.xfs /dev/vdc1", "A lot of numbers, and all of them mean: done."]], { setup: k => k.disk("vdc", 5, [5]), care: "Everything that was on it is gone. Read the name twice.", find: "format filesystem create xfs ext4 new disk" }),
      card("mount", "mount", "Connects a filesystem to a folder.", [["sudo mount", "connect"], DEV, ["FOLDER", "where it should appear. The folder has to exist"]], [["sudo mount /dev/vdc1 /media", "From now on /media is that disk.", { then: "df -h /media" }]], { setup: film, care: "After a reboot it is gone. To keep it, it needs a line in /etc/fstab. `sudo umount FOLDER` takes it off.", find: "attach connect disk folder use drive umount" }),
      card("df-T", "df -hT", "Shows the size and the type of a filesystem.", [["df", "disk free"], ["-h", "human: G and M instead of long numbers"], ["T", "type: xfs, ext4 and so on", 1], ["FOLDER", "where it is mounted"]], [["df -hT /boot", "The second column is the type."]], { find: "type filesystem xfs ext4 which size check" })
    ],
    steps: ["lsblk", "fdisk", "mkfs", "mount mkdir-p", "df-T"]
  },
  g3: {
    cards: [
      card("blkid", "blkid", "Shows the ID of a filesystem.", [["sudo blkid", "block device ID"], DEV], [["sudo blkid /dev/vdc1", "UUID is the ID, TYPE is the filesystem."]], { setup: film, care: "A name like vdb can change when somebody adds a disk. The UUID never does.", find: "uuid id disk filesystem type label" }),
      card("fstab", "/etc/fstab", "The list of what is mounted at every boot.", [["UUID=", "which filesystem. `sudo blkid DEVICE` tells you the ID"], ["/media", "the folder"], ["xfs", "the type"], ["defaults", "the options. More of them with a comma: defaults,noexec"], ["0 0", "for old tools. Leave them at zero"]], [["tail -n 3 /etc/fstab", "One line for each filesystem, six fields in each line."]], { file: "UUID=6f1c2a9e-11d3-4c2b-9e57-3b1f0c7d2a40  /media  xfs  defaults  0 0\n", open: "sudo vim /etc/fstab", care: "A mistake in here can stop the next boot. So always test it with `sudo mount -a`.", find: "mount at boot permanent automatically disk list uuid" }),
      card("mount-a", "mount -a", "Mounts everything that is listed in fstab.", [["sudo mount", "connect"], ["-a", "all that is in /etc/fstab and not there yet"]], [["sudo mount -a", "No output is the best output: the file has no mistakes.", { then: "df -h /media" }]], { setup: films, care: "It answers with an error? Repair the line now, before the next reboot.", find: "test fstab all mount check" }),
      card("remount", "mount -o remount", "Applies changed mount options while the disk is in use.", [["sudo mount", "connect"], ["-o remount", "once more, with the options from fstab"], ["FOLDER", "where it is mounted"]], [["sudo mount -o remount /media", "`ro` means read only. It took it from the changed line in fstab.", { pre: "sudo sed -i '/media/s/defaults/defaults,ro/' /etc/fstab", look: "findmnt /media" }]], { setup: async k => { await films(k); await k.sh("mount -a"); }, care: "`noexec` forbids programs on it, `ro` makes it read only.", find: "options change noexec read only again apply mount" })
    ],
    steps: ["blkid", "fstab tee-a", "mount-a", "reboot", "remount sed-i"]
  },
  g4: {
    cards: [
      card("pvcreate", "pvcreate", "Prepares a disk for LVM.", [["sudo pvcreate", "create a physical volume"], ["DISK", "a whole disk or a partition"]], [["sudo pvcreate /dev/vdc", "Now a pool can take it."]], { setup: k => k.disk("vdc", 5), care: "LVM in one line: disks go into a pool, and you cut volumes out of the pool.", find: "lvm physical volume disk prepare" }),
      card("vgcreate", "vgcreate", "Makes a pool out of one or more disks.", [["sudo vgcreate", "create a volume group: that is the pool"], ["POOL", "a name for it"], ["DISK", "one or more prepared disks"]], [["sudo vgcreate shed /dev/vdc", "The pool is called shed.", { pre: "sudo pvcreate /dev/vdc" }]], { setup: k => k.disk("vdc", 5), find: "lvm volume group pool create" }),
      card("lvcreate", "lvcreate", "Cuts a volume out of the pool.", [["sudo lvcreate", "create a logical volume"], ["-L SIZE", "how big, for example 4G"], ["-n NAME", "what it is called"], ["POOL", "from which pool"]], [["sudo lvcreate -L 3G -n tools shed", "It is a device now: /dev/shed/tools.", { then: "ls /dev/shed" }]], { setup: shed, care: "The volume is empty. It still needs a filesystem and a mount, like a partition.", find: "lvm logical volume create size" }),
      card("vgs", "vgs", "Shows the pools, and how much is left in them.", [["sudo vgs", "volume groups"]], [["sudo vgs shed", "VFree is what you can still give away."]], { setup: tools, care: "`sudo pvs` shows the disks, `sudo lvs` the volumes.", find: "lvm pool free space left volume group show" })
    ],
    steps: ["pvcreate", "vgcreate", "lvcreate", "mkfs mount", "vgs"]
  },
  g5: {
    cards: [
      card("lvextend", "lvextend -r", "Makes a volume bigger, together with its filesystem.", [["sudo lvextend", "extend a logical volume"], ["-r", "resize the filesystem on it too"], ["-L +SIZE", "this much more, for example +3G. Without the + it is the new total"], VOL], [["sudo lvextend -r -L +2G /dev/shed/tools", "3 GB before, 5 GB now, and nobody had to stop working.", { look: "df -h /srv/tools" }]], { setup: tools, care: "Without `-r` the volume grows and the filesystem does not notice.", find: "lvm grow bigger enlarge resize volume more space full" }),
      card("vgextend", "vgextend", "Puts another disk into the pool.", [["sudo vgextend", "extend a volume group"], ["POOL", "which pool"], ["DISK", "the new disk"]], [["sudo vgextend shed /dev/vdd", "VFree went up by the new disk.", { look: "sudo vgs shed" }]], { setup: shed, find: "lvm add disk pool more space volume group" }),
      card("lvextend-all", "lvextend +100%FREE", "Gives a volume everything that is left in the pool.", [["sudo lvextend", "extend a logical volume"], ["-r", "resize the filesystem on it too"], ["-l +100%FREE", "a small l: not a size but a share. All that is free"], VOL], [["sudo lvextend -r -l +100%FREE /dev/shed/tools", "The pool is empty, the volume is full size.", { then: "sudo vgs shed" }]], { setup: tools, care: "Think twice. XFS can grow, but it can never shrink again.", find: "lvm all rest everything free grow maximum" })
    ],
    steps: ["vgs", "lvextend", "vgextend", "lvextend-all", "df-h"]
  },
  g6: {
    cards: [
      card("swapon-show", "swapon --show", "Shows the swap areas that are in use.", [["swapon", "about swap"], ["--show", "only show me"]], [["swapon --show", "One area so far, a partition of 2 GB."]], { care: "Swap is disk space that helps out when the memory is full. `free -h` shows both.", find: "swap memory show active ram free" }),
      card("fallocate", "fallocate -l", "Creates a file of a fixed size, at once.", [["sudo fallocate", "reserve the space"], ["-l SIZE", "length, for example 1G"], ["FILE", "the name of the new file"]], [["fallocate -l 200M ballast.bin", "200 MB, in no time.", { then: "ls -lh ballast.bin" }]], { care: "A swap file must be closed to everybody else: `sudo chmod 600 FILE`.", find: "create big file size swap reserve space dummy" }),
      card("mkswap", "mkswap, swapon", "Turns a file into swap, and switches it on.", [["sudo mkswap FILE", "format it as swap"], ["sudo swapon FILE", "use it, from now on"], ["sudo swapoff FILE", "stop using it"]], [["sudo mkswap /extra.swap", "Formatted, and with the second line in use.", { then: ["sudo swapon /extra.swap", "swapon --show"] }]], { list: true, setup: spare, find: "swap format activate enable memory on" }),
      card("swap-fstab", "swap in fstab", "Switches swap on at every boot.", [["/extra.swap", "the file, with its full path"], ["none", "swap has no folder"], ["swap", "the type"], ["defaults", "no special options"], ["0 0", "leave them at zero"]], [["grep swap /etc/fstab", "The swap that is already there uses the same form."]], { file: "/extra.swap  none  swap  defaults  0 0\n", open: "sudo vim /etc/fstab", care: "Test it without a reboot: `sudo swapoff FILE`, then `sudo swapon -a`.", find: "swap permanent boot fstab" })
    ],
    steps: ["swapon-show", "fallocate chmod-640", "mkswap", "swap-fstab tee-a", "reboot"]
  },
  "g-boss": {
    cards: [
      card("lsof", "lsof +L1", "Finds deleted files that still take up space.", [["sudo lsof", "list open files"], ["+L1", "only those without a name in any folder: deleted, but still open"]], [["sudo lsof +L1", "Column 2 is the process that will not let go."]], { setup: async k => { const n = k.big("/var/log/hum.log", 1.4 * k.G); k.proc({ cmd: "hummer --all-night", comm: "hummer", user: "boz", files: [n], rss: 9000 }); await k.sh("rm -f /var/log/hum.log"); }, care: "The space comes back when that process ends. Is it a service? Restart it.", find: "deleted file open space disk full du df differ process holds" }),
      card("vacuum", "journalctl --vacuum-size", "Makes the journal smaller, right now.", [["sudo journalctl", "the log of the system"], ["--vacuum-size=", "throw away the oldest entries, until it has this size:"], ["SIZE", "for example 500M", 1]], [["sudo journalctl --vacuum-size=500M", "It tells you how much it freed. Here there was nothing to do.", { then: "journalctl --disk-usage" }]], { care: "It will grow again. A limit that stays is SystemMaxUse in /etc/systemd/journald.conf.", find: "journal log too big shrink clean delete old space" })
    ],
    steps: ["find-xdev rm", "lsof kill", "vacuum", "fstab mount-a", "reboot"]
  }
};
