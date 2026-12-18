import type { IntegrationKind, IntegrationKindInfo } from "../types.ts";
import type { Driver } from "./driver.ts";
import { rollbar } from "./rollbar.ts";
import { sentry } from "./sentry.ts";

const DRIVERS: Record<IntegrationKind, Driver> = {
  rollbar,
  sentry,
};

export const driverFor = (kind: string): Driver | undefined =>
  Object.hasOwn(DRIVERS, kind) ? DRIVERS[kind as IntegrationKind] : undefined;

export const kindInfos = (): IntegrationKindInfo[] =>
  Object.values(DRIVERS).map(({ kind, name, description, fields }) => ({
    kind,
    name,
    description,
    fields,
  }));
