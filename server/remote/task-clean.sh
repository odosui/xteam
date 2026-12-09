# A task is over: its container, its workspace and the hub's own refs go.
# The branch on GitHub, if it was pushed, is not touched.
$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
repos | while IFS='|' read -r dir repo base mirror; do
  echo | hubgit none "" -C "/repos/$mirror.git" update-ref -d "refs/xteam/$XTEAM_TASK/$dir" 2>/dev/null || true
done
case "$task" in "$root/tasks/"?*) $SUDO rm -rf "$task" ;; esac
echo "Cleaned up."
