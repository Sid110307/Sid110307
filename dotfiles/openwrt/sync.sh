#!/bin/sh
# Copies the files listed in manifest.txt from this router into dotfiles/openwrt/root and pushes.
# Install: cp sync.sh /usr/bin/dotfiles-sync; cron: 0 5 * * 0 /usr/bin/dotfiles-sync
# Use --dry-run to only show what would change.

REPO=/root/.dotfiles-sync
URL=https://github.com/Sid110307/Sid110307.git
SUB=dotfiles/openwrt
DRY=0
[ "$1" = "--dry-run" ] && DRY=1

DENY='(^|/)(playit\.env|blockpage\.(conf|pin)|passwd|acl|hosts\.yml|authorized_keys|id_[a-z0-9]+)$'
SECRET='(password|passwd|psk|secret|token|api[_-]?key|private[_-]?key|authkey)[[:space:]=:]+["'"'"']?[A-Za-z0-9+/_.@-]{6,}'
LEAK='([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}|\.ts\.net|BEGIN [A-Z ]*PRIVATE KEY'

git_() { git -C "$REPO" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=60 -c credential.helper='!/usr/bin/gh auth git-credential' "$@"; }

if [ ! -d "$REPO/.git" ]; then
	rm -rf "$REPO"
	git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=60 -c credential.helper='!/usr/bin/gh auth git-credential' clone -q --depth 1 --filter=blob:none --sparse "$URL" "$REPO" || exit 1
	git_ sparse-checkout set "$SUB" || exit 1
	git_ config user.name Sid110307
	git_ config user.email Sid110307@users.noreply.github.com
else
	git_ fetch -q --depth 1 origin || exit 1
	git_ reset -q --hard FETCH_HEAD || exit 1
fi

MANIFEST="$REPO/$SUB/manifest.txt"
[ -r "$MANIFEST" ] || { echo "no manifest"; exit 1; }

rm -rf "$REPO/$SUB/root"
grep -v -e '^#' -e '^$' "$MANIFEST" | while read -r f; do
	[ -f "$f" ] || { echo "skip (missing): $f"; continue; }
	if echo "$f" | grep -qE "$DENY"; then echo "skip (denied): $f"; continue; fi
	if grep -qiE "$SECRET" "$f" || grep -qE "$LEAK" "$f"; then echo "skip (looks sensitive): $f"; continue; fi
	mkdir -p "$REPO/$SUB/root$(dirname "$f")"
	cp -p "$f" "$REPO/$SUB/root$f"
done

git_ add -A "$SUB"
if git_ diff --cached --quiet; then echo "no changes"; exit 0; fi
git_ diff --cached --stat

# Validator: runs on exactly what would be pushed. Any hit aborts with nothing committed.
fail() { echo "VALIDATION FAILED: $1"; git_ reset -q; logger -t dotfiles-sync "validation failed: $1"; exit 1; }

KNOWN=$(mktemp)
trap 'rm -f "$KNOWN"' EXIT
{
	for f in /etc/blockpage.conf /opt/stardew/playit.env; do
		[ -r "$f" ] && sed -n 's/^[^#=]*=//p' "$f" | tr -d "\"'"
	done
	[ -r /etc/blockpage.pin ] && cat /etc/blockpage.pin
	[ -r /root/.config/gh/hosts.yml ] && sed -n 's/.*oauth_token:[[:space:]]*//p' /root/.config/gh/hosts.yml
	sed -n "s/^[[:space:]]*option \(password\|key\|psk\|username\)[[:space:]]*'\(.*\)'/\2/p" /etc/config/network /etc/config/wireless 2>/dev/null
	[ -r /etc/routerbox/passwd ] && cut -d: -f2- /etc/routerbox/passwd
} | awk 'length($0) >= 6' > "$KNOWN"

ADDED=$(mktemp)
git_ diff --cached -U0 | grep '^+' | grep -v '^+++' > "$ADDED"

git_ diff --cached --name-only | while read -r p; do
	case "$p" in
		"$SUB"/root/*) grep -qxF "${p#$SUB/root}" "$MANIFEST" || { echo "outside manifest: $p"; exit 1; } ;;
		*) echo "outside root/: $p"; exit 1 ;;
	esac
done || { rm -f "$ADDED"; fail "staged path not in manifest"; }

[ -s "$KNOWN" ] && grep -qFf "$KNOWN" "$ADDED" && { rm -f "$ADDED"; fail "a known secret value is in the diff"; }
grep -qiE "$SECRET" "$ADDED" && { rm -f "$ADDED"; fail "secret-looking assignment"; }
grep -qE "$LEAK" "$ADDED" && { rm -f "$ADDED"; fail "MAC address, tailnet name or private key"; }
grep -qE 'tskey-|ghp_[A-Za-z0-9]{20}|github_pat_|xox[bap]-|AKIA[0-9A-Z]{12}' "$ADDED" && { rm -f "$ADDED"; fail "known token format"; }
grep -oE '[A-Za-z0-9+_=-]{32,}' "$ADDED" | grep -E '[0-9]' | grep -qE '[A-Za-z]' && { rm -f "$ADDED"; fail "long token-like string"; }
rm -f "$ADDED"
echo "validation passed"

[ "$DRY" = 1 ] && { git_ reset -q; exit 0; }
git_ commit -q -m "Sync router config" || exit 1
git_ push -q || exit 1
echo "pushed"
