import { Refusal } from "../http/core.ts";
import { allMembers, findMachine, findMember } from "../store.ts";
import { AGENTS, agentOf, isAgentKind, modelFits } from "../agents/catalog.ts";
import type { AgentKind, NewMember } from "../types.ts";

/**
 * What the teammate form sent, checked. Given the teammate being changed,
 * anything left out keeps its value.
 */
export function memberFields(
  input: Partial<NewMember>,
  existingId?: string,
): NewMember & { agent: AgentKind } {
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

  const agent = input.agent === undefined ? agentOf(existing) : input.agent;
  if (!isAgentKind(agent)) throw new Refusal(400, "Pick Claude or Codex.");

  // a new kind of agent takes its own default unless a model is given
  const model = String(
    input.model ??
      (existing && agentOf(existing) === agent
        ? existing.model
        : AGENTS[agent].defaultModel),
  ).trim();
  if (!modelFits(agent, model))
    throw new Refusal(
      400,
      AGENTS[agent].anyModel
        ? `Name a model ${AGENTS[agent].name} knows, or leave it at its default.`
        : "Pick a model.",
    );

  return { name, machineId, agent, model };
}
