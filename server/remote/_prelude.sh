# Prepended to every script the hub runs on a machine.
set -eu
export DEBIAN_FRONTEND=noninteractive LC_ALL=C

# everything below needs root for Docker; take it directly or through sudo,
# and say so plainly when neither is on offer
if [ "$(id -u)" -eq 0 ]; then
  SUDO=""
elif sudo -n true 2>/dev/null; then
  SUDO="sudo -n"
else
  echo "This user is not root and cannot use sudo without a password." >&2
  exit 20
fi

# facts for the hub, one per line, told apart from ordinary output by the mark
fact() { printf '::fact %s=%s\n' "$1" "$2"; }
