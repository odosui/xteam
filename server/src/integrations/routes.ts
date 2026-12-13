import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, body, send } from "../http/core.ts";
import type { Integration, NewIntegration } from "../types.ts";
import { checkConfig, configOf, integrationFields } from "./fields.ts";
import { kindInfos } from "./kinds.ts";
import {
  addIntegration,
  allIntegrations,
  findIntegration,
  integrationsChanged,
  keepSecrets,
  removeIntegration,
} from "./store.ts";
import { syncIntegration } from "./sync.ts";

const now = () => new Date().toISOString();

/**
 * /api/integrations: the kinds there are; add, change and remove a
 * project's integrations; have one look for new things now.
 */
export async function routeIntegrations(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  id: string | undefined,
  action: string | undefined,
) {
  if (id === "kinds" && method === "GET") return send(res, 200, kindInfos());

  if (!id) {
    if (method === "GET") return send(res, 200, allIntegrations());
    if (method === "POST") {
      const { driver, secrets, fields } = integrationFields(
        await body<NewIntegration>(req),
      );
      await checkConfig(driver, { ...fields.settings, ...secrets });
      const integration: Integration = {
        id: randomBytes(5).toString("hex"),
        ...fields,
        syncing: false,
        error: null,
        syncedAt: null,
        made: 0,
        // what is already there is not new
        since: now(),
        addedAt: now(),
      };
      addIntegration(integration, secrets);
      if (integration.enabled) void syncIntegration(integration.id);
      return send(res, 201, integration);
    }
    throw new Refusal(405, "Not that way.");
  }

  const integration = findIntegration(id);
  if (!integration) throw new Refusal(404, "No such integration.");

  if (!action && method === "PATCH") {
    const { driver, secrets, fields } = integrationFields(
      await body<Partial<NewIntegration>>(req),
      integration,
    );
    const config = { ...fields.settings, ...secrets };
    const before = configOf(integration);
    // only a change to what reaches the service is checked with it again
    const keys = new Set([...Object.keys(config), ...Object.keys(before)]);
    if ([...keys].some((key) => (config[key] ?? "") !== (before[key] ?? "")))
      await checkConfig(driver, config);
    keepSecrets(integration.id, secrets);
    Object.assign(integration, fields, { error: null });
    integrationsChanged();
    if (integration.enabled) void syncIntegration(integration.id);
    const { seen: _, ...shown } = integration;
    return send(res, 200, shown);
  }

  if (!action && method === "DELETE") {
    removeIntegration(integration.id);
    return send(res, 200, { ok: true });
  }

  if (action === "sync" && method === "POST") {
    if (!integration.enabled) throw new Refusal(409, "It is turned off.");
    void syncIntegration(integration.id);
    return send(res, 202, { ok: true });
  }
  throw new Refusal(404, "Not found.");
}
