#!/bin/sh

LOG="/etc/diagnostics/network.log"

while true; do
    {
	if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 5242880 ]; then
	    mv "$LOG" "$LOG.old"
	fi
	echo
	echo "=================================================="
	echo "$(date)"
	echo "=================================================="

	echo "--- WAN STATUS ---"
	ubus call network.interface.wan status

	echo "--- ROUTES ---"
	ip route

	echo "--- DNS SERVERS ---"
	cat /tmp/resolv.conf.d/resolv.conf.auto 2>&1

	echo "--- PING 1.1.1.1 ---"
	ping -c 2 -W 2 1.1.1.1 2>&1

	echo "--- PING 8.8.8.8 ---"
	ping -c 2 -W 2 8.8.8.8 2>&1

	echo "--- LOCAL DNS ---"
	nslookup google.com 127.0.0.1 2>&1

	echo "--- DIRECT CLOUDFLARE DNS ---"
	nslookup google.com 1.1.1.1 2>&1

	echo "--- RECENT SYSTEM LOG ---"
	logread | tail -n 30

    } >> "$LOG"

sleep 30
done
