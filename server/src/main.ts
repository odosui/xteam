import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from "node:http";
import { accountsExist, ensureUser, routeSession, signedIn } from "./auth.ts";
import { Refusal, body, send } from "./utils/http.ts";
import { hasClient, serveClient } from "./utils/static.ts";
import { cancelLogin, startLogin, submitCode } from "./login.ts";
import { githubStatus } from "./services/github.ts";
import { MODELS, checkMember, createMember } from "./members.ts";
import { routeGitHub, routeProjects, routeTasks } from "./routes.ts";
import { resumeRuns } from "./runs/start.ts";
import { wake } from "./runs/wake.ts";
import { checkMachine, runSetup, storeToken } from "./setup.ts";
import { checkUsage } from "./usage.ts";
import { expandHome, forgetHostKey } from "./utils/ssh.ts";
import {
  HOME,
  addMachine,
  allMachines,
  allMembers,
  allProjects,
  allTasks,
  findMachine,
  findMember,
  freshSteps,
  membersChanged,
  removeMachine,
  removeMember,
  subscribe,
} from "./store.ts";
import type {
  HubEvent,
  Machine,
  ModelAlias,
  NewMachine,
  NewMember,
} from "./types.ts";

const PORT = Number(process.env.XTEAM_PORT ?? 4317);
/** The address to listen on. Behind a proxy on the same server, leave it. */
const LISTEN = process.env.XTEAM_LISTEN ?? "127.0.0.1";
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Where the hub is reached from when it is not this computer: its address
 * as the browser sees it, `https://xteam.example.com`. Setting it is what
 * deploying means, and a deployed hub will not start without an account.
 */
const ORIGIN = (() => {
  const raw = process.env.XTEAM_ORIGIN?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw 0;
    return url;
  } catch {
    console.error(`XTEAM_ORIGIN is not an address: ${raw}`);
    process.exit(1);
  }
})();

/**
 * Only the hub's own pages may talk to it: this computer's, or those at
 * XTEAM_ORIGIN. A page on some other site can make a browser send requests
 * here; these two checks are what stop it: the address the request was
 * meant for, and where it came from.
 */
