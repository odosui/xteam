# CODEX, as the hub runs it. The functions every kind of agent defines are
# described in agent-claude.sh.
#
# Codex keeps its sign-in in a file, auth.json, which it also writes: a
# ChatGPT sign-in is refreshed as it is used. So there is one, for the whole
# machine, in /etc/xteam/codex — /etc/xteam is root's alone, the folder
# itself belongs to the agents' user — and every container mounts that
# folder at ~/.codex-auth, with ~/.codex/auth.json a link into it. The rest
# of ~/.codex, sessions included, is the task's own.

codex_title() { echo Codex; }

codex_signed_in() { $SUDO test -s /etc/xteam/codex/auth.json; }

# where the sign-in lives, made before anything mounts it
codex_home() {
  $SUDO mkdir -p /etc/xteam/codex
  $SUDO chmod 700 /etc/xteam /etc/xteam/codex
  $SUDO chown 1000:1000 /etc/xteam/codex
}

codex_runner_args() {
  codex_home
  echo "-v /etc/xteam/codex:/home/agent/.codex-auth -v xteam-codex:/home/agent/.codex"
}

codex_runner_ready() {
  $SUDO docker exec xteam-runner ln -sfn /home/agent/.codex-auth/auth.json /home/agent/.codex/auth.json
}

codex_task_args() {
  codex_home
  echo "-v /etc/xteam/codex:/home/agent/.codex-auth -v $task/codex:/home/agent/.codex"
}

# no sandbox of Codex's own: the container is the sandbox. The workspace
# holds the repositories rather than being one, hence the git check skipped.
codex_task_run() {
  cat <<'RUN'
ln -sfn /home/agent/.codex-auth/auth.json /home/agent/.codex/auth.json
set -- --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox
[ "$XTEAM_MODEL" = default ] || set -- "$@" --model "$XTEAM_MODEL"
if [ -n "$XTEAM_RESUME" ]; then set -- exec resume "$@" "$XTEAM_RESUME" -; else set -- exec "$@" -; fi
timeout "$XTEAM_TIMEOUT" codex "$@" < /out/prompt.txt > /out/stream.jsonl 2> /out/stderr.log
RUN
}

codex_ask() {
  local model="${XTEAM_MODEL:-default}" out line answer
  set -- exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox --ephemeral
  [ "$model" = default ] || set -- "$@" --model "$model"
  out="$($SUDO docker exec xteam-runner codex "$@" 'Reply with the single word: ready' 2>&1 </dev/null)" || true
  # its last word, or why it failed; the lines that are not events are logs
  line="$(printf '%s\n' "$out" | $SUDO docker exec -i xteam-runner jq -rRs '
    [split("\n")[] | fromjson? | select(type == "object")] as $e
    | ([$e[] | select(.type == "item.completed" and .item.type == "agent_message") | .item.text] | last) as $said
    | ([$e[] | select(.type == "turn.failed") | .error.message] | last) as $failed
    | ([$e[] | select(.type == "error") | .message] | last) as $trouble
    | if $failed then "ERR\t" + ($failed | gsub("[\\n\\t]"; " "))
      elif $said then "OK\t" + ($said | gsub("[\\n\\t]"; " "))
      elif $trouble then "ERR\t" + ($trouble | gsub("[\\n\\t]"; " "))
      else empty end' 2>/dev/null | tail -1)" || line=""
  case "$line" in
    OK*)
      answer="$(printf '%s' "$line" | cut -f2)"
      fact codex_answered "$answer"
      if [ "$model" = default ]; then fact codex_model ""; else fact codex_model "$model"; fi
      echo "Codex answered “$answer” from this machine." ;;
    ERR*)
      fact codex_answered ""
      echo "Codex refused the request: $(printf '%s' "$line" | cut -f2 | cut -c1-400)" >&2
      return 30 ;;
    *)
      fact codex_answered ""
      printf '%s\n' "$out" | tail -5 >&2
      echo "Codex did not answer." >&2
      return 31 ;;
  esac
}
