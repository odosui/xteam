import { Refusal } from "../http/core.ts";
import { findMember } from "../store.ts";
import type { NewTask, Priority, Task } from "../types.ts";

const PRIORITIES: Priority[] = ["high", "medium", "low"];

/**
 * What the task form sent, checked. Given the task being changed, anything
 * left out keeps its value.
 */
export function taskFields(input: Partial<NewTask>, existing?: Task) {
  const title = (
    input.title === undefined ? (existing?.title ?? "") : String(input.title)
  )
    .replace(/\s+/g, " ")
    .trim();
  if (!title || title.length > 200)
    throw new Refusal(400, "Give the task a title of up to 200 characters.");
  const description = String(
    input.description ?? existing?.description ?? "",
  ).slice(0, 20_000);
  const priority = (input.priority ??
    existing?.priority ??
    "medium") as Priority;
  if (!PRIORITIES.includes(priority))
    throw new Refusal(400, "The priority is high, medium or low.");
  const assigneeId =
    input.assigneeId === undefined
      ? (existing?.assigneeId ?? null)
      : input.assigneeId;
  if (assigneeId !== null && !findMember(String(assigneeId)))
    throw new Refusal(400, "No such teammate.");
  return { title, description, priority, assigneeId };
}
