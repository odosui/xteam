import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { HOME } from "./config.ts";
import type {
  HubEvent,
  Machine,
  Member,
  Project,
  Step,
  StepId,
  Task,
} from "./types.ts";

mkdirSync(HOME, { recursive: true, mode: 0o700 });

const FILE = join(HOME, "machines.json");

export const STEP_ORDER: StepId[] = [
  "connect",
  "docker",
  "image",
  "login",
  "runner",
  "verify",
];

export const freshSteps = (): Step[] =>
  STEP_ORDER.map((id) => ({ id, state: "pending", log: [] }));

function load(): Machine[] {
  let saved: Machine[];
  try {
    saved = JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
  // nothing survives a restart of the hub half-done: whatever was running
  // when it stopped is said to have stopped, and can be run again
  for (const machine of saved) {
    machine.busy = false;
    machine.login = null;
    machine.checkingUsage = false;
    for (const step of machine.steps) {
      if (step.state === "running") {
        step.state = "failed";
        step.error = "The hub stopped while this was running.";
      }
    }
    if (machine.state === "setting-up") machine.state = "failed";
  }
  return saved;
}

const machines = load();

export const allMachines = () => machines;
export const findMachine = (id: string) => machines.find((m) => m.id === id);

export function addMachine(machine: Machine) {
  machines.push(machine);
  touch(machine);
}

export function removeMachine(id: string) {
  const at = machines.findIndex((m) => m.id === id);
  if (at === -1) return;
  machines.splice(at, 1);
  save();
  broadcast({ type: "removed", id });
  // a teammate has nowhere to be without its machine
  if (members.some((m) => m.machineId === id)) {
    members = members.filter((m) => m.machineId !== id);
    membersChanged();
  }
}

// THE TEAM
const MEMBERS_FILE = join(HOME, "members.json");

let members: Member[] = (() => {
  try {
    const saved = JSON.parse(readFileSync(MEMBERS_FILE, "utf8")) as Member[];
    // teammates from before there was more than one kind of agent
    for (const member of saved) member.agent ??= "claude";
    return saved;
  } catch {
    return [];
  }
})();

export const allMembers = () => members;
export const findMember = (id: string) => members.find((m) => m.id === id);

export function addMember(member: Member) {
  members.push(member);
  membersChanged();
}

export function removeMember(id: string) {
  members = members.filter((m) => m.id !== id);
  membersChanged();
}

/** Say that the team changed: tell the UIs, and write it down. */
export function membersChanged() {
  const tmp = `${MEMBERS_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(members, null, 2), { mode: 0o600 });
  renameSync(tmp, MEMBERS_FILE);
  broadcast({ type: "members", members });
}

// WHO IS LISTENING
//
// Every open UI holds one stream; each change to a machine is sent down all
// of them. A machine in the middle of setup changes many times a second —
// every line it prints is a change — so changes are gathered for a moment
// and sent as one.
type Listener = (event: HubEvent) => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function broadcast(event: HubEvent) {
  for (const listener of listeners) listener(event);
}

const dirty = new Set<string>();
let flush: NodeJS.Timeout | null = null;

/** Say that a machine changed: tell the UIs, and write it down. */
export function touch(machine: Machine) {
  dirty.add(machine.id);
  flush ??= setTimeout(() => {
    flush = null;
    for (const id of dirty) {
      const changed = findMachine(id);
      if (changed) broadcast({ type: "machine", machine: changed });
    }
    dirty.clear();
    save();
  }, 60);
}

function save() {
  // a login in progress is never written: it holds a one-time sign-in link
  const out = machines.map((m) => ({ ...m, busy: false, login: null }));
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(out, null, 2), { mode: 0o600 });
  renameSync(tmp, FILE);
}

// PROJECTS AND TASKS
export function read<T>(file: string): T[] {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T[];
  } catch {
    return [];
  }
}

export function write(file: string, data: unknown) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
}

const PROJECTS_FILE = join(HOME, "projects.json");
const TASKS_FILE = join(HOME, "tasks.json");
export const LOGS = join(HOME, "logs");
mkdirSync(LOGS, { recursive: true, mode: 0o700 });
/** Each task's pictures, in a folder named for its uid. */
export const IMAGES = join(HOME, "images");
mkdirSync(IMAGES, { recursive: true, mode: 0o700 });

let projects = read<Project>(PROJECTS_FILE);
let tasks = read<Task>(TASKS_FILE);
// tasks from before there were pictures, theirs or their agents'
for (const task of tasks) {
  task.images ??= [];
  task.shots ??= [];
}

export const allProjects = () => projects;
export const findProject = (id: string) => projects.find((p) => p.id === id);

export function addProject(project: Project) {
  projects.push(project);
  projectsChanged();
}

export function removeProject(id: string) {
  projects = projects.filter((p) => p.id !== id);
  projectsChanged();
}

export function projectsChanged() {
  write(PROJECTS_FILE, projects);
  broadcast({ type: "projects", projects });
}

export const allTasks = () => tasks;
export const findTask = (id: string) => tasks.find((t) => t.id === id);

export function addTask(task: Task) {
  tasks.push(task);
  tasksChanged();
}

export function removeTask(id: string) {
  const task = findTask(id);
  if (!task) return;
  tasks = tasks.filter((t) => t !== task);
  rmSync(join(LOGS, `${task.uid}.jsonl`), { force: true });
  rmSync(join(IMAGES, task.uid), { recursive: true, force: true });
  tasksChanged();
}

// a task being worked on changes every few seconds — each thing its agent
// does is a change — so changes are gathered for a moment, as for machines
let tasksFlush: NodeJS.Timeout | null = null;

/** Say that a task changed: tell the UIs, and write it down. */
export function tasksChanged() {
  tasksFlush ??= setTimeout(() => {
    tasksFlush = null;
    write(TASKS_FILE, tasks);
    broadcast({ type: "tasks", tasks });
  }, 80);
}
