# Make a task's workspace ready for a run: bring the clean copy of each
# repository up to date, check out any that the workspace does not have yet
# on the task's own branch, and leave the prompt where the run will read it.
#
# A workspace that already exists is left as the last run left it: a run
# that picks a task up again finds its own work, not a fresh start. A new
# workspace for a task whose branch is already on GitHub starts from that
# branch — the work may have begun on another machine.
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
        git remote remove origin && echo "$base"' sh "$base" "$dir" "$XTEAM_BRANCH" </dev/null \
      | $SUDO tee "$task/meta/$dir.base" >/dev/null || {
      echo "Could not check out $repo at $base. Is that branch there?" >&2
      exit 41
    }
  fi
done

printf '%s' "$XTEAM_PROMPT_B64" | base64 -d | $SUDO tee "$task/out/prompt.txt" >/dev/null
$SUDO chown -R 1000:1000 "$task/work" "$task/out" "$task/claude"
echo "The workspace is ready."
