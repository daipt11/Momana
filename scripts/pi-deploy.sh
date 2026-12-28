#!/usr/bin/env bash
# Build Momana Lite on this machine and ship it to the Raspberry Pi (1GB RAM: never build there).
#   scripts/pi-deploy.sh [user@host]      default: pi@raspi.local
# First run installs the systemd user unit. A build that does not come up is rolled back.
# Needs on the Pi: ~/.local/node (Node >= 24, arm64), `loginctl enable-linger`.
set -euo pipefail
HOST=${1:-pi@raspi.local}
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Uncommitted changes; commit first." >&2; exit 1; }
SHA=$(git rev-parse --short=8 HEAD)

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
rm -rf .next
DATA_DIR=$tmp npm run build >"$tmp/build.log" 2>&1 || { tail -40 "$tmp/build.log" >&2; exit 1; }
OUT=.next/standalone
test -f $OUT/custom-server.js
# Native addons in here are built for this machine. Node >= 24 uses node:sqlite, images are unoptimized.
rm -rf $OUT/node_modules/better-sqlite3 $OUT/node_modules/@img $OUT/node_modules/sharp
if find $OUT -name '*.node' | grep .; then echo "Native addon left in the bundle, it cannot run on the Pi" >&2; exit 1; fi
echo "$SHA" >$OUT/DEPLOYED_COMMIT

ssh "$HOST" 'mkdir -p ~/momana-lite.new ~/.config/systemd/user'
rsync -az --delete $OUT/ "$HOST:momana-lite.new/"
rsync -a scripts/pi.service "$HOST:.config/systemd/user/momana.service"

ssh "$HOST" 'bash -s' <<'REMOTE'
set -euo pipefail
cd ~
exec 9>~/.momana-deploy.lock; flock -n 9 || { echo "Another deploy is running" >&2; exit 1; }
healthy() { # API up and a page can load its JS
  local js
  for _ in $(seq 60); do
    js=$(curl -fsS -m10 localhost:20128/login 2>/dev/null | grep -oE '/_next/static/[^"]+\.js' | head -1 || true)
    [ -n "$js" ] && curl -fsS -m10 -o /dev/null "localhost:20128$js" &&
      curl -fsS -m10 -o /dev/null localhost:20128/api/health && return 0
    sleep 1
  done
  return 1
}
systemctl --user daemon-reload
systemctl --user stop momana 2>/dev/null || true
if [ -f ~/.momana/db/data.sqlite ]; then
  rm -rf ~/momana-db.prev; (umask 077; mkdir ~/momana-db.prev); cp -a ~/.momana/db/data.sqlite* ~/momana-db.prev/
fi
rm -rf momana-lite.prev; [ ! -d momana-lite ] || mv momana-lite momana-lite.prev
mv momana-lite.new momana-lite
systemctl --user enable --now momana 2>/dev/null || true
if healthy; then echo "OK: $(cat momana-lite/DEPLOYED_COMMIT) is running"; exit 0; fi

journalctl --user-unit momana -n 30 --no-pager >&2 || true
systemctl --user stop momana || true
[ -d momana-lite.prev ] || { echo "First deploy did not come up" >&2; exit 1; }
rm -rf momana-lite.failed; mv momana-lite momana-lite.failed; mv momana-lite.prev momana-lite
if [ -d ~/momana-db.prev ]; then rm -f ~/.momana/db/data.sqlite*; cp -a ~/momana-db.prev/* ~/.momana/db/; fi
systemctl --user start momana
healthy && echo "New build did not come up, ROLLED BACK (kept in ~/momana-lite.failed)" >&2 || echo "New build AND the old one did not come up" >&2
exit 1
REMOTE
