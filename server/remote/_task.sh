# Shared by everything that works on a task. Expects, from the hub:
#   XTEAM_TASK    the task's own id: names its folder and its container
#   XTEAM_BRANCH  the branch its work goes on, in every repository
#   XTEAM_REPOS   its repositories, one a line: folder|owner/name|base|mirror
#
# WHERE THINGS ARE, ON THE MACHINE
#
#   /var/lib/xteam/repos/<mirror>.git   a clean copy of each repository. Only
#                                       the hub's own git ever writes to it,
#                                       and it is what gets pushed.
#   /var/lib/xteam/tasks/<task>/work    what the agent sees: a checkout of
#                                       each repository. The agent's to wreck.
#   /var/lib/xteam/tasks/<task>/out     what the agent's run leaves: its
#                                       transcript, how it ended.
#   /var/lib/xteam/tasks/<task>/claude  each agent's own state for this task,
#   /var/lib/xteam/tasks/<task>/codex   so a later run can pick its session
#                                       up. (Its sign-in is the machine's:
#                                       see agent-<kind>.sh.)
#   /var/lib/xteam/tasks/<task>/images  the task's pictures, for the agent
#                                       to look at, read-only.
#   /var/lib/xteam/tasks/<task>/shots   the agent's pictures, for you to
#                                       look at: they go with its summary.
#   /var/lib/xteam/tasks/<task>/meta   the hub's notes. Never shown to the agent.
root=/var/lib/xteam
task="$root/tasks/$XTEAM_TASK"
name="xteam-task-$XTEAM_TASK"
image="xteam-agent:${XTEAM_IMAGE_VERSION:-1}"
# the hub may expect a newer image than this machine has built yet: it is
# built once a check sees that (checkMachine), and a task started before
# then, or one that finishes while it builds, uses the newest one there is
$SUDO docker image inspect "$image" >/dev/null 2>&1 || image="xteam-agent:latest"

# the machine needs no git of its own: the agent image has one

# Git by the hub's own hand, as root, on the clean copies.
#   hubgit <network> <extra docker arguments> <git arguments…>
# Its first line of input is the Authorization header for GitHub, or empty.
# The header is handed over that way and no other, so it is never an
# argument or a setting that a process list or `docker inspect` could show.
hubgit() {
  local net="$1" extra="$2"
  shift 2
  # shellcheck disable=SC2086
  $SUDO docker run --rm -i --user 0 --network "$net" -e GIT_TERMINAL_PROMPT=0 \
    -v "$root/repos:/repos" $extra "$image" sh -c '
      IFS= read -r auth || true
      if [ -n "$auth" ]; then
        export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraheader GIT_CONFIG_VALUE_0="$auth"
      fi
      exec git "$@"' git "$@"
}

# The header that signs in to GitHub with the token, when there is one.
auth() {
  if [ -n "${XTEAM_GH_TOKEN:-}" ]; then
    printf 'Authorization: Basic %s\n' "$(printf 'x-access-token:%s' "$XTEAM_GH_TOKEN" | base64 | tr -d '\n')"
  else
    echo
  fi
}

# The task's repositories, a line each, for `while IFS='|' read -r dir repo base mirror`.
repos() { printf '%s\n' "${XTEAM_REPOS:-}" | grep . || true; }
