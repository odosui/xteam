// What the hub and the UI say to each other. Imported by both, so it holds
// types only: nothing here may reach for Node or the browser.

/** The stages of setting a machine up, in order. */
export type StepId =
  | "connect"
  | "docker"
  | "image"
  | "login"
  | "runner"
  | "verify";

/** `waiting` is a step that cannot go on without the person at the UI. */
export type StepState = "pending" | "running" | "done" | "failed" | "waiting";

export interface Step {
  id: StepId;
  state: StepState;
  /** One line on how it went. */
  detail?: string;
  error?: string;
  /** What the machine printed while it ran. */
  log: string[];
}

export type MachineState =
  | "setting-up"
  | "needs-login"
  | "ready"
  | "failed"
  | "unreachable";

// AGENTS
//
// The programs that do the work: Claude Code and Codex, each run headless
// in a container. What the hub needs to know about each is in
// server/src/agents; a machine can be signed in to any of them, and each
// teammate is one of them.

export type AgentKind = "claude" | "codex";

/**
 * A sign-in in progress on a machine. Never stored. Claude hands over a
 * page that gives a code to type back (`awaiting-code`); Codex shows a code
 * to enter on its page, and waits until that is done (`awaiting-approval`).
 */
export interface Login {
  agent: AgentKind;
  state: "starting" | "awaiting-code" | "awaiting-approval" | "checking" | "failed";
  /** The page to sign in on. */
  url?: string;
  /** The code to enter on that page, when the machine gives one. */
  userCode?: string;
  error?: string;
}

/**
 * Somewhere agents run: anything that answers SSH. The hub knows nothing
 * else about it — a container on this laptop and a rented server are the
 * same thing here.
 */
export interface Machine {
  id: string;
  name: string;
  host: string;
  /** Left to SSH's own configuration when null. */
  port: number | null;
  user: string | null;
  identityFile: string | null;
  state: MachineState;
  /** True while the hub is running something on it. */
  busy: boolean;
  /** What the machine has told the hub about itself: os, arch, docker… */
  facts: Record<string, string>;
  steps: Step[];
  login: Login | null;
  addedAt: string;
  checkedAt: string | null;
  /** How much of its Claude account's limits were used, when last heard. Claude only. */
  usage?: Usage | null;
  /** True while a usage check is running on it. */
  checkingUsage?: boolean;
  /** Why the last usage check found nothing, when it did not. */
  usageError?: string | null;
}

/**
 * One of the account's rolling limits: five_hour, seven_day, and whatever
 * others Claude reports (a weekly one for a single model, say).
 */
export interface UsageWindow {
  /** From 0 to 1. */
  utilization: number;
  resetsAt: string | null;
  /** allowed, allowed_warning or rejected. */
  status: string | null;
}

/**
 * What Claude Code says about the account's limits in the stream of every
 * run. Read off task runs as they happen, and off a short question when
 * asked for.
 */
export interface Usage {
  status: string | null;
  windows: Record<string, UsageWindow>;
  seenAt: string;
}

/** The names Claude Code takes for "the latest model of this kind". */
export type ModelAlias = "fable" | "opus" | "sonnet" | "haiku";

/** A model a kind of agent offers: what it is called there, and here. */
export interface ModelChoice {
  value: string;
  label: string;
}

export type MemberState = "checking" | "ready" | "failed";

/**
 * A teammate: one agent (Claude Code, Codex) with one model, on one machine.
 * It is `ready` once that model has answered a question from that machine
 * — until then it is only a name.
 */
export interface Member {
  id: string;
  name: string;
  machineId: string;
  /** Which program does its work. */
  agent: AgentKind;
  /** A Claude alias (`opus`), or a Codex model's name; `default` lets Codex choose. */
  model: string;
  /** The colour of its avatar. */
  hue: string;
  state: MemberState;
  /** The model that actually answered, by its full name. */
  modelName: string | null;
  /** Why it could not answer, when it could not. */
  error: string | null;
  addedAt: string;
  checkedAt: string | null;
}

export interface NewMember {
  name: string;
  machineId: string;
  /** Claude, when left out. */
  agent?: AgentKind;
  model: string;
}

export interface NewMachine {
  name: string;
  host: string;
  port?: number | null;
  user?: string | null;
  identityFile?: string | null;
}

/** One of a project's repositories on GitHub. */
export interface ProjectRepo {
  /** `owner/name`. */
  repo: string;
  /** The branch work starts from, and pull requests go to. */
  base: string;
  /** The folder it is checked out in, beside the project's others. */
  dir: string;
}

export interface Project {
  id: string;
  /** The prefix of its task numbers: `XT`. */
  key: string;
  name: string;
  description: string;
  repos: ProjectRepo[];
  /** Whose GitHub token the project has, if it has one. The token stays in the hub. */
  githubLogin?: string | null;
  /** The number the next task takes. */
  nextNumber: number;
  addedAt: string;
}

export interface NewProject {
  name: string;
  key?: string;
  description?: string;
  /** Each `owner/name`, or a GitHub address; a base branch may follow a `#`. */
  repos?: string[];
  /**
   * A fine-grained GitHub token for its repositories; null to take its token
   * away, left out to keep it as it is.
   */
  githubToken?: string | null;
}

export type Priority = "high" | "medium" | "low";

/**
 * Where a task stands. `needs` is waiting on you — see `need` for what it
 * wants. `done` is yours alone to give: an agent can only ever get a task as
 * far as `needs`.
 */
export type TaskStatus = "todo" | "working" | "needs" | "done";

