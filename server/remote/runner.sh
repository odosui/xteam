# The container that is always there: started now, restarted by Docker after
# a crash or a reboot. Claude Code runs inside it, as an unprivileged user,
# with the token in its environment and its state on two volumes.
tag="xteam-agent:${XTEAM_IMAGE_VERSION:-1}"
name="xteam-runner"

$SUDO test -s /etc/xteam/claude.env || { echo "There is no Claude token on this machine." >&2; exit 24; }

# replaced rather than reused, so a new token or a new image takes effect
$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
$SUDO docker run -d --name "$name" \
  --restart unless-stopped \
  --env-file /etc/xteam/claude.env \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 1024 \
  -v xteam-claude:/home/agent/.claude \
  -v xteam-work:/work \
  --label xteam.role=runner \
  "$tag" >/dev/null

tries=0
until [ "$($SUDO docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" = true ]; do
  tries=$((tries + 1))
  [ "$tries" -lt 20 ] || { echo "The runner container did not stay up." >&2; $SUDO docker logs --tail 20 "$name" >&2 || true; exit 25; }
  sleep 0.5
done

fact runner running
echo "The runner container is up, and set to restart with the machine."
