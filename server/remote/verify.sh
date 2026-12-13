# The only real proof that a sign-in works: ask the agent something from
# inside the runner and see that it answers. One short reply each, from
# every agent the machine is signed in to — or only XTEAM_AGENT, when the
# hub names one — on its smallest model unless XTEAM_MODEL names another.
#
# The machine is ready when one of them answers: a teammate of another kind
# finds out for itself, when it is checked.
asked=0
failed=""
for agent in $XTEAM_AGENTS; do
  [ -z "${XTEAM_AGENT:-}" ] || [ "$agent" = "$XTEAM_AGENT" ] || continue
  if ! "${agent}_signed_in"; then
    [ -z "${XTEAM_AGENT:-}" ] || { echo "This machine is not signed in to $("${XTEAM_AGENT}_title")." >&2; exit 24; }
    continue
  fi
  asked=$((asked + 1))
  if ! "${agent}_ask"; then failed="$failed $agent"; fi
done

[ "$asked" -gt 0 ] || { echo "This machine is not signed in to any agent." >&2; exit 24; }
if [ -n "$failed" ]; then
  [ "$(echo $failed | wc -w)" -lt "$asked" ] || exit 31
  names=""
  for agent in $failed; do names="$names $("${agent}_title")"; done
  echo "Not every sign-in works: no answer from$names."
fi
