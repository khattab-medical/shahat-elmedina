#!/bin/sh
# Deploy شحات المدينة to GitHub Pages (repo khattab-medical/shahat-elmedina, Pages from main).
# The token is read from a file and handed to git through an askpass helper; it is
# never printed, echoed or written into the repo.
#   BC_TOKEN_FILE=/path/to/token ./deploy-github.sh
set -e
cd "$(dirname "$0")"
TOKEN_FILE=${BC_TOKEN_FILE:-$HOME/.bc-github-token}
if [ ! -f "$TOKEN_FILE" ]; then
  echo "no token file at $TOKEN_FILE (set BC_TOKEN_FILE)" >&2
  exit 1
fi
ASKPASS=/tmp/bc-askpass.sh
printf '#!/bin/sh\ncat %s\n' "$TOKEN_FILE" > "$ASKPASS"
chmod 700 "$ASKPASS"
export GIT_ASKPASS="$ASKPASS" GIT_TERMINAL_PROMPT=0
git add -A
git -c user.name="Instinct Agent" -c user.email="agent@instinct.com" \
  commit -m "deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)" || echo "nothing new to commit"
git push origin main
echo "pushed: $(git log --oneline -1)"
