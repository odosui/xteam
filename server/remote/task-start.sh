# Start a run: Claude Code, headless, in a container of its own that goes on
# whether or not anybody stays connected. It has the workspace, Claude's
# token, and nothing else — no GitHub credentials, no way to the machine.
# Inside that box it may do as it likes, which is why it is a box.
[ -f /etc/xteam/claude.env ] || { echo "This machine has no Claude token." >&2; exit 24; }

$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
$SUDO rm -f "$task/out/exit" "$task/out/stream.jsonl" "$task/out/stderr.log"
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

$SUDO docker run -d --name "$name" --label xteam.role=task \
  --env-file /etc/xteam/claude.env \
  -e GIT_AUTHOR_NAME="$XTEAM_AUTHOR" -e GIT_COMMITTER_NAME="$XTEAM_AUTHOR" \
  -e GIT_AUTHOR_EMAIL="$XTEAM_EMAIL" -e GIT_COMMITTER_EMAIL="$XTEAM_EMAIL" \
  -e XTEAM_MODEL="$XTEAM_MODEL" -e XTEAM_RESUME="${XTEAM_RESUME:-}" \
  -e XTEAM_TIMEOUT="${XTEAM_TIMEOUT:-3600}" \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 2048 \
  -v "$task/work:/work" -v "$task/out:/out" -v "$task/claude:/home/agent/.claude" \
  -v "$task/images:/images:ro" -v "$task/shots:/shots" \
  -w /work "$image" sh -c '
    timeout "$XTEAM_TIMEOUT" claude -p "$(cat /out/prompt.txt)" \
      --model "$XTEAM_MODEL" --output-format stream-json --verbose \
      --dangerously-skip-permissions ${XTEAM_RESUME:+--resume "$XTEAM_RESUME"} \
      > /out/stream.jsonl 2> /out/stderr.log
    echo $? > /out/exit' >/dev/null </dev/null

echo "The run has started."
