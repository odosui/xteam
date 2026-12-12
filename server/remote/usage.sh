# How much of the account's limits are used. Claude Code reports it in the
# stream of every run, so ask the smallest model the shortest question from
# the runner and pass on only that report.
name="xteam-runner"
out="$($SUDO docker exec "$name" claude -p 'Reply with the single word: ok' --model haiku --output-format stream-json --verbose 2>&1)" || true

line="$(printf '%s\n' "$out" | grep '"type":"rate_limit_event"' | tail -1)" || line=""
if [ -n "$line" ]; then
  printf '::usage %s\n' "$line"
  echo "Claude reported the account's usage."
else
  # why not, in Claude's words when it ended with some
  why="$(printf '%s\n' "$out" | grep '"type":"result"' | tail -1 | $SUDO docker exec -i "$name" jq -r '.result // empty' 2>/dev/null | tr '\n\t' '  ')" || why=""
  [ -n "$why" ] || why="$(printf '%s\n' "$out" | tail -1)"
  echo "Claude did not report the account's usage: ${why:-no answer}" >&2
  exit 32
fi
