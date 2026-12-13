import { githubToken, mergePull } from "../services/github.ts";
import { findMachine } from "../store.ts";
import type { ProjectRepo, Task } from "../types.ts";
import { log } from "./log.ts";
import { inTurn, onMachine } from "./machine.ts";
import { touch } from "./state.ts";
import { wake } from "./wake.ts";

// YOUR DECISIONS
//
// What only you can do about a task: call it done, send it back, stop it.

/** It is good: merge what it made, and call it done. */
export async function accept(task: Task) {
  for (const pull of task.pulls) {
    if (pull.merged) continue;
    await mergePull(pull.repo, pull.number, githubToken(task.projectId));
    pull.merged = true;
    log(task, "hub", `Merged ${pull.url}`);
    touch(task);
  }
  log(task, "hub", "Accepted.");
  touch(task, {
    status: "done",
    need: null,
    note: null,
    error: null,
    notice: null,
  });
  void cleanUp(task);
}

/** Not yet: back to the teammate, with what you have to say. */
export function sendBack(task: Task, comment: string) {
  touch(task, {
    status: "todo",
    reply: { to: task.need ?? "failed", comment },
    need: null,
    note: task.need === "failed" ? "Waiting to be tried again" : "Sent back",
  });
  wake();
}

export async function stop(task: Task) {
  const machine = task.machineId ? findMachine(task.machineId) : undefined;
  log(task, "hub", "Stopped by you.");
  touch(task, {
    status: "needs",
    need: "failed",
    error: "You stopped it.",
    note: null,
    startedAt: null,
  });
  if (machine)
    await onMachine(machine, task, "task-stop", { timeoutMs: 60_000 });
}

/** Take a task's workspace off its machine. */
export async function cleanUp(task: Task, repos?: ProjectRepo[]) {
  const machine = task.machineId ? findMachine(task.machineId) : undefined;
  if (!machine) return;
  // a copy: the task itself may be on its way to another machine, or gone
  const gone = { ...task };
  await inTurn(machine, () =>
    onMachine(machine, gone, "task-clean", { repos, timeoutMs: 120_000 }),
  );
}
