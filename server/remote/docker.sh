# Docker: used if it is there, installed if it is not, and set to start with
# the machine, since everything xteam runs here runs in a container.
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Installing it…"
  if command -v apt-get >/dev/null 2>&1; then
    $SUDO apt-get update -qq
    $SUDO apt-get install -y -qq docker.io >/dev/null
    # the builder plugin is a separate package on some releases; without it
    # Docker falls back to the old builder, which still works
    $SUDO apt-get install -y -qq docker-buildx >/dev/null 2>&1 || true
  else
    curl -fsSL https://get.docker.com | $SUDO sh
  fi
else
  echo "Docker is already installed."
fi

if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  $SUDO systemctl enable --now docker >/dev/null 2>&1 || true
fi

# the daemon can take a moment after its first start
tries=0
until $SUDO docker info >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "Docker is installed but its daemon is not answering." >&2
    $SUDO systemctl status docker --no-pager 2>&1 | tail -15 >&2 || true
    exit 21
  fi
  sleep 1
done

version="$($SUDO docker version --format '{{.Server.Version}}')"
fact docker "$version"
echo "Docker $version is running."
