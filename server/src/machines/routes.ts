import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, body, send } from "../http/core.ts";
import { forgetHostKey } from "../ssh/client.ts";
import { addMachine, allMachines, findMachine, removeMachine } from "../store.ts";
import { AGENTS, isAgentKind } from "../agents/catalog.ts";
import type { AgentKind, Machine, NewMachine } from "../types.ts";
import { connection, newMachine } from "./fields.ts";
import { cancelLogin, startLogin, submitCode } from "./login.ts";
import { checkMachine, installed, runSetup, signedIn, storeToken } from "./setup.ts";
import { checkUsage } from "./usage.ts";

function machineOr404(id: string | undefined) {
  const machine = id ? findMachine(id) : undefined;
  if (!machine) throw new Refusal(404, "No such machine.");
  return machine;
}

const idle = (machine: Machine) => {
  if (machine.busy)
    throw new Refusal(409, "Something is already running on this machine.");
};

/** Which agent a sign-in is for: Claude, unless the request names another. */
function agentOf(input: { agent?: unknown }, machine: Machine): AgentKind {
  const agent = input.agent ?? "claude";
  if (!isAgentKind(agent)) throw new Refusal(400, "No such kind of agent.");
  if (!installed(machine, agent))
    throw new Refusal(
      409,
      `${AGENTS[agent].program} is not installed on this machine yet. Run setup again.`,
    );
  return agent;
}

const TOKENS: Record<AgentKind, { pattern: RegExp; refusal: string }> = {
  claude: {
    pattern: /^sk-ant-oat[A-Za-z0-9_-]{20,}$/,
    refusal: "That does not look like a token from `claude setup-token`.",
  },
  codex: {
    pattern: /^sk-(?!ant-)[A-Za-z0-9_-]{20,}$/,
    refusal: "That does not look like an OpenAI API key.",
  },
};

/** /api/machines: add, change and remove machines; set them up; sign them in to Claude or Codex. */
export async function routeMachines(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  id: string | undefined,
  action: string | undefined,
  sub: string | undefined,
) {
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
      if (!signedIn(machine, "claude"))
        throw new Refusal(409, "Only Claude reports its usage, and this machine is not signed in to Claude.");
      if (machine.checkingUsage)
        throw new Refusal(409, "Its usage is being checked already.");
      void checkUsage(machine.id);
      return send(res, 202, { ok: true });

    case "login": {
      if (!sub) {
        idle(machine);
        startLogin(machine.id, agentOf(await body<{ agent?: string }>(req), machine));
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
        const input = await body<{ token?: string; agent?: string }>(req);
        const agent = agentOf(input, machine);
        const token = input.token?.trim();
        if (!token || !TOKENS[agent].pattern.test(token)) {
          throw new Refusal(400, TOKENS[agent].refusal);
        }
        cancelLogin(machine.id);
        void storeToken(machine.id, agent, token);
        return send(res, 202, { ok: true });
      }
    }
  }
  throw new Refusal(404, "Not found.");
}
