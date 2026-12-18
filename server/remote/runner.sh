# The container that is always there: started now, restarted by Docker after
# a crash or a reboot. The agents are asked their questions in it (verify,
# usage), as an unprivileged user, with the credentials of each agent the
# machine is signed in to (see agent-<kind>.sh) and their state on volumes.
tag="xteam-agent:${XTEAM_IMAGE_VERSION:-1}"
name="xteam-runner"

signed=""
for agent in $XTEAM_AGENTS; do
  if "${agent}_signed_in"; then signed="$signed $agent"; fi
done
[ -n "$signed" ] || { echo "This machine is not signed in to any agent." >&2; exit 24; }

args=""
for agent in $XTEAM_AGENTS; do args="$args $("${agent}_runner_args")"; done

# replaced rather than reused, so a new token or a new image takes effect
$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
# shellcheck disable=SC2086
$SUDO docker run -d --name "$name" \
  --restart unless-stopped \
  $args \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 1024 \
  -v xteam-work:/work \
  --label xteam.role=runner \
  "$tag" >/dev/null

tries=0
until [ "$($SUDO docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" = true ]; do
  tries=$((tries + 1))
  [ "$tries" -lt 20 ] || { echo "The runner container did not stay up." >&2; $SUDO docker logs --tail 20 "$name" >&2 || true; exit 25; }
  sleep 0.5
done
for agent in $XTEAM_AGENTS; do "${agent}_runner_ready"; done

fact runner running
echo "The runner container is up, and set to restart with the machine."
