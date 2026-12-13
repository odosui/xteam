# Sign Codex in with an OpenAI API key. Codex itself writes its auth.json
# (see agent-codex.sh), from a container with no network; the key arrives on
# its standard input, after this script, never as an argument.
image="xteam-agent:${XTEAM_IMAGE_VERSION:-1}"
codex_home
$SUDO docker run --rm -i --user 1000 --network none \
  -v /etc/xteam/codex:/home/agent/.codex-auth -e CODEX_HOME=/home/agent/.codex-auth \
  "$image" codex login --with-api-key >/dev/null <<'XTEAM_TOKEN'
__XTEAM_TOKEN__
XTEAM_TOKEN
codex_signed_in || { echo "Codex did not keep the key." >&2; exit 26; }
fact codex_login yes
fact login yes
echo "Stored the OpenAI API key for Codex on this machine."
