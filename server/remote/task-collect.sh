# After a run: take what the agent committed, out of its workspace and into
# the clean copies, where it can be counted and later pushed.
#
# The workspace is the agent's, and may hold anything — hooks, settings,
# whatever a confused or misled agent left there. So it is only ever read by
# a container with the agent's own powers and no network, which packs the
# branch into a bundle; the clean copy then takes the bundle in as it would
# take anything from a stranger. No token is anywhere near this.
$SUDO docker rm -f "$name" >/dev/null 2>&1 || true

repos | while IFS='|' read -r dir repo base mirror; do
  base_sha="$($SUDO cat "$task/meta/$dir.base" 2>/dev/null | tr -dc 'a-f0-9')"
  [ -n "$base_sha" ] || continue
  $SUDO rm -f "$task/out/$dir.bundle"
  dirty="$($SUDO docker run --rm --user 1000 --network none --cap-drop ALL \
    -v "$task/work/$dir:/repo:ro" -v "$task/out:/out" "$image" sh -c '
      cd /repo 2>/dev/null || exit 0
      git bundle create -q "/out/$2.bundle" "$3..refs/heads/$1" >/dev/null 2>&1 || rm -f "/out/$2.bundle"
      git status --porcelain 2>/dev/null | wc -l' sh "$XTEAM_BRANCH" "$dir" "$base_sha" </dev/null | tr -dc '0-9')"

  commits=0
  head=-
  if $SUDO test -s "$task/out/$dir.bundle"; then
    echo | hubgit none "-v $task/out/$dir.bundle:/in.bundle:ro" -C "/repos/$mirror.git" \
      -c fetch.fsckObjects=true fetch -q /in.bundle \
      "+refs/heads/$XTEAM_BRANCH:refs/xteam/$XTEAM_TASK/$dir" || {
      echo "The commits in $repo could not be read." >&2
      exit 42
    }
    commits="$(echo | hubgit none "" -C "/repos/$mirror.git" rev-list --count \
      "$base_sha..refs/xteam/$XTEAM_TASK/$dir" | tr -dc '0-9')"
    head="$(echo | hubgit none "" -C "/repos/$mirror.git" rev-parse \
      "refs/xteam/$XTEAM_TASK/$dir" | tr -dc 'a-f0-9')"
    $SUDO rm -f "$task/out/$dir.bundle"
  fi
  # folder, commits on the branch, files changed but never committed, and
  # the commit the branch stands at
  echo "::repo $dir ${commits:-0} ${dirty:-0} ${head:--}"
done
