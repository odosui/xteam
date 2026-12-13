import { Refusal } from "../http/core.ts";
import { allMembers, findMachine, findMember } from "../store.ts";
import type { ModelAlias, NewMember } from "../types.ts";
import { MODELS } from "./members.ts";

/**
 * What the teammate form sent, checked. Given the teammate being changed,
 * anything left out keeps its value.
 */
export function memberFields(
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
