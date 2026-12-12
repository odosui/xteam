# Hand a run the task's pictures. They go in the task's own folder, beside
# the workspace rather than in it, and the run sees them read-only as
# /images. Each run gets the set as it stands: what was taken away is gone.
# The pictures themselves follow this script, one `image_in` each.
$SUDO rm -rf "$task/images"
$SUDO mkdir -p "$task/images"
$SUDO chmod 755 "$task/images"

# image_in <file name>, with the picture in base64 on standard input
image_in() {
  base64 -d | $SUDO tee "$task/images/$1" >/dev/null
  $SUDO chmod 644 "$task/images/$1"
}
