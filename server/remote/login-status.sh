# Is there a Claude token on this machine? Only whether, never what.
if $SUDO test -s /etc/xteam/claude.env; then
  fact login yes
  echo "A Claude token is stored on this machine."
else
  fact login no
  echo "No Claude token on this machine yet."
fi
