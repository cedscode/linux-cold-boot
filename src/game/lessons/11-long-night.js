import { card } from "./card.js";

export default {
  "z-boss": {
    cards: [
      card("first-look", "first look", "Five questions for a server that is in trouble.", [["df -h", "is a disk full?"], ["systemctl --failed", "is a service broken?"], ["journalctl -b -p err", "what do the logs complain about?"], ["ip -br a", "is the network there?"], ["sudo ss -tlnp", "who is listening?"]], [["df -h /", "Always first. A full disk breaks everything else."]], { list: true, care: "One problem at a time. After every repair, ask all five again.", find: "where to start broken server checklist trouble everything help emergency" }),
      card("disable-now", "disable --now", "Stops a service, now and for every boot.", [["sudo systemctl", "talk to systemd, which runs all services"], ["disable", "do not start it at boot"], ["--now", "and stop it right away"], ["SERVICE", "its name"]], [["sudo systemctl disable --now chronyd", "Off, and it stays off.", { then: ["systemctl is-active chronyd", "systemctl is-enabled chronyd"], quiet: true }]], { care: "You only see a process? `systemctl status PID` tells you which service it belongs to.", find: "stop service forever off boot remove autostart" }),
      card("httpd-t", "httpd -t", "Checks the config of the web server for mistakes.", [["sudo httpd", "the web server itself"], ["-t", "only test the files"]], [["sudo httpd -t", "The file, the line, and the word it does not know.", { code: 1 }]], { setup: k => k.sh("dnf install -y httpd", "sed -i 's/^Listen/Lisen/' /etc/httpd/conf/httpd.conf"), care: "\"Syntax OK\" is what you want to read. Repair one mistake, then test again: it always stops at the first one.", find: "apache config check syntax test mistake web server start" })
    ],
    steps: ["disable-now first-look", "df-h find-xdev", "httpd-t restorecon", "fw-permanent", "nmcli-mod nmcli-up", "blkid fstab", "usermod-s usermod-U", "reboot"]
  }
};
