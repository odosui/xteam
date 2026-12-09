# Who and what answered.
. /etc/os-release 2>/dev/null || true
fact os "${PRETTY_NAME:-$(uname -s)}"
fact arch "$(uname -m)"
fact user "$(id -un)"
fact hostname "$(hostname)"
fact cpus "$(nproc 2>/dev/null || echo '?')"
fact memory "$(awk '/MemTotal/ {printf "%.1f GB", $2/1048576}' /proc/meminfo 2>/dev/null || echo '?')"
fact disk "$(df -h --output=avail / 2>/dev/null | tail -1 | tr -d ' ' || echo '?') free"
echo "Connected to $(hostname) as $(id -un): ${PRETTY_NAME:-unknown OS}, $(uname -m)"
