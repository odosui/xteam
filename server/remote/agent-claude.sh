# CLAUDE CODE, as the hub runs it. Every kind of agent defines the same
# functions, named for it (see agent-codex.sh for the other):
#   <kind>_title        its name, for people
#   <kind>_signed_in    whether the machine has its credentials
#   <kind>_runner_args  docker run arguments for the runner container
#   <kind>_runner_ready made ready inside the runner, once it is up
#   <kind>_task_args    docker run arguments for a task's container
#   <kind>_task_run     what that container runs: the prompt is in
#                       /out/prompt.txt; the transcript, one JSON line per
#                       event, goes to /out/stream.jsonl and the rest to
#                       /out/stderr.log. XTEAM_MODEL, XTEAM_RESUME (a session
#                       to carry on, or empty) and XTEAM_TIMEOUT are set.
#   <kind>_ask          ask XTEAM_MODEL (or the smallest) one short question
#                       from the runner: facts <kind>_answered and
#                       <kind>_model when it answers, and why not on
#                       standard error when it does not
# The arguments are printed and split on spaces: none may hold one.
#
# The token comes from `claude setup-token` and lives in
# /etc/xteam/claude.env, which only root can read; containers get it in
# their environment. Each task keeps Claude's state in its own folder.

claude_title() { echo Claude; }

claude_signed_in() { $SUDO test -s /etc/xteam/claude.env; }

claude_runner_args() {
  if claude_signed_in; then echo "--env-file /etc/xteam/claude.env"; fi
  echo "-v xteam-claude:/home/agent/.claude"
}

claude_runner_ready() { :; }

claude_task_args() {
  echo "--env-file /etc/xteam/claude.env -v $task/claude:/home/agent/.claude"
}

claude_task_run() {
  cat <<'RUN'
timeout "$XTEAM_TIMEOUT" claude -p "$(cat /out/prompt.txt)" \
  --model "$XTEAM_MODEL" --output-format stream-json --verbose \
  --dangerously-skip-permissions ${XTEAM_RESUME:+--resume "$XTEAM_RESUME"} \
  > /out/stream.jsonl 2> /out/stderr.log
RUN
}

claude_ask() {
  local out line answer model
  out="$($SUDO docker exec xteam-runner claude -p 'Reply with the single word: ready' --model "${XTEAM_MODEL:-haiku}" --output-format json 2>&1)" || true
  line="$(printf '%s\n' "$out" | $SUDO docker exec -i xteam-runner jq -r '
    if .is_error then "ERR\t" + ((.result // "unknown error") | gsub("[\\n\\t]"; " "))
    else "OK\t" + ((.result // "") | gsub("[\\n\\t]"; " ")) + "\t" + ((.modelUsage // {}) | keys | join(", ")) end' 2>/dev/null | tail -1)" || line=""
  case "$line" in
    OK*)
      answer="$(printf '%s' "$line" | cut -f2)"
      model="$(printf '%s' "$line" | cut -f3)"
      fact claude_answered "$answer"
      fact claude_model "$model"
      echo "Claude answered “$answer” from this machine." ;;
    ERR*)
      fact claude_answered ""
      echo "Claude refused the request: $(printf '%s' "$line" | cut -f2)" >&2
      return 30 ;;
    *)
      fact claude_answered ""
      printf '%s\n' "$out" | tail -5 >&2
      echo "Claude did not answer." >&2
      return 31 ;;
  esac
}
