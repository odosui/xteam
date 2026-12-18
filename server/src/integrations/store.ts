import { join } from "node:path";
import { HOME } from "../config.ts";
import { broadcast, read, write } from "../store.ts";
import type { Integration } from "../types.ts";

// Integrations are kept in integrations.json, and their secrets — tokens —
// apart from them, in integration-secrets.json, by integration: like the
// GitHub tokens, no secret is ever in anything sent to a UI.

/** An integration as the hub keeps it. */
interface Kept extends Integration {
  /** The refs of everything it has made a task of, so none is made twice. */
  seen: string[];
}

/** Enough to remember for any integration: Rollbar and Sentry keep ids, not items. */
const MAX_SEEN = 5000;

const FILE = join(HOME, "integrations.json");
const SECRETS_FILE = join(HOME, "integration-secrets.json");

let integrations = read<Kept>(FILE);
// nothing is in the middle of looking after a restart
for (const integration of integrations) integration.syncing = false;

let secrets: Record<string, Record<string, string>> = (() => {
  const saved = read<never>(SECRETS_FILE) as unknown;
  return saved && typeof saved === "object" && !Array.isArray(saved)
    ? (saved as Record<string, Record<string, string>>)
    : {};
})();

const view = ({ seen: _, ...integration }: Kept): Integration => integration;

export const allIntegrations = () => integrations.map(view);

/** The integration itself, to change: call integrationsChanged after. */
export const findIntegration = (id: string) =>
  integrations.find((i) => i.id === id);

export const secretsOf = (id: string) => ({ ...secrets[id] });

export function addIntegration(
  integration: Integration,
  kept: Record<string, string>,
) {
  integrations.push({ ...integration, seen: [] });
  keepSecrets(integration.id, kept);
  integrationsChanged();
}

export function keepSecrets(id: string, kept: Record<string, string>) {
  secrets[id] = kept;
  write(SECRETS_FILE, secrets);
}

export function removeIntegration(id: string) {
  integrations = integrations.filter((i) => i.id !== id);
  delete secrets[id];
  write(SECRETS_FILE, secrets);
  integrationsChanged();
}

/** A project's integrations go with it. */
export function removeIntegrationsOf(projectId: string) {
  for (const i of integrations.filter((i) => i.projectId === projectId))
    removeIntegration(i.id);
}

export const hasSeen = (id: string, ref: string) =>
  !!findIntegration(id)?.seen.includes(ref);

export function markSeen(id: string, ref: string) {
  const integration = findIntegration(id);
  if (!integration || integration.seen.includes(ref)) return;
  integration.seen.push(ref);
  if (integration.seen.length > MAX_SEEN)
    integration.seen.splice(0, integration.seen.length - MAX_SEEN);
}

/** Say that an integration changed: tell the UIs, and write it down. */
export function integrationsChanged() {
  write(FILE, integrations);
  broadcast({ type: "integrations", integrations: allIntegrations() });
}
