#!/bin/sh
D=/root/restore
sed 's/[=<>~].*//' $D/apk-world.txt | sort -u | while read -r p; do
	case "$p" in kernel|kmod-*|base-files|"") continue;; esac
	apk info -e "$p" >/dev/null 2>&1 || echo "$p"
done > /tmp/missing-pkgs
[ -s /tmp/missing-pkgs ] && apk add $(cat /tmp/missing-pkgs)
pip install -r $D/pip-freeze.txt
for d in /opt/caddy /opt/homeassistant /opt/paperless /opt/stardew; do
	f=$(cd $d && ls compose.yaml compose.yml docker-compose.yml 2>/dev/null | head -1)
	[ -n "$f" ] && (cd $d && docker compose -f "$f" up -d --build)
done
