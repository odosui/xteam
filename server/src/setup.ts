import { readFileSync } from "node:fs";
import { runScript, redact } from "./utils/ssh.ts";
import { STEP_ORDER, findMachine, freshSteps, touch } from "./store.ts";
import type { Machine, Step, StepId } from "./types.ts";

/** Bump to have every machine rebuild its agent image on the next setup. */
const IMAGE_VERSION = "1";

export const remote = (name: string) =>
  readFileSync(new URL(`../remote/${name}.sh`, import.meta.url), "utf8");

export const PRELUDE = `export XTEAM_IMAGE_VERSION=${IMAGE_VERSION}\n${remote("_prelude")}\n`;

const SCRIPTS: Record<StepId, string> = {
  connect: remote("connect"),
  docker: remote("docker"),
  image: remote("image"),
  login: remote("login-status"),
  runner: remote("runner"),
  verify: remote("verify"),
};

const MAX_LOG = 300;

const step = (machine: Machine, id: StepId) =>
  machine.steps.find((s) => s.id === id)!;

/**
 * Run one script as one step: its lines go to the step's log, the facts it
 * reports to the machine, and its last plain line becomes the step's detail.
 * Returns whether it succeeded.
 */
async function runStep(machine: Machine, id: StepId, script: string) {
  const current = step(machine, id);
  Object.assign(current, {
    state: "running",
    detail: undefined,
    error: undefined,
    log: [],
  });
  touch(machine);

  const errors: string[] = [];
  const { code, timedOut } = await runScript(
    machine,
    PRELUDE + script,
    (line) => {
      const text = redact(line.text);
      const fact = /^::fact ([a-z_]+)=(.*)$/.exec(text);
      if (fact) {
        machine.facts[fact[1]!] = fact[2]!;
      } else {
        current.log.push(text);
        if (current.log.length > MAX_LOG) current.log.shift();
        if (line.stream === "err") errors.push(text);
        else current.detail = text;
      }
      touch(machine);
    },
  );

  if (code === 0) {
    current.state = "done";
  } else {
    current.state = "failed";
    current.error = timedOut
      ? "This took too long and was stopped."
      : explain(
          errors.at(-1) ?? current.log.at(-1) ?? `Exited with ${code}.`,
          machine,
        );
  }
  touch(machine);
  return code === 0;
}

/** SSH's own words for the common failures, said for someone at a UI. */
function explain(error: string, machine: Machine) {
  if (
    /HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(error)
  ) {
    return "This host's key is not the one it had when it was added. If you rebuilt the machine, remove it here and add it again.";
  }
  if (/Permission denied/i.test(error)) {
    const who = machine.user ?? "your user";
    return machine.identityFile
      ? `The machine refused the key in ${machine.identityFile} for ${who}. Check the user and the key file.`
      : `The machine refused your usual SSH keys for ${who}. No key file was given for it: edit the connection and add one.`;
  }
  return error;
}

/**
 * Set a machine up, from the given step on (from the start when none is
 * given). Every step can be run again: each one looks at what is already
 * there before doing anything.
 *
 * It stops at the login when the machine has no Claude token, and waits:
 * that step needs the person at the UI. `finishLogin` picks it up again.
 */
export async function runSetup(id: string, from: StepId = "connect") {
  const machine = findMachine(id);
  if (!machine || machine.busy) return;
  machine.busy = true;
  machine.state = "setting-up";
  machine.login = null;

  const start = STEP_ORDER.indexOf(from);
  if (start === 0) machine.steps = freshSteps();
  else
    for (const later of STEP_ORDER.slice(start))
      Object.assign(step(machine, later), {
        state: "pending",
        detail: undefined,
        error: undefined,
        log: [],
      } satisfies Partial<Step>);
  touch(machine);

  try {
    for (const stepId of STEP_ORDER.slice(start)) {
      const ok = await runStep(machine, stepId, SCRIPTS[stepId]);
      if (!ok) {
        machine.state = stepId === "connect" ? "unreachable" : "failed";
        return;
      }
      if (stepId === "login" && machine.facts.login !== "yes") {
        const login = step(machine, "login");
        login.state = "waiting";
        login.detail = "Sign in to Claude to go on.";
        machine.state = "needs-login";
        return;
      }
    }
    machine.state = "ready";
    machine.checkedAt = new Date().toISOString();
  } finally {
    machine.busy = false;
    touch(machine);
  }
}

