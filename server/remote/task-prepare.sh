# Make a task's workspace ready for a run: bring the clean copy of each
# repository up to date, check out any that the workspace does not have yet
# on the task's own branch, and hand every repository the newest of its base
# branch, as origin/<base>.
#
# A workspace that already exists is left as the last run left it: a run
# that picks a task up again finds its own work, not a fresh start. Only
# origin/<base> moves, and the hub is told by how much, so the agent can be
# asked to bring its branch up to date. A new workspace for a task whose
# branch is already on GitHub starts from that branch — the work may have
# begun on another machine.
$SUDO mkdir -p "$root/repos" "$task/work" "$task/out" "$task/claude" "$task/meta"

repos | while IFS='|' read -r dir repo base mirror; do
  if [ ! -d "$root/repos/$mirror.git" ]; then
    echo | hubgit none "" init -q --bare "/repos/$mirror.git"
  fi
  echo "Fetching $repo…"
  auth | hubgit bridge "" -C "/repos/$mirror.git" fetch -q --prune \
    "https://github.com/$repo.git" '+refs/heads/*:refs/heads/*' || {
    echo "Could not fetch $repo from GitHub. Check that it exists and that the token can read it." >&2
    exit 40
  }

  if [ ! -d "$task/work/$dir/.git" ]; then
    echo "Checking out $repo at $base…"
    # through file://, so the checkout shares nothing with the clean copy
    $SUDO docker run --rm --user 0 --network none \
      -v "$root/repos/$mirror.git:/mirror:ro" -v "$task/work:/work" "$image" sh -c '
        git clone -q --branch "$1" file:///mirror "/work/$2" &&
        cd "/work/$2" && base="$(git rev-parse HEAD)" &&
        git fetch -q origin "+refs/heads/$3:refs/remotes/origin/$3" 2>/dev/null;
        { git checkout -q -b "$3" "origin/$3" 2>/dev/null || git checkout -q -b "$3"; } &&
        git remote remove origin &&
        git update-ref "refs/remotes/origin/$1" "$base" && echo "$base"' sh "$base" "$dir" "$XTEAM_BRANCH" </dev/null \
      | $SUDO tee "$task/meta/$dir.base" >/dev/null || {
      echo "Could not check out $repo at $base. Is that branch there?" >&2
      exit 41
    }
  else
    # A workspace from an earlier run, whose base may have moved on since.
    # The newer commits go over in a bundle, taken in by a container with the
    # agent's own powers and no network: the workspace may hold anything, and
    # never gets to see the clean copy.
    old="$($SUDO cat "$task/meta/$dir.base" 2>/dev/null | tr -dc 'a-f0-9')"
    new="$(echo | hubgit none "" -C "/repos/$mirror.git" rev-parse -q --verify "refs/heads/$base^{commit}" 2>/dev/null | tr -dc 'a-f0-9')"
    if [ -n "$old" ] && [ -n "$new" ] && [ "$old" != "$new" ]; then
      bundle="$task/meta/$dir.update.bundle"
      $SUDO rm -f "$bundle"
      count="$(echo | hubgit none "" -C "/repos/$mirror.git" rev-list --count "$old..$new" 2>/dev/null | tr -dc '0-9')"
      if echo | hubgit none "-v $task/meta:/meta" -C "/repos/$mirror.git" \
          bundle create -q "/meta/$dir.update.bundle" "$old..refs/heads/$base" >/dev/null 2>&1 &&
        $SUDO docker run --rm --user 1000 --network none --cap-drop ALL \
          -v "$task/work/$dir:/repo" -v "$bundle:/in.bundle:ro" "$image" sh -c '
            cd /repo && git fetch -q /in.bundle "+refs/heads/$1:refs/remotes/origin/$1"' sh "$base" \
          </dev/null >/dev/null 2>&1; then
        # what the run's commits are counted from, from now on
        printf '%s\n' "$new" | $SUDO tee "$task/meta/$dir.base" >/dev/null
        echo "::base $dir ${count:-0}"
      else
        echo "::stale $dir"
      fi
      $SUDO rm -f "$bundle"
    fi
  fi
done

$SUDO chown -R 1000:1000 "$task/work" "$task/out" "$task/claude"
echo "The workspace is ready."
