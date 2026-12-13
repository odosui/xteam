import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { Refusal } from "../http/core.ts";
import { expandHome } from "../ssh/client.ts";
import { freshSteps } from "../store.ts";
import type { Machine, NewMachine } from "../types.ts";

/**
 * What the form sent, checked. These become arguments to `ssh`, so each is
 * held to the shape of what it claims to be — above all, nothing may start
 * with a dash and be read as an option.
 */
export function connection(input: NewMachine) {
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

export function newMachine(input: NewMachine): Machine {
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
