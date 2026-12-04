#!/bin/sh
D=/root/restore
cp /etc/apk/world $D/apk-world.txt
apk info | sort > $D/apk-installed.txt
pip list --format=freeze > $D/pip-freeze.txt 2>/dev/null
docker images --format '{{.Repository}}:{{.Tag}}' > $D/docker-images.txt
for s in /etc/init.d/*; do "$s" enabled 2>/dev/null && basename "$s"; done > $D/enabled-services.txt
docker stop $(docker ps -q) 2>/dev/null
sync
sysupgrade -b /tmp/pre-upgrade-backup.tgz && ls -la /tmp/pre-upgrade-backup.tgz
