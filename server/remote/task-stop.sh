# Stop a run where it stands. What it committed so far stays in the workspace.
$SUDO docker rm -f "$name" >/dev/null 2>&1 || true
echo "Stopped."
