# The only real proof that the login works: ask Claude something from inside
# the runner and see that it answers. One short reply, on the smallest model
# unless XTEAM_MODEL names another.
name="xteam-runner"
out="$($SUDO docker exec "$name" claude -p 'Reply with the single word: ready' --model "${XTEAM_MODEL:-haiku}" --output-format json 2>&1)" || true

line="$(printf '%s\n' "$out" | $SUDO docker exec -i "$name" jq -r '
  if .is_error then "ERR\t" + ((.result // "unknown error") | gsub("[\\n\\t]"; " "))
  else "OK\t" + ((.result // "") | gsub("[\\n\\t]"; " ")) + "\t" + ((.modelUsage // {}) | keys | join(", ")) end' 2>/dev/null | tail -1)" || line=""

case "$line" in
  OK*)
    answer="$(printf '%s' "$line" | cut -f2)"
    model="$(printf '%s' "$line" | cut -f3)"
    fact answered "$answer"
    [ -z "$model" ] || fact model "$model"
    echo "Claude answered “$answer” from this machine." ;;
  ERR*)
    echo "Claude refused the request: $(printf '%s' "$line" | cut -f2)" >&2
    exit 30 ;;
  *)
    echo "Claude did not answer." >&2
    printf '%s\n' "$out" | tail -5 >&2
    exit 31 ;;
esac
