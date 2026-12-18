# Is this machine signed in to each kind of agent? Only whether, never with
# what. `login` is whether it is signed in to any.
any=no
for agent in $XTEAM_AGENTS; do
  if "${agent}_signed_in"; then
    fact "${agent}_login" yes
    any=yes
    echo "Signed in to $("${agent}_title")."
  else
    fact "${agent}_login" no
  fi
done
fact login "$any"
[ "$any" = yes ] || echo "Not signed in to any agent yet."