function guard(req: IncomingMessage) {
  const host = req.headers.host ?? "";
  if (!LOCAL.test(host) && host !== ORIGIN?.host)
    throw new Refusal(403, "Not for this host.");

  const origin = req.headers.origin;

  if (
    origin &&
    !LOCAL.test(origin.replace(/^https?:\/\//, "")) &&
    origin !== ORIGIN?.origin
  ) {
    throw new Refusal(403, "Not from this origin.");
  }

  // JSON, or a picture: either way not something a page elsewhere can send
  // without asking first
  if (
    req.method !== "GET" &&
    !/^(application\/json|image\/(png|jpeg|gif|webp))\b/.test(
      req.headers["content-type"] ?? "",
    )
  ) {
    throw new Refusal(415, "Send JSON.");
  }
}

/**
 * What the form sent, checked. These become arguments to `ssh`, so each is
 * held to the shape of what it claims to be — above all, nothing may start
 * with a dash and be read as an option.
 */
function connection(input: NewMachine) {
  const host = String(input.host ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,252}$/.test(host)) {
    throw new Refusal(
      400,
      "That does not look like a host name or an address.",
    );
  }
  const user = String(input.user ?? "").trim() || null;
  if (user && !/^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/.test(user)) {
    throw new Refusal(400, "That does not look like a user name.");
  }
  const port = input.port ? Number(input.port) : null;
  if (port !== null && !(Number.isInteger(port) && port > 0 && port < 65536)) {
    throw new Refusal(400, "The port must be a number between 1 and 65535.");
  }
  const identityFile = String(input.identityFile ?? "").trim() || null;
  if (identityFile) {
    if (!/^[~/]/.test(identityFile))
      throw new Refusal(400, "Give the key file as a full path.");
    if (!existsSync(expandHome(identityFile)))
      throw new Refusal(400, "There is no key file at that path.");
  }
  const name =
    String(input.name ?? "")
      .trim()
      .slice(0, 40) || host;

  return { name, host, port, user, identityFile };
}

function newMachine(input: NewMachine): Machine {
  return {
    id: randomBytes(5).toString("hex"),
    ...connection(input),
    state: "setting-up",
    busy: false,
    facts: {},
    steps: freshSteps(),
    login: null,
    addedAt: new Date().toISOString(),
    checkedAt: null,
  };
}

/**
 * What the teammate form sent, checked. Given the teammate being changed,
 * anything left out keeps its value.
 */
function memberFields(
  input: Partial<NewMember>,
  existingId?: string,
): NewMember {
  const existing = existingId ? findMember(existingId) : undefined;
  const name = (
    input.name === undefined ? (existing?.name ?? "") : String(input.name)
  )
    .replace(/\s+/g, " ")
    .trim();
  if (!name || name.length > 24 || /[\x00-\x1f]/.test(name)) {
    throw new Refusal(400, "Give the teammate a name of up to 24 characters.");
  }
  const clash = allMembers().find(
    (m) => m.id !== existingId && m.name.toLowerCase() === name.toLowerCase(),
  );
  if (clash)
    throw new Refusal(409, `There is already a teammate called ${clash.name}.`);

  const machineId =
    input.machineId === undefined
      ? existing?.machineId
      : String(input.machineId);
  if (!machineId || !findMachine(machineId))
    throw new Refusal(400, "Pick the machine it runs on.");

  const model = (
    input.model === undefined ? existing?.model : input.model
  ) as ModelAlias;
  if (!MODELS.includes(model)) throw new Refusal(400, "Pick a model.");

  return { name, machineId, model };
}

async function routeMembers(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  id: string | undefined,
  action: string | undefined,
) {
  if (!id) {
    if (method === "GET") return send(res, 200, allMembers());
    if (method === "POST") {
      return send(
        res,
        201,
        createMember(memberFields(await body<NewMember>(req))),
      );
    }
    throw new Refusal(405, "Not that way.");
  }

  const member = findMember(id);
  if (!member) throw new Refusal(404, "No such teammate.");

  if (!action && method === "DELETE") {
    removeMember(member.id);
    wake();
    return send(res, 200, { ok: true });
  }

  if (!action && method === "PATCH") {
    const next = memberFields(await body<Partial<NewMember>>(req), member.id);
    // a new name is only a name; a new model or machine has to prove itself
    const moved =
      next.machineId !== member.machineId || next.model !== member.model;
    Object.assign(member, next);
    if (moved) {
      member.modelName = null;
      void checkMember(member.id);
    } else {
      membersChanged();
    }
    return send(res, 200, member);
  }

  if (action === "check" && method === "POST") {
    void checkMember(member.id);
    return send(res, 202, { ok: true });
  }
  throw new Refusal(404, "Not found.");
}

function machineOr404(id: string | undefined) {
  const machine = id ? findMachine(id) : undefined;
  if (!machine) throw new Refusal(404, "No such machine.");
  return machine;
}

const idle = (machine: Machine) => {
  if (machine.busy)
    throw new Refusal(409, "Something is already running on this machine.");
};

async function route(req: IncomingMessage, res: ServerResponse) {
  guard(req);
  const url = new URL(req.url ?? "/", "http://localhost");
  const [, api, resource, id, action, sub] = url.pathname.split("/");
  const method = req.method ?? "GET";
  if (api !== "api") {
    if (method === "GET" && hasClient()) return serveClient(url.pathname, res);
    throw new Refusal(404, "Not found.");
  }

  // signing in is the one thing that needs no account
  if (resource === "session" && !id) return routeSession(req, res, method);
  if (accountsExist() && !signedIn(req))
    throw new Refusal(401, "Sign in first.");

  // everything, as it changes
  if (resource === "events" && method === "GET") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    const write = (event: HubEvent) =>
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    write({ type: "machines", machines: allMachines() });
    write({ type: "members", members: allMembers() });
    write({ type: "projects", projects: allProjects() });
    write({ type: "tasks", tasks: allTasks() });
    write({ type: "github", github: githubStatus() });
    const stop = subscribe(write);
    const beat = setInterval(() => res.write(": still here\n\n"), 20_000);
    req.on("close", () => {
      stop();
      clearInterval(beat);
    });
    return;
  }

  if (resource === "members") return routeMembers(req, res, method, id, action);
  if (resource === "projects") return routeProjects(req, res, method, id);
  if (resource === "tasks")
    return routeTasks(req, res, method, id, action, sub);
  if (resource === "github") return routeGitHub(req, res, method);
  if (resource !== "machines") throw new Refusal(404, "Not found.");

  if (!id) {
    if (method === "GET") return send(res, 200, allMachines());
    if (method === "POST") {
      const machine = newMachine(await body<NewMachine>(req));
      addMachine(machine);
      void runSetup(machine.id);
      return send(res, 201, machine);
    }
  }

  const machine = machineOr404(id);

  if (!action && method === "DELETE") {
    cancelLogin(machine.id);
    forgetHostKey(machine);
    removeMachine(machine.id);
    return send(res, 200, { ok: true });
  }

  // a different address, user or key — and setup again from the start,
  // since nothing known about the machine is known to hold any more
  if (!action && method === "PATCH") {
    idle(machine);
    const next = connection(await body<NewMachine>(req));
    cancelLogin(machine.id);
    if (next.host !== machine.host || next.port !== machine.port)
      forgetHostKey(machine);
    Object.assign(machine, next, { facts: {} });
    void runSetup(machine.id);
    return send(res, 200, machine);
  }

  if (method !== "POST") throw new Refusal(405, "Not that way.");

  switch (action) {
    case "setup":
      idle(machine);
      void runSetup(machine.id);
      return send(res, 202, { ok: true });

    case "check":
      idle(machine);
      void checkMachine(machine.id);
      return send(res, 202, { ok: true });

    case "usage":
      if (machine.state !== "ready")
        throw new Refusal(409, "The machine is not ready yet.");
      if (machine.checkingUsage)
        throw new Refusal(409, "Its usage is being checked already.");
      void checkUsage(machine.id);
      return send(res, 202, { ok: true });

    case "login": {
      if (!sub) {
        idle(machine);
        startLogin(machine.id);
        return send(res, 202, { ok: true });
      }
      if (sub === "cancel") {
        cancelLogin(machine.id);
        return send(res, 200, { ok: true });
      }
      if (sub === "code") {
        const { code } = await body<{ code?: string }>(req);
        // typed into a terminal on the machine: one line of plain characters
        if (!code || !/^[\x21-\x7e]{4,512}$/.test(code.trim())) {
          throw new Refusal(400, "That does not look like a sign-in code.");
        }
        if (!submitCode(machine.id, code))
          throw new Refusal(409, "No sign-in is waiting for a code.");
        return send(res, 202, { ok: true });
      }
      if (sub === "token") {
        idle(machine);
        const { token } = await body<{ token?: string }>(req);
        if (!token || !/^sk-ant-oat[A-Za-z0-9_-]{20,}$/.test(token.trim())) {
          throw new Refusal(
            400,
            "That does not look like a token from `claude setup-token`.",
          );
        }
        cancelLogin(machine.id);
        void storeToken(machine.id, token.trim());
        return send(res, 202, { ok: true });
      }
    }
  }
  throw new Refusal(404, "Not found.");
}

