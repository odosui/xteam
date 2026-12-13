# Start a run: the task's agent (XTEAM_AGENT: claude, codex), headless, in a
# container of its own that goes on whether or not anybody stays connected.
# It has the workspace, the agent's credentials, and nothing else — no
# GitHub credentials, no way to the machine. Inside that box it may do as it
# likes, which is why it is a box. What differs from agent to agent is in
# agent-<kind>.sh.
"${XTEAM_AGENT}_signed_in" || { echo "This machine is not signed in to $("${XTEAM_AGENT}_title")." >&2; exit 24; }

$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
$SUDO rm -f "$task/out/exit" "$task/out/stream.jsonl" "$task/out/stderr.log"
# the agent's own state for this task, kept from run to run
$SUDO mkdir -p "$task/$XTEAM_AGENT"
$SUDO chown 1000:1000 "$task/$XTEAM_AGENT"
# put there by task-images; made here too, for a mount needs something to mount
$SUDO mkdir -p "$task/images"
# where the agent leaves pictures for the review (see task-shots); kept from
# run to run, like the workspace
$SUDO mkdir -p "$task/shots"
$SUDO chown 1000:1000 "$task/shots"

# written here rather than in task-prepare: what it says depends on what
# preparing found
printf '%s' "$XTEAM_PROMPT_B64" | base64 -d | $SUDO tee "$task/out/prompt.txt" >/dev/null
$SUDO chown 1000:1000 "$task/out/prompt.txt"

# shellcheck disable=SC2046
$SUDO docker run -d --name "$name" --label xteam.role=task \
  $("${XTEAM_AGENT}_task_args") \
  -e GIT_AUTHOR_NAME="$XTEAM_AUTHOR" -e GIT_COMMITTER_NAME="$XTEAM_AUTHOR" \
  -e GIT_AUTHOR_EMAIL="$XTEAM_EMAIL" -e GIT_COMMITTER_EMAIL="$XTEAM_EMAIL" \
  -e XTEAM_MODEL="$XTEAM_MODEL" -e XTEAM_RESUME="${XTEAM_RESUME:-}" \
  -e XTEAM_TIMEOUT="${XTEAM_TIMEOUT:-3600}" \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 2048 \
  -v "$task/work:/work" -v "$task/out:/out" \
  -v "$task/images:/images:ro" -v "$task/shots:/shots" \
  -w /work "$image" sh -c "$("${XTEAM_AGENT}_task_run")
echo \$? > /out/exit" >/dev/null </dev/null

echo "The run has started."
