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

Xteam is a tool that manages multiple Claude agents as team members. Assign tasks, set priorities, and guide your team to success.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tasks-dark.png">
  <img src="docs/screenshots/tasks-light.png" alt="A project's tasks, with one ready for review: the agent's summary, its pull requests, and buttons to accept or send it back">
</picture>

## A closer look

**Watch the work as it happens.** A task in progress shows what its agent is
saying and doing, live.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/task-working-dark.png">
  <img src="docs/screenshots/task-working-light.png" alt="A task in progress, with the agent's history: files read and edited, tests run, and what it said along the way">
</picture>

**Your team.** Each teammate is a Claude model on one of your machines.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/team-dark.png">
  <img src="docs/screenshots/team-light.png" alt="The team page: five teammates, each with its model, machine and what it is doing">
</picture>

**Your machines.** Any host you can SSH into. Xteam sets it up and keeps an
eye on each account's Claude usage limits.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/machines-dark.png">
  <img src="docs/screenshots/machines-light.png" alt="The machines page: two ready machines with their Claude usage meters, and one waiting for a Claude sign-in">
</picture>

## Getting started

```sh
npm run install-all
npm run dev            # hub on 127.0.0.1:4317, UI on http://localhost:5173
npm run dev-vps up     # optional: a local container that stands in for a VPS
```

## Settings

Environment variables for the hub: `XTEAM_HOME` (state folder, default
`~/.xteam`), `XTEAM_PORT` (4317), `XTEAM_WAKE_SECONDS` (retry timer, 60),
`XTEAM_RUN_MINUTES` (time limit for one run, 60).

## Deploying

Each version tag (`git tag v0.1.0 && git push origin v0.1.0`) builds the
hub's image, UI included, for amd64 and arm64, and publishes it on Docker
Hub as `hiquest/xteam:0.1.0`, `:0.1` and `:latest`
(`.github/workflows/image.yml`). On the server, `docker-compose.yml` runs it
on `127.0.0.1:4317`:

```sh
cp .env.example .env            # domain, account, password
mkdir -p ssh && ssh-keygen -t ed25519 -N '' -C xteam-hub -f ssh/id_ed25519
cat ssh/id_ed25519.pub          # the hub's public key: see below
sudo chown -R 1000:1000 ssh && chmod 700 ssh && chmod 600 ssh/*
docker compose pull && docker compose up -d
```

The hub has an SSH key of its own, made just for it, so it never uses yours
and its access can be taken away on its own. Every machine it is to reach
needs that public key in its `authorized_keys`, for instance with
`ssh-copy-id -i ssh/id_ed25519.pub root@<machine>`.

nginx does HTTPS in front of it. It must pass the Host header through, and
must not buffer the live updates stream:

```nginx
location / {
    proxy_pass http://127.0.0.1:4317;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;          # /api/events is server-sent events
    proxy_read_timeout 1h;
}
```

Without Docker: `npm run install-all && npm run build`, then
`npm start --prefix server` with the same variables, plus `XTEAM_ORIGIN`.

- `XTEAM_ORIGIN` is the address the browser uses. Requests for any other
  host or from any other origin are refused.
- `XTEAM_USER` / `XTEAM_PASSWORD`: while they are set, that account exists
  with that password (12 characters or more). Changing the password signs
  out every session. Only a scrypt hash is stored, in `~/.xteam/users.json`.
- Once any account exists, every API call needs a signed-in session: a
  30-day HttpOnly cookie, `Secure` over HTTPS. After 20 wrong passwords in
  15 minutes, sign-in is closed until that window has passed.
- With `XTEAM_ORIGIN` set, or `XTEAM_LISTEN` set to anything but localhost,
  the hub will not start without an account. Locally with no account it
  stays open to this computer, as before.
- `ssh/` becomes the hub's `~/.ssh`, read-only, so `ssh/id_ed25519` is the
  key it signs in with: leave the key file empty when adding a machine. It
  must belong to uid 1000, the hub's user in the container, or ssh refuses
  it. To run agents on the server itself, put the public key in the
  server's `authorized_keys` and add it as `host.docker.internal`.
- The `xteam-data` volume (`~/.xteam` without Docker) is everything the
  hub knows: back it up.
