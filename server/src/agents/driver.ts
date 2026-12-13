import type { AgentKind } from "../types.ts";

// AN AGENT, AS THE HUB DRIVES IT
//
// Each kind of agent is two halves. On the machine, remote/agent-<kind>.sh
// says how it is signed in, how a run of it is started in a task's
// container and how it is asked a question (see the functions it must
// define there). Here, a driver reads what a run writes, one JSON line at a
// time, and says what that means: words, actions, a session, an ending.
// Adding a kind is a new pair of those, an entry in agents/catalog.ts, and
// the program in the agent image (remote/image.sh), and the driver listed
// in drivers.ts.

/** How a run ended, as its agent said it. */
export interface Ending {
  /** True when the agent itself ended the run as a failure. */
  error: boolean;
  /** Its final message: the summary or question, or what went wrong. */
  result: string;
  /** How many turns it took, if it says. */
  turns?: number;
}

/** What one line of a run's transcript meant. */
export interface Reading {
  /** Something it said. */
  say?: string;
  /** Something it did, in a line. */
  did?: string;
  /** The session the run is in, so a later run can carry it on. */
  sessionId?: string;
  /** What it reported of the account's limits (see machines/usage.ts). */
  usage?: unknown;
  /** The run is over. */
  ending?: Ending;
}

/** Reads one run's transcript. It may remember what came before. */
export interface Reader {
  read(event: Record<string, any>): Reading[];
}

export interface AgentDriver {
  kind: AgentKind;
  /** A reader for a run that starts now (or is picked up again). */
  reader(): Reader;
  /** How the agent looks at a picture, for the prompt: "with your Read tool". */
  lookAtPictures: string;
}

/** One line of a value, for a log: the first, cut short. */
export const oneLine = (value: unknown) =>
  String(value ?? "").split("\n")[0]!.slice(0, 200);
