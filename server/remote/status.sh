# A look at a machine that is already set up: is the runner still there?
if ! command -v docker >/dev/null 2>&1 || ! $SUDO docker info >/dev/null 2>&1; then
  fact runner no-docker
  echo "Docker is not running on this machine."
  exit 0
fi
state="$($SUDO docker inspect -f '{{.State.Status}}' xteam-runner 2>/dev/null | head -1)" || true
[ -n "$state" ] || state=absent
fact runner "$state"
if $SUDO test -s /etc/xteam/claude.env; then fact login yes; else fact login no; fi
fact uptime "$(uptime -p 2>/dev/null | sed 's/^up //' || echo '?')"
echo "Runner: $state."
