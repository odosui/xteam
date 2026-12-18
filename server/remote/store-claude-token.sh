# Keep the Claude token where only root can read it. It arrives on standard
# input, after this script, so it is never an argument and never in a log.
$SUDO sh -c 'umask 077; mkdir -p /etc/xteam; cat > /etc/xteam/claude.env.new; mv /etc/xteam/claude.env.new /etc/xteam/claude.env' <<'XTEAM_TOKEN'
CLAUDE_CODE_OAUTH_TOKEN=__XTEAM_TOKEN__
XTEAM_TOKEN
fact claude_login yes
fact login yes
echo "Stored the Claude token on this machine."
