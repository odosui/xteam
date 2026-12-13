import type { IntegrationKind, IntegrationKindInfo } from "../types.ts";
import type { Driver } from "./driver.ts";
import { rollbar } from "./rollbar.ts";

/** Every kind of integration there is. */
const DRIVERS: Record<IntegrationKind, Driver> = {
  rollbar,
};

export const driverFor = (kind: string): Driver | undefined =>
  Object.hasOwn(DRIVERS, kind) ? DRIVERS[kind as IntegrationKind] : undefined;

/** What the UI needs to know of each kind: what it is, and what it asks for. */
export const kindInfos = (): IntegrationKindInfo[] =>
  Object.values(DRIVERS).map(({ kind, name, description, fields }) => ({
    kind,
    name,
    description,
    fields,
  }));
