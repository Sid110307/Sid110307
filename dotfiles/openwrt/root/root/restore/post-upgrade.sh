#!/bin/sh
# After the new image boots, the extroot partition is recreated and the PC backup is unpacked into /overlay/staging:
#   cat backup.tgz | ssh root@router "tar -C /overlay/staging -xzf -"
D=/root/restore
cd /overlay/staging || exit 1
tar cf - --exclude=./boot --exclude=./etc/uci-defaults . | tar -C / -xf -
sed "s/[=<>~].*//" $D/apk-world.txt | sort -u | while read -r p; do
	case "$p" in kernel|kmod-*|base-files|"") continue;; esac
	apk info -e "$p" >/dev/null 2>&1 || echo "$p"
done > /tmp/missing-pkgs
[ -s /tmp/missing-pkgs ] && apk add $(cat /tmp/missing-pkgs)
pip install homeassistant-cli tplinkrouterc6u dateparser requests pycryptodome psutil netdisco macaddress trash-cli ruamel.yaml
docker build --network host -t stardew-host /opt/stardew
for d in /opt/caddy /opt/homeassistant /opt/paperless /opt/stardew; do
	f=$(cd $d && ls compose.yaml compose.yml docker-compose.yml 2>/dev/null | head -1)
	[ -n "$f" ] && (cd $d && docker compose -f "$f" up -d --build)
done
