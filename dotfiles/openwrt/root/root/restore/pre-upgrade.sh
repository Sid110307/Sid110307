#!/bin/sh
# Full backup to /tmp, then a minimal keep-list for sysupgrade (the boot partition is only 64 MB).
D=/root/restore
grep -q "minimal keep-list" /etc/sysupgrade.conf || cp /etc/sysupgrade.conf $D/sysupgrade.conf.full
apk info | sort > $D/apk-installed.txt
grep -v "^#" /etc/apk/world | sort > $D/apk-world.txt
pip freeze > $D/pip-freeze.txt 2>/dev/null
docker images --format "{{.Repository}}:{{.Tag}}" > $D/docker-images.txt
for s in /etc/init.d/*; do "$s" enabled 2>/dev/null && basename "$s"; done > $D/enabled-services.txt
docker stop $(docker ps -q) 2>/dev/null
sync
sysupgrade -b /tmp/pre-upgrade-backup.tgz && ls -la /tmp/pre-upgrade-backup.tgz
printf "# minimal keep-list; full copy in %s/sysupgrade.conf.full\n" "$D" > /etc/sysupgrade.conf
echo "Copy /tmp/pre-upgrade-backup.tgz to the PC and check its hash before running sysupgrade."
