import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, body, send } from "../http/core.ts";
import { wake } from "../runs/wake.ts";
import {
  allMembers,
  findMember,
  membersChanged,
  removeMember,
} from "../store.ts";
import type { NewMember } from "../types.ts";
import { agentOf } from "../agents/catalog.ts";
import { memberFields } from "./fields.ts";
import { checkMember, createMember } from "./members.ts";

/** /api/members: the team — add, change and remove teammates; check them again. */
export async function routeMembers(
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
    // a new name is only a name; a new agent, model or machine has to prove itself
    const moved =
      next.machineId !== member.machineId ||
      next.agent !== agentOf(member) ||
      next.model !== member.model;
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
