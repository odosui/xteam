# The image every agent on this machine runs in: Node, git, Claude Code and
# Codex, as an unprivileged user. Built here, from the lines below, so the
# machine needs no registry and no access to the hub.
tag="xteam-agent:${XTEAM_IMAGE_VERSION:-1}"

if $SUDO docker image inspect "$tag" >/dev/null 2>&1 && [ "${XTEAM_REBUILD:-0}" != 1 ]; then
  echo "The agent image $tag is already built."
else
  echo "Building the agent image $tag. The first build takes a few minutes…"
  $SUDO docker build --progress=plain -t "$tag" -t xteam-agent:latest - <<'DOCKERFILE' 2>&1 | grep -E '^#[0-9]+ (\[|DONE|ERROR|CACHED)|^Step |^ERROR|error:' || true
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      git ca-certificates curl openssh-client ripgrep jq less procps \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g @anthropic-ai/claude-code @openai/codex && npm cache clean --force

# the image's own user, renamed: agents never run as root
RUN usermod -l agent -d /home/agent -m node && groupmod -n agent node \
 && mkdir -p /home/agent/.claude /home/agent/.codex /home/agent/.codex-auth /work \
 && chown -R agent:agent /home/agent /work

# everything each agent keeps — settings, sessions — in the one directory a
# volume is mounted on; updates come with a new image, not from inside
ENV CLAUDE_CONFIG_DIR=/home/agent/.claude \
    DISABLE_AUTOUPDATER=1 \
    CODEX_HOME=/home/agent/.codex

USER agent
WORKDIR /work
CMD ["sleep", "infinity"]
DOCKERFILE
  $SUDO docker image inspect "$tag" >/dev/null 2>&1 || { echo "The image did not build." >&2; exit 22; }
fi

claude="$($SUDO docker run --rm "$tag" claude --version 2>/dev/null | head -1 | cut -d' ' -f1)"
[ -n "$claude" ] || { echo "Claude Code does not start inside the image." >&2; exit 23; }
fact claude "$claude"
# "codex-cli 0.177.4"
codex="$($SUDO docker run --rm "$tag" codex --version 2>/dev/null | grep -o '[0-9][0-9.]*[0-9]' | head -1)"
[ -n "$codex" ] || { echo "Codex does not start inside the image." >&2; exit 23; }
fact codex "$codex"
# the models this Codex knows of, to offer when a teammate is added; the
# list is a suggestion, and may be empty
models="$($SUDO docker run --rm "$tag" sh -c 'codex debug models 2>/dev/null | jq -r "(.models // .)[] | select(.visibility != \"hide\") | .slug" 2>/dev/null' | grep -E '^[A-Za-z0-9][A-Za-z0-9._:-]*$' | head -20 | paste -sd, -)" || models=""
fact codex_models "$models"
fact image "$tag"
echo "Claude Code $claude and Codex $codex are ready in $tag."
