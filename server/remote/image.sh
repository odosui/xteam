# The image every agent on this machine runs in: Node, git, and Claude Code,
# as an unprivileged user. Built here, from the lines below, so the machine
# needs no registry and no access to the hub.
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

RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force

# the image's own user, renamed: agents never run as root
RUN usermod -l agent -d /home/agent -m node && groupmod -n agent node \
 && mkdir -p /home/agent/.claude /work \
 && chown -R agent:agent /home/agent /work

# everything Claude Code keeps — settings, sessions — in the one directory a
# volume is mounted on; updates come with a new image, not from inside
ENV CLAUDE_CONFIG_DIR=/home/agent/.claude \
    DISABLE_AUTOUPDATER=1

USER agent
WORKDIR /work
CMD ["sleep", "infinity"]
DOCKERFILE
  $SUDO docker image inspect "$tag" >/dev/null 2>&1 || { echo "The image did not build." >&2; exit 22; }
fi

claude="$($SUDO docker run --rm "$tag" claude --version 2>/dev/null | head -1 | cut -d' ' -f1)"
[ -n "$claude" ] || { echo "Claude Code does not start inside the image." >&2; exit 23; }
fact claude "$claude"
fact image "$tag"
echo "Claude Code $claude is ready in $tag."
