#!/usr/bin/env bash
# A local container that stands in for a VPS: Ubuntu, systemd, SSH on a port
# of this machine. Add it in the UI exactly as you would a remote host.
#
#   scripts/dev-vps.sh up       build and start it, print how to reach it
#   scripts/dev-vps.sh down     stop and remove it (its Docker data is kept)
#   scripts/dev-vps.sh reset    remove it and everything in it
#   scripts/dev-vps.sh ssh      open a shell in it over SSH

set -euo pipefail # exit on error, unset variable, or failed pipe

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${XTEAM_VPS_NAME:-xteam-dev-vps}"
PORT="${XTEAM_VPS_PORT:-2222}"
STATE="$ROOT/.dev/vps"
KEY="$STATE/id_ed25519"

ssh_opts=(-i "$KEY" -p "$PORT" -o IdentitiesOnly=yes -o StrictHostKeyChecking=no
          -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR)

up() {
  mkdir -p "$STATE"
  [ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C xteam-dev-vps -f "$KEY"

  # --load: with a container-driver builder, a build otherwise stays in the
  # build cache and never becomes an image
  docker build -q --load -t xteam-dev-vps "$ROOT/dev/vps" >/dev/null

  if ! docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
    # privileged, because the box runs its own Docker inside, as a VPS would.
    # Where that Docker keeps images and layers sits on volumes: its overlay
    # filesystem cannot be stacked on this container's own
    docker run -d --name "$NAME" --hostname "$NAME" --privileged \
      -p "127.0.0.1:$PORT:22" \
      -v "$NAME-docker:/var/lib/docker" \
      -v "$NAME-containerd:/var/lib/containerd" \
      xteam-dev-vps >/dev/null
  else
    docker start "$NAME" >/dev/null
  fi

  docker exec -i "$NAME" sh -c 'cat > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys' < "$KEY.pub"

  for _ in $(seq 1 40); do
    if ssh "${ssh_opts[@]}" -o ConnectTimeout=2 root@127.0.0.1 true 2>/dev/null; then
      cat <<MSG
The dev VPS is up. Add it in the UI with:

  Host      127.0.0.1
  Port      $PORT
  User      root
  Key file  $KEY
MSG
      return
    fi
    sleep 0.5
  done
  echo "The container started but SSH never answered on port $PORT." >&2
  docker logs --tail 20 "$NAME" >&2 || true
  exit 1
}

case "${1:-up}" in
  up) up ;;
  down) docker rm -f "$NAME" >/dev/null 2>&1 || true; echo "Removed $NAME." ;;
  reset)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker volume rm "$NAME-docker" "$NAME-containerd" >/dev/null 2>&1 || true
    echo "Removed $NAME and its Docker data." ;;
  ssh) shift; exec ssh "${ssh_opts[@]}" root@127.0.0.1 "$@" ;;
  *) echo "usage: $0 up|down|reset|ssh" >&2; exit 2 ;;
esac
