import { Refusal } from "../http/core.ts";
import { findMember, findProject } from "../store.ts";
import type { Integration, NewIntegration } from "../types.ts";
import type { Config, Driver } from "./driver.ts";
import { driverFor } from "./kinds.ts";
import { secretsOf } from "./store.ts";

/**
 * What the integration form sent, checked against what its kind asks for.
 * Given the integration being changed, anything left out keeps its value —
 * a secret too, when it is sent empty, since the UI never has it to send.
 */
export function integrationFields(
  input: Partial<NewIntegration>,
  existing?: Integration,
) {
  const kind = existing?.kind ?? String(input.kind ?? "");
  const driver = driverFor(kind);
  if (!driver) throw new Refusal(400, "No such kind of integration.");
  const projectId = existing?.projectId ?? String(input.projectId ?? "");
  if (!findProject(projectId)) throw new Refusal(400, "No such project.");

  const given =
    input.settings && typeof input.settings === "object" ? input.settings : {};
  const settings: Record<string, string> = {};
  const secrets: Record<string, string> = existing
    ? secretsOf(existing.id)
    : {};
  for (const field of driver.fields) {
    const sent = Object.hasOwn(given, field.key)
      ? String(given[field.key] ?? "").trim()
      : undefined;
    if (sent !== undefined && sent.length > 1000)
      throw new Refusal(400, `${field.label} is too long.`);

    if (field.type === "secret") {
      if (sent) secrets[field.key] = sent;
      if (field.required && !secrets[field.key])
        throw new Refusal(400, `${field.label} is needed.`);
      continue;
    }
    const value =
      (sent ?? existing?.settings[field.key] ?? "") || (field.default ?? "");
    if (field.required && !value)
      throw new Refusal(400, `${field.label} is needed.`);
    if (
      value &&
      field.options &&
      !field.options.some((option) => option.value === value)
    ) {
      throw new Refusal(400, `${field.label} cannot be ${value}.`);
    }
    settings[field.key] = value;
  }

  const enabled =
    input.enabled === undefined ? (existing?.enabled ?? true) : !!input.enabled;
  const assigneeId =
    input.assigneeId === undefined
      ? (existing?.assigneeId ?? null)
      : input.assigneeId || null;
  if (assigneeId !== null && !findMember(String(assigneeId)))
    throw new Refusal(400, "No such teammate.");

  return {
    driver,
    secrets,
    fields: {
      kind: driver.kind,
      projectId,
      settings,
      secrets: Object.keys(secrets).filter((key) => secrets[key]),
      enabled,
      assigneeId,
    },
  };
}

/** An integration's fields and secrets together, for its driver. */
export const configOf = (
  integration: Pick<Integration, "id" | "settings">,
): Config => ({ ...integration.settings, ...secretsOf(integration.id) });

/** Ask the service whether the fields work; a Refusal for the UI if not. */
export async function checkConfig(driver: Driver, config: Config) {
  try {
    await driver.check(config);
  } catch (error) {
    throw new Refusal(400, (error as Error).message);
  }
}