/** What a task that needs you needs: a look at its result, an answer, a decision about a failure. */
export type Need = "review" | "question" | "failed";

export interface TaskPull {
  repo: string;
  number: number;
  url: string;
  merged: boolean;
}

/** A picture that goes with a task, for its agent to look at. */
export interface TaskImage {
  id: string;
  /** The file's name, as it was when it was added. */
  name: string;
  type: string;
  size: number;
  addedAt: string;
  /** Whether an agent has been told about it yet. */
  sent: boolean;
}

/**
 * A picture the agent made for whoever reviews its work — a screenshot of a
 * changed screen, say. Its summary shows it as `![…](/shots/<name>)`.
 */
export interface TaskShot {
  /** New each time the picture is taken in, so the UI never shows an old one. */
  id: string;
  /** The file's name in /shots. */
  name: string;
  type: string;
  size: number;
}

export interface Task {
  /** The project's key and a number: `XT-12`. */
  id: string;
  /** Its name on the machine: folder, container. */
  uid: string;
  projectId: string;
  title: string;
  description: string;
  /** Pictures that go with the description, oldest first. */
  images: TaskImage[];
  status: TaskStatus;
  priority: Priority;
  assigneeId: string | null;
  need: Need | null;
  /** What is happening to it right now, in a line. */
  note: string | null;
  /** What the agent said when it last finished: its summary, or its question. */
  summary: string | null;
  /** The pictures it left for you when it last finished. */
  shots: TaskShot[];
  /** Why the last run failed, or what went wrong after it. */
  error: string | null;
  /** Something worth knowing that is not a failure. */
  notice: string | null;
  /** What you said when you sent it back, waiting for the next run. */
  reply: { to: Need; comment: string } | null;
  /** The agent's session, so the next run carries on in the same conversation. */
  sessionId: string | null;
  /** Which agent that session belongs to: another cannot carry it on. */
  agent?: AgentKind | null;
  /** The machine its workspace is on. */
  machineId: string | null;
  /** The branch its work is on, in every repository. Set by the first run. */
  branch: string | null;
  /** The commit each repository's branch was last pushed at, by folder. */
  pushed: Record<string, string>;
  /** The commit each repository's branch stood at after the last run, by folder. */
  heads: Record<string, string>;
  /** Folders with commits that are not on GitHub yet. */
  unpushed: string[];
  pulls: TaskPull[];
  /** How many times an agent has run on it. */
  runs: number;
  /** How much of the current run's transcript the hub has read. */
  offset: number;
  /** Where it came from, when an integration made it rather than a person. */
  source?: TaskSource | null;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What an integration made a task from: a Rollbar item, say. */
export interface TaskSource {
  integrationId: string;
  kind: IntegrationKind;
  /** The thing's own id in the other service, unique within the integration. */
  ref: string;
  /** How the other service names it, briefly: `Rollbar #42`. */
  label: string;
  /** Where to see it there, if the hub knows. */
  url: string | null;
}

// INTEGRATIONS
//
// Other services a project hears from. Each kind of integration is
// described by the hub (see server/src/integrations): what it asks for, and
// how it turns what it finds into tasks. The UI only draws the fields it is
// told about, so a new kind needs no change to the UI.

export type IntegrationKind = "rollbar" | "sentry";

/** One thing a kind of integration asks for. */
export interface IntegrationField {
  key: string;
  label: string;
  /** A secret is never sent back to a UI: it can only be replaced. */
  type: "text" | "secret" | "select";
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** The choices of a `select`. */
  options?: { value: string; label: string }[];
  /** What it is when nothing is given. */
  default?: string;
}

/** A kind of integration, as the UI needs to know it. */
export interface IntegrationKindInfo {
  kind: IntegrationKind;
  name: string;
  /** What it does, in a sentence. */
  description: string;
  fields: IntegrationField[];
}

export interface Integration {
  id: string;
  projectId: string;
  kind: IntegrationKind;
  /** Its fields that are not secrets, by key. */
  settings: Record<string, string>;
  /** The keys of the secret fields it has been given. */
  secrets: string[];
  /** Whether it is looking for new things. */
  enabled: boolean;
  /** Who the tasks it makes are given to; nobody, to wait for you. */
  assigneeId: string | null;
  /** True while it is looking. */
  syncing: boolean;
  /** Why it last failed to look, if it did. */
  error: string | null;
  /** When it last looked and succeeded. */
  syncedAt: string | null;
  /** How many tasks it has made. */
  made: number;
  /** Only what first appears after this becomes a task. */
  since: string;
  addedAt: string;
}

export interface NewIntegration {
  projectId: string;
  kind: IntegrationKind;
  /**
   * Its fields, by key. A secret left out or empty keeps the one it has;
   * any other field left out keeps its value.
   */
  settings?: Record<string, string>;
  enabled?: boolean;
  assigneeId?: string | null;
}

export interface NewTask {
  projectId: string;
  title: string;
  description?: string;
  priority?: Priority;
  assigneeId?: string | null;
}

/** A line of a task's history: what the agent said and did, and what you said. */
export interface LogEntry {
  at: string;
  kind: "say" | "do" | "you" | "hub";
  text: string;
}

export type HubEvent =
  | { type: "machines"; machines: Machine[] }
  | { type: "machine"; machine: Machine }
  | { type: "removed"; id: string }
  | { type: "members"; members: Member[] }
  | { type: "projects"; projects: Project[] }
  | { type: "tasks"; tasks: Task[] }
  | { type: "integrations"; integrations: Integration[] };
