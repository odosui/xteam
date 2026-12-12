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

/** A Claude login in progress on a machine. Never stored. */
export interface Login {
  state: "starting" | "awaiting-code" | "checking" | "failed";
  /** The page to sign in on. */
  url?: string;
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
}

/** The names Claude Code takes for "the latest model of this kind". */
export type ModelAlias = "fable" | "opus" | "sonnet" | "haiku";

export type MemberState = "checking" | "ready" | "failed";

/**
 * A teammate: a Claude of one kind, on one machine. It is `ready` once that
 * model has answered a question from that machine — until then it is only a
 * name.
 */
export interface Member {
  id: string;
  name: string;
  machineId: string;
  model: ModelAlias;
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
  model: ModelAlias;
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
  /** Why the last run failed, or what went wrong after it. */
  error: string | null;
  /** Something worth knowing that is not a failure. */
  notice: string | null;
  /** What you said when you sent it back, waiting for the next run. */
  reply: { to: Need; comment: string } | null;
  /** Claude's session, so the next run carries on in the same conversation. */
  sessionId: string | null;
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
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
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

export interface GitHubStatus {
  connected: boolean;
  login: string | null;
}

export type HubEvent =
  | { type: "machines"; machines: Machine[] }
  | { type: "machine"; machine: Machine }
  | { type: "removed"; id: string }
  | { type: "members"; members: Member[] }
  | { type: "projects"; projects: Project[] }
  | { type: "tasks"; tasks: Task[] }
  | { type: "github"; github: GitHubStatus };
