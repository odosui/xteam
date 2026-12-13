import type { IntegrationKindInfo, Priority } from "../types.ts";

/** Its fields as given, secrets included, by key. Never sent to a UI. */
export type Config = Record<string, string>;

// something to become a task
export interface Found {
  ref: string; // id in the other service
  label: string;
  url: string | null;
  title: string;
  priority: Priority;
  describe(): Promise<string>;
}

export interface Driver extends IntegrationKindInfo {
  check(config: Config): Promise<void>;
  find(config: Config, since: string): Promise<Found[]>;
}

export class IntegrationError extends Error {}
