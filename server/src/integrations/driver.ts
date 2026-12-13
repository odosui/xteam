import type { IntegrationKindInfo, Priority } from "../types.ts";

// WHAT AN INTEGRATION IS
//
// A kind of integration is a driver: it says what it needs to be told (its
// fields, shown by the UI as they are), checks that what it was told works,
// and finds the things in its service that should be tasks. Everything else
// — keeping its settings and secrets, looking every few minutes, never
// making the same task twice, numbering and assigning the tasks — is the
// hub's, in this folder, and the same for every kind.
//
// To add one: write a driver beside rollbar.ts, add its kind to
// IntegrationKind in types.ts, and list it in kinds.ts.

/** Its fields as given, secrets included, by key. Never sent to a UI. */
export type Config = Record<string, string>;

/** Something in the other service that should be a task. */
export interface Found {
  /** Its own id there: the same thing must always have the same one. */
  ref: string;
  /** How the other service names it, briefly: `Rollbar #42`. */
  label: string;
  url: string | null;
  title: string;
  priority: Priority;
  /**
   * The task's description. Asked for only once it is going to be a task,
   * since it may take another request.
   */
  describe(): Promise<string>;
}

export interface Driver extends IntegrationKindInfo {
  /**
   * Make sure the fields work: the service can be reached, accepts the
   * credentials, and they allow what is needed. Throws a message for the
   * person at the UI if not.
   */
  check(config: Config): Promise<void>;
  /** What is open there now and first appeared after `since`, oldest first. */
  find(config: Config, since: string): Promise<Found[]>;
}

/** A failure a person can do something about, said in their terms. */
export class IntegrationError extends Error {}
