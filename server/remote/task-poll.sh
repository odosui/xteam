# How a run is doing, and what it has written since the hub last looked.
# XTEAM_OFFSET is how much of the transcript the hub already has. Only whole
# lines are handed over; `next` is where to ask from the next time.
stream="$task/out/stream.jsonl"
offset="${XTEAM_OFFSET:-0}"
max=1000000

if $SUDO test -f "$task/out/exit"; then
  fact state exited
  fact exit "$($SUDO cat "$task/out/exit" | tr -dc '0-9')"
  fact stderr "$($SUDO grep . "$task/out/stderr.log" 2>/dev/null | tail -1 | cut -c1-300)"
elif [ "$($SUDO docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" = true ]; then
  fact state running
else
  fact state lost
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
if $SUDO test -f "$stream"; then
  $SUDO tail -c "+$((offset + 1))" "$stream" | head -c "$max" > "$tmp"
fi
size="$(wc -c < "$tmp")"
# a last line still being written waits for the next time
if [ "$size" -gt 0 ] && [ -n "$(tail -c 1 "$tmp")" ]; then
  sed -i '$d' "$tmp"
  if [ "$(wc -c < "$tmp")" -eq 0 ] && [ "$size" -ge "$max" ]; then
    # one line longer than everything asked for: skipped, or nothing after
    # it would ever be read
    fact next "$((offset + size))"
    exit 0
  fi
fi
fact next "$((offset + $(wc -c < "$tmp")))"
cat "$tmp"
