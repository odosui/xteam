import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { redact } from "../ssh/client.ts";
import { LOGS } from "../store.ts";
import type { LogEntry, Task } from "../types.ts";

// THE HISTORY OF A TASK
//
// What its agent said and did, what you said, and what the hub did about
// it, a line each, in a file of the task's own.

export function log(task: Task, kind: LogEntry["kind"], text: string) {
  const entry: LogEntry = {
    at: new Date().toISOString(),
    kind,
    text: redact(text).slice(0, 6000),
  };
  appendFileSync(join(LOGS, `${task.uid}.jsonl`), `${JSON.stringify(entry)}\n`);
}

export function readLog(task: Task): LogEntry[] {
  try {
    return readFileSync(join(LOGS, `${task.uid}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-600)
      .map((line) => JSON.parse(line) as LogEntry);
  } catch {
    return [];
  }
}
