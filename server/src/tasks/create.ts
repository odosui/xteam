import { randomBytes } from "node:crypto";
import { wake } from "../runs/wake.ts";
import { addTask, projectsChanged } from "../store.ts";
import type { NewTask, Project, Task, TaskSource } from "../types.ts";
import { taskFields } from "./fields.ts";

/**
 * A new task in a project, numbered next: from the form, or from an
 * integration, which says where it came from.
 */
export function createTask(
  project: Project,
  input: Partial<NewTask>,
  source: TaskSource | null = null,
): Task {
  const fields = taskFields(input);
  const number = project.nextNumber++;
  projectsChanged();
  const now = new Date().toISOString();
  const task: Task = {
    id: `${project.key}-${number}`,
    uid: `${project.key.toLowerCase()}-${number}-${randomBytes(3).toString("hex")}`,
    projectId: project.id,
    ...fields,
    images: [],
    shots: [],
    status: "todo",
    need: null,
    note: null,
    summary: null,
    error: null,
    notice: null,
    reply: null,
    sessionId: null,
    machineId: null,
    branch: null,
    pushed: {},
    heads: {},
    unpushed: [],
    pulls: [],
    runs: 0,
    offset: 0,
    source,
    startedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  addTask(task);
  wake();
  return task;
}
