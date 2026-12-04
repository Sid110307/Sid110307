# Dotfiles

- `i3`, `i3blocks`, `i3status`, `polybar`, `nvim` (NvChad v2.5), `.bashrc` and friends: copy or link into `~` / `~/.config`.
- `openwrt/`: router config. `manifest.txt` lists the router files to track; `sync.sh` (installed as `/usr/bin/dotfiles-sync`, weekly cron) copies them into `openwrt/root/` and pushes. A validator checks the whole diff (known secret values, MACs, tailnet names, token-like strings, paths outside the manifest) and aborts the push on any hit.
- `windows/`: `link.ps1` symlinks the files under it to their real locations (needs Developer Mode or an admin shell), so editing the original edits the repo.