/**
 * Put a Claude token on a machine and carry on with setup from there. The
 * token is written into the script that stores it and goes nowhere else.
 */
export async function storeToken(id: string, token: string) {
  const machine = findMachine(id);
  if (!machine || machine.busy) return false;
  machine.busy = true;
  const ok = await runStep(
    machine,
    "login",
    remote("store-token").replace("__XTEAM_TOKEN__", token),
  );
  machine.busy = false;
  if (!ok) {
    machine.state = "failed";
    touch(machine);
    return false;
  }
  step(machine, "login").detail =
    "Signed in. The token is stored on the machine.";
  // perhaps another account, whose usage is not yet known
  machine.usage = null;
  machine.usageError = null;
  touch(machine);
  void runSetup(id, "runner");
  return true;
}

/**
 * Ask one model one short question from a machine's runner. The only way to
 * know that a model can be used there: the account may not have it.
 */
export async function askClaude(
  machine: Machine,
  model: string,
): Promise<
  { ok: true; modelName: string | null } | { ok: false; error: string }
> {
  const facts: Record<string, string> = {};
  const errors: string[] = [];
  const { code, timedOut } = await runScript(
    machine,
    `export XTEAM_MODEL=${model}\n${PRELUDE}${remote("verify")}`,
    (line) => {
      const fact = /^::fact ([a-z_]+)=(.*)$/.exec(line.text);
      if (fact) facts[fact[1]!] = fact[2]!;
      else if (line.stream === "err") errors.push(redact(line.text));
    },
    { timeoutMs: 3 * 60_000 },
  );
  if (code === 0) return { ok: true, modelName: facts.model ?? null };
  if (timedOut) return { ok: false, error: "Claude took too long to answer." };
  return {
    ok: false,
    error: explain(errors[0] ?? "Claude did not answer.", machine),
  };
}

/**
 * Look at a machine that was set up before: can it still be reached, and is
 * its runner still up? Changes its state, never its setup.
 */
export async function checkMachine(id: string) {
  const machine = findMachine(id);
  if (!machine || machine.busy) return;
  machine.busy = true;
  touch(machine);

  const before = machine.state;
  let reached = false;
  const errors: string[] = [];
  const { code } = await runScript(
    machine,
    PRELUDE + remote("status"),
    (line) => {
      reached ||= line.stream === "out";
      const fact = /^::fact ([a-z_]+)=(.*)$/.exec(line.text);
      if (fact) machine.facts[fact[1]!] = fact[2]!;
      else if (line.stream === "err") errors.push(redact(line.text));
    },
    { timeoutMs: 30_000 },
  );

  const connect = step(machine, "connect");
  const rest = machine.steps.filter((s) => s.id !== "connect");
  if (code !== 0 && !reached) {
    machine.state = "unreachable";
    Object.assign(connect, {
      state: "failed",
      error: explain(errors.at(-1) ?? "No answer.", machine),
    } satisfies Partial<Step>);
  } else {
    Object.assign(connect, {
      state: "done",
      error: undefined,
    } satisfies Partial<Step>);
    if (rest.every((s) => s.state === "done")) {
      if (machine.facts.runner === "running") {
        machine.state = "ready";
      } else {
        machine.state = "failed";
        Object.assign(step(machine, "runner"), {
          state: "failed",
          error: `The runner container is ${machine.facts.runner ?? "gone"}. Run setup again to bring it back.`,
        } satisfies Partial<Step>);
      }
    } else if (before === "unreachable") {
      // it answers again, and is where it was before it went quiet
      machine.state =
        step(machine, "login").state === "waiting" ? "needs-login" : "failed";
    }
  }
  machine.checkedAt = new Date().toISOString();
  machine.busy = false;
  touch(machine);
}
