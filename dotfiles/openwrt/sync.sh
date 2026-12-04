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

git_() { git -C "$REPO" -c credential.helper='!/usr/bin/gh auth git-credential' "$@"; }

if [ ! -d "$REPO/.git" ]; then
	rm -rf "$REPO"
	timeout 180 git -c credential.helper='!/usr/bin/gh auth git-credential' clone -q --depth 1 --filter=blob:none --sparse "$URL" "$REPO" || exit 1
	git_ sparse-checkout set "$SUB" || exit 1
	git_ config user.name Sid110307
	git_ config user.email Sid110307@users.noreply.github.com
else
	git_ reset -q --hard
	timeout 180 git_ pull -q --rebase || exit 1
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
[ "$DRY" = 1 ] && { git_ reset -q; exit 0; }
git_ commit -q -m "Sync router config" || exit 1
timeout 180 git_ push -q || exit 1
echo "pushed"
