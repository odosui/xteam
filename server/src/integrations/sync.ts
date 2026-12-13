import { SYNC_MS } from "../config.ts";
import { createTask } from "../tasks/create.ts";
import { allTasks, findMember, findProject } from "../store.ts";
import { IntegrationError } from "./driver.ts";
import { configOf } from "./fields.ts";
import { driverFor } from "./kinds.ts";
import {
  allIntegrations,
  findIntegration,
  hasSeen,
  integrationsChanged,
  markSeen,
} from "./store.ts";

// LOOKING FOR NEW THINGS
//
// Every few minutes each integration that is on asks its service what is
// new, and each new thing becomes a task in its project — once: what it has
// made a task of is remembered, so a task you delete is not made again.

/** No more than this many tasks at a time, so a flood of errors comes in slowly. */
const MAX_AT_ONCE = 20;

const shorten = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** Look for new things in one integration's service now, and make tasks of them. */
export async function syncIntegration(id: string) {
  const integration = findIntegration(id);
  if (!integration || integration.syncing) return;
  const driver = driverFor(integration.kind);
  if (!driver || !findProject(integration.projectId)) return;

  integration.syncing = true;
  integrationsChanged();
  try {
    const config = configOf(integration);
    const found = await driver.find(config, integration.since);
    let made = 0;
    for (const thing of found) {
      if (made >= MAX_AT_ONCE) break;
      if (hasSeen(id, thing.ref)) continue;
      // a task already made of it, perhaps before the hub last stopped
      const already = allTasks().some(
        (t) =>
          t.source?.integrationId === id && t.source.ref === thing.ref,
      );
      if (!already) {
        let description: string;
        try {
          description = await thing.describe();
        } catch {
          description = `${thing.label}${thing.url ? `: ${thing.url}` : ""}`;
        }
        // it may have been removed, or its project, while that was asked for
        const project = findProject(integration.projectId);
        if (findIntegration(id) !== integration || !project) return;
        const assigneeId =
          integration.assigneeId && findMember(integration.assigneeId)
            ? integration.assigneeId
            : null;
        createTask(
          project,
          {
            title: shorten(thing.title, 200),
            description,
            priority: thing.priority,
            assigneeId,
          },
          {
            integrationId: id,
            kind: integration.kind,
            ref: thing.ref,
            label: thing.label,
            url: thing.url,
          },
        );
        integration.made++;
        made++;
      }
      markSeen(id, thing.ref);
    }
    integration.error = null;
    integration.syncedAt = new Date().toISOString();
  } catch (error) {
    if (!(error instanceof IntegrationError)) console.error(error);
    integration.error =
      error instanceof IntegrationError
        ? error.message
        : `It tripped over something: ${(error as Error).message}`;
  } finally {
    integration.syncing = false;
    if (findIntegration(id) === integration) integrationsChanged();
  }
}

/** Every integration that is on, now and every few minutes from now on. */
export function startIntegrations() {
  const all = () => {
    for (const integration of allIntegrations())
      if (integration.enabled) void syncIntegration(integration.id);
  };
  setTimeout(all, 5_000);
  setInterval(all, SYNC_MS);
}
