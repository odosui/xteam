# The hub, with its UI built in. One process, no dependencies at run time
# beyond Node and the ssh client it reaches machines with.
#
#   docker build -t xteam-hub .
#
# State lives in /data (mount a volume there). SSH keys for the machines go
# in /home/node/.ssh, mounted read-only. See docker-compose.yml.

# --- the UI, built: plain JavaScript and CSS, the same for every platform,
# so it is built on the builder's own, never under emulation
FROM --platform=$BUILDPLATFORM node:26-bookworm-slim AS ui
WORKDIR /app
COPY client/package.json client/package-lock.json client/
RUN npm ci --prefix client --no-audit --no-fund
COPY client client
# the UI shares the hub's types and its list of agents, and nothing else of it
COPY server/src/types.ts server/src/types.ts
COPY server/src/agents/catalog.ts server/src/agents/catalog.ts
RUN npm run build --prefix client

# --- the hub
FROM node:26-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssh-client \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server/package.json server/
COPY server/src server/src
COPY server/remote server/remote
COPY --from=ui /app/client/dist client/dist

RUN mkdir -p /data /home/node/.ssh && chown node:node /data /home/node/.ssh
USER node

ENV NODE_ENV=production \
    XTEAM_HOME=/data \
    XTEAM_LISTEN=0.0.0.0 \
    XTEAM_PORT=4317
VOLUME /data
EXPOSE 4317

CMD ["node", "server/src/main.ts"]