const server = createServer((req, res) => {
  route(req, res).catch((error) => {
    if (res.headersSent) return res.end();
    if (error instanceof Refusal)
      return send(res, error.status, { error: error.message });
    console.error(error);
    send(res, 500, { error: "The hub tripped over that." });
  });
});

// The account to sign in with, given at deploy. While these are set, that
// account exists and has that password; a new password signs out the old.
const name = process.env.XTEAM_USER?.trim();
const password = process.env.XTEAM_PASSWORD;
if (name || password) {
  try {
    if (!name || !password)
      throw new Error("Set XTEAM_USER and XTEAM_PASSWORD together.");
    const done = ensureUser(name, password);
    if (done !== "unchanged")
      console.log(`Account ${name}: ${done === "added" ? "made" : "new password"}.`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

// a hub anyone can reach must ask who they are
const reachable = ORIGIN !== null || !LOCAL.test(LISTEN);
if (reachable && !accountsExist()) {
  console.error(
    "This hub can be reached from elsewhere, and nobody has an account to sign in with. " +
      "Set XTEAM_USER and XTEAM_PASSWORD.",
  );
  process.exit(1);
}

server.listen(PORT, LISTEN, () => {
  console.log(
    `xteam hub on http://${LISTEN}:${PORT}${ORIGIN ? `, reached at ${ORIGIN.origin}` : ""}, ` +
      `keeping its state in ${HOME}${accountsExist() ? "" : ", open to this computer without signing in"}`,
  );
  // what was up when the hub last ran may not be now
  for (const machine of allMachines()) {
    if (machine.state === "ready" || machine.state === "unreachable")
      void checkMachine(machine.id);
  }
  // a check the hub was stopped in the middle of is made again
  for (const member of allMembers()) {
    if (member.state === "checking") void checkMember(member.id);
  }
  resumeRuns();
});
