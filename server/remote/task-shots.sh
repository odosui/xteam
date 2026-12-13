# After a run: hand the hub the pictures the agent left in /shots for the
# person reviewing its work. Like the workspace, the folder is the agent's,
# so it is read by a container with the agent's own powers and no network:
# a link there leads nowhere but inside that container. Only plain files
# with a plain name and a picture's ending go, up to 10 MB each and 10 in
# all; the hub checks that each really is a picture. Each comes as
# `::shot <name>`, its bytes in base64, then `::end`.
$SUDO mkdir -p "$task/shots"
$SUDO docker run --rm --user 1000 --network none --cap-drop ALL \
  -v "$task/shots:/shots:ro" "$image" sh -c '
    n=0
    for f in /shots/*; do
      [ -f "$f" ] && [ ! -L "$f" ] || continue
      name="${f#/shots/}"
      case "$name" in *[!A-Za-z0-9._-]* | .*) continue ;; esac
      case "$name" in *.png | *.jpg | *.jpeg | *.gif | *.webp) ;; *) continue ;; esac
      [ "$(wc -c < "$f")" -le 10485760 ] || continue
      n=$((n + 1))
      [ "$n" -le 10 ] || break
      echo "::shot $name"
      base64 "$f"
      echo "::end"
    done' </dev/null
