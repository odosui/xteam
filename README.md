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

## Getting started

```sh
npm run install-all
npm run dev            # hub on 127.0.0.1:4317, UI on http://localhost:5173
npm run dev-vps up     # optional: a local container that stands in for a VPS
```

## The parts

```mermaid
flowchart LR
  subgraph laptop["Your computer"]
    ui["UI<br/>(Preact, Vite)"]
    hub["Hub<br/>(Node, no dependencies)"]
    state[("~/.xteam<br/>machines, team, projects,<br/>tasks, logs, GitHub token")]
    ui -- "HTTP + server-sent events" --> hub
    hub --- state
  end

  subgraph machine["A machine (VPS, or a local container posing as one)"]
    docker["Docker"]
    mirror[("Clean copies<br/>of the repos")]
    subgraph task["One container per task run"]
      claude["Claude Code<br/>+ the task's checkout"]
    end
    docker --> task
    mirror -. "checkout" .-> task
  end

  hub -- "SSH: shell scripts<br/>over stdin" --> docker
  hub -- "REST: pull requests,<br/>merges" --> github["GitHub"]
  mirror -- "fetch / push<br/>(hub's token, per call)" --> github
  claude -- "Claude subscription" --> anthropic["Anthropic"]
```

- **UI** (`client/`): shows what the hub knows and sends it your decisions.
  It holds no state of its own beyond which project is open.
- **Hub** (`server/`): the only thing that acts. It keeps all state as JSON
  files in `~/.xteam`, listens on localhost (behind a proxy when deployed),
  and reaches machines with the system `ssh`. Local and remote machines are the same to it.
- **Machine**: anything with SSH and root. The hub installs Docker, builds
  the agent image, and stores the Claude sign-in there. Nothing of xteam
  runs on it permanently except one idle runner container; there is no
  agent daemon to keep alive or upgrade.
- **Remote scripts** (`server/remote/*.sh`): everything the hub does on a
  machine is one of these, piped to `bash -s`. They answer in
  `::fact key=value` lines.

## A task's life

```mermaid
stateDiagram-v2
  [*] --> ToDo: you add it
  ToDo --> Working: assigned, and the teammate is free
  Working --> NeedsYou: says it is done, asks a question, or fails
  Working --> ToDo: machine unreachable (retried)
  NeedsYou --> ToDo: you send it back, answer, or retry
  NeedsYou --> Done: you accept (merges its pull requests)
  Done --> [*]

  ToDo: To do
  NeedsYou: Needs you
```

The hub wakes agents, not the other way round: when a task is assigned, and
on a timer for retries. A teammate has one task at a time, highest priority
first. An agent can take a task as far as *Needs you*; only you make it
*Done*. Sending a task back resumes the same Claude session, so the agent
remembers what it did.

## A run, and how code reaches GitHub

A project has any number of GitHub repositories. The agent finds all of them
checked out side by side, commits on a task branch, and never sees a GitHub
credential. The hub moves the commits out and pushes them itself.

```mermaid
sequenceDiagram
  actor You
  participant Hub
  participant M as Machine
  participant A as Agent container
  participant GH as GitHub

  You->>Hub: assign task
  Hub->>M: prepare (SSH)
  M->>GH: fetch repos into clean copies (hub's token)
  M->>M: check out each repo on the task branch
  Hub->>M: start
  M->>A: docker run, detached, time-limited
  loop every few seconds
    Hub->>M: poll the run's output
    M-->>Hub: what the agent said and did
  end
  A-->>M: exits, last message starts STATUS: done / question
  Hub->>M: collect: which repos have new commits
  M->>M: bundle the commits, load them into the clean copy
  M->>GH: push the task branch (hub's token, never forced)
  Hub->>GH: open a pull request per changed repo
  Hub-->>You: Needs you: summary + pull requests
  You->>Hub: accept
  Hub->>GH: merge
```

What keeps this safe:

- The agent's container has no capabilities, no GitHub token, and only its
  own task directory. It does have the network and full permissions inside
  the container.
- Commits leave the agent's checkout as a `git bundle`, made by a container
  with no network, and are verified as they are loaded into a copy of the
  repo the agent never touched. Pushes come from that copy, with hooks off.
- The GitHub token lives in `~/.xteam/github.json`. It travels to a machine
  only inside a script's text, for the one command that needs it, and is
  never written there, shown in the UI, or logged.
- The Claude token lives on the machine in `/etc/xteam/claude.env`, readable
  by root, and is handed to containers as an environment file.

## Where things are

```
client/src/
  App.tsx            which page is showing
  api.ts             the hub's HTTP calls and the live state hook
  TaskList.tsx       a project's tasks
  TaskDetail.tsx     a task, opened: result, decisions, history
  ProjectForm.tsx    a project's repos; the GitHub token
  TeamPanel.tsx      teammates: a name, a machine, a model
  Machines.tsx       machine setup, step by step
  ui/, styles/       shared controls and SCSS

server/src/
  main.ts            HTTP server, machine and member routes, events
  routes.ts          project, task and GitHub routes
  store.ts           state in ~/.xteam, change events
  types.ts           the data model, shared with the client
  ssh.ts             running scripts on machines
  setup.ts login.ts  machine setup; Claude sign-in
  members.ts         teammates and their checks
  github.ts          the GitHub REST calls
  runs/              the task engine
    start.ts           picks the next task per teammate, starts it
    follow.ts          polls a run, reads its outcome
    publish.ts         pushes and opens pull requests
    decisions.ts       accept, send back, stop, clean up
    machine.ts         runs a task script on a machine
    prompts.ts log.ts state.ts wake.ts

server/remote/       the shell scripts run on machines
  connect docker image runner verify ...   setup steps
  task-prepare task-start task-poll task-collect
  task-push task-stop task-clean           one task run

dev/vps/, scripts/dev-vps.sh    the local stand-in VPS
```

On a machine: `/var/lib/xteam/repos/` holds the clean repo copies and
`/var/lib/xteam/tasks/<task>/` each task's checkout, output and Claude
session.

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
