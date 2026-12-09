# Push a task's branch to GitHub, from the clean copies and nowhere else.
# XTEAM_REPOS names only the repositories that have something to push. Never
# forced: a branch that is not what the hub last pushed is somebody else's
# doing, and theirs to keep.
repos | while IFS='|' read -r dir repo base mirror; do
  echo "Pushing $XTEAM_BRANCH to $repo…"
  auth | hubgit bridge "" -c core.hooksPath=/dev/null -C "/repos/$mirror.git" push -q \
    "https://github.com/$repo.git" "refs/xteam/$XTEAM_TASK/$dir:refs/heads/$XTEAM_BRANCH" || {
    echo "GitHub did not take the push to $repo. Check that the token may write to it." >&2
    exit 43
  }
  echo "::pushed $dir"
done
