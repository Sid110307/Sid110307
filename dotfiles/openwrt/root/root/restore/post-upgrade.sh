#!/bin/sh
# Run after a firmware upgrade, once the extroot partition is back and the PC backup is unpacked into /overlay/staging:
#   cat backup.tgz | ssh root@router "tar -C /overlay/staging -xzf -"
D=/root/restore
cd /overlay/staging || exit 1
tar cf - --exclude=./boot --exclude=./etc/uci-defaults . | tar -C / -xf -

# packages that were installed before
sed "s/[=<>~].*//" $D/apk-world.txt | sort -u | while read -r p; do
	case "$p" in kernel|kmod-*|base-files|"") continue;; esac
	apk info -e "$p" >/dev/null 2>&1 || echo "$p"
done > /tmp/missing-pkgs
[ -s /tmp/missing-pkgs ] && apk add $(cat /tmp/missing-pkgs)
pip install homeassistant-cli tplinkrouterc6u dateparser requests pycryptodome psutil netdisco macaddress trash-cli ruamel.yaml

# services that were enabled before (apk installs them disabled)
while read -r s; do
	[ -x "/etc/init.d/$s" ] && ! "/etc/init.d/$s" enabled </dev/null && "/etc/init.d/$s" enable </dev/null && echo "enabled $s"
done < $D/enabled-services.txt

# Stardew: the weekly backup leaves out the game Content folder, and the server crash-loops without it
stardew=1
if [ ! -d /opt/stardew/game/Content ]; then
	stardew=0
	echo "Stardew skipped: /opt/stardew/game/Content is missing. From the PC run:"
	echo "  scp -r \"D:/Stardew Valley/Content\" root@router:/opt/stardew/game/   then run this script again"
fi
[ $stardew = 1 ] && docker build --network host -t stardew-host /opt/stardew
for d in /opt/caddy /opt/homeassistant /opt/paperless /opt/stardew; do
	[ "$d" = /opt/stardew ] && [ $stardew = 0 ] && continue
	f=$(cd $d && ls compose.yaml compose.yml docker-compose.yml 2>/dev/null | head -1)
	[ -n "$f" ] && (cd $d && docker compose -f "$f" up -d --build)
done
echo "Done. Reboot once, then run the checks in /root/AGENTS.md (firmware upgrade procedure, step 5)."
