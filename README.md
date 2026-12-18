<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
    <img src="docs/logo.png" alt="xteam" width="200">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/odosui/xteam/actions/workflows/image.yml"><img alt="Image" src="https://img.shields.io/github/actions/workflow/status/odosui/xteam/image.yml?label=image&logo=githubactions&logoColor=white"></a>
  <a href="https://hub.docker.com/r/hiquest/xteam"><img alt="Docker Hub" src="https://img.shields.io/docker/v/hiquest/xteam?sort=semver&label=docker&logo=docker&logoColor=white"></a>
  <a href="https://hub.docker.com/r/hiquest/xteam/tags"><img alt="Image size" src="https://img.shields.io/docker/image-size/hiquest/xteam?sort=semver&label=size"></a>
  <a href="https://hub.docker.com/r/hiquest/xteam"><img alt="Pulls" src="https://img.shields.io/docker/pulls/hiquest/xteam"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-amd64%20%7C%20arm64-blue">
</p>

You are not a developer anymore. You are a project manager, a team lead and a product owner. You're going to need a team...

Claude and Codex agents *are* team members. Assign tasks, set priorities, and guide your team to success.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img src="docs/screenshots/overview-light.png" alt="A project's tasks: a new task open at the top, others in progress, ready for review or asking a question, and finished ones below; beside them, the open tasks by state and a chart of tasks done each day for two weeks">
</picture>

## What is this?

**xteam** is a hub for a team of coding agents, working across multiple machines.

- **Machines**: any Linux host you can SSH into. The hub sets it up and runs each agent in a container.
- **Teammates**: an agent (Claude Code or Codex) and a model it runs. Several can share a machine.
- **Tasks**: give one to a teammate and it works on a branch of its own in your GitHub repositories. It comes back with a pull request to review, or a question; send it back with a comment and it carries on.

## Getting started

You need Docker, and a Linux machine for the agents to work on: any host you
can SSH into as root, or as a user with passwordless sudo.

1. Get the compose file and the settings:

   ```sh
   mkdir xteam && cd xteam
   curl -fsSLO https://raw.githubusercontent.com/odosui/xteam/main/docker-compose.yml
   curl -fsSL https://raw.githubusercontent.com/odosui/xteam/main/.env.example -o .env
   ```

   In `.env`, pick the username you will sign in with, and a password.

2. Give the hub an SSH key of its own, and let it into your machine:

   ```sh
   mkdir ssh && ssh-keygen -t ed25519 -N '' -C xteam-hub -f ssh/id_ed25519
   ssh-copy-id -i ssh/id_ed25519.pub root@<machine>
   sudo chown -R 1000:1000 ssh    # on Linux: the hub runs as uid 1000
   ```

3. Start it:

   ```sh
   docker compose up -d
   ```

4. Open http://localhost:4317 and sign in. Then:
   - **Machines**: add your machine, leaving the key empty: the hub uses its
     own. xteam installs Docker and Claude Code there, then asks you to sign
     it in to Claude.
   - **Team**: add a teammate that runs on that machine.
   - Add a project with its repositories, write a task, and assign it.

On a server, set `XTEAM_DOMAIN` in `.env` and put HTTPS in front of
`127.0.0.1:4317` (nginx, Caddy…). The proxy must pass the Host header
through and must not buffer `/api/events`, a live stream. To run agents on
that server itself, add it as a machine at `host.docker.internal`.

## Settings

Environment variables for the hub:

- `XTEAM_HOME`: the state folder. Default `~/.xteam`; `/data` in the Docker image.
- `XTEAM_PORT`: the port it listens on. Default `4317`.
- `XTEAM_WAKE_SECONDS`: how long to wait before trying something again. Default `60`.
- `XTEAM_RUN_MINUTES`: the time limit for one run. Default `60`.
- `XTEAM_SYNC_MINUTES`: how often integrations look for new things. Default `30`.

## Integrations

A project can hear from other services: in its Edit form, under
Integrations. Each looks every half hour for what is new and makes a task
of each new thing, once. A task deleted is not made again.

- **Rollbar**: each new active item, at or above a level and optionally in
  one environment, becomes a task with its latest stack trace; critical is
  high priority, error medium, the rest low. It needs a project access token
  with the read scope. Items already there when it is added are left alone.
- **Sentry**: each new unresolved issue in a project, at or above a level and
  optionally in one environment, becomes a task with its latest event's
  stack trace; fatal is high priority, error medium, the rest low. It needs
  an auth token with the `event:read` scope and the organization and
  project slugs; for an EU organization or a Sentry of your own, also its
  address. Issues already there when it is added are left alone.

Tokens are kept in `~/.xteam/integration-secrets.json` and never sent to the
UI.

## Development

```sh
npm run install-all
npm run dev            # hub on 127.0.0.1:4317, UI on http://localhost:5173
npm run dev-vps up     # optional: a local container that stands in for a VPS
```
