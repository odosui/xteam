import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, body, send } from "../http/core.ts";
import { accept, cleanUp, sendBack, stop } from "../runs/decisions.ts";
import { readLog } from "../runs/log.ts";
import { publish } from "../runs/publish.ts";
import { wake } from "../runs/wake.ts";
import {
  addTask,
  allTasks,
  findProject,
  findTask,
  projectsChanged,
  removeTask,
  tasksChanged,
} from "../store.ts";
import type { NewTask, Task } from "../types.ts";
import { taskFields } from "./fields.ts";
import { routeImages } from "./images.ts";

const now = () => new Date().toISOString();

/**
 * /api/tasks: add, change and remove tasks; their pictures and history; and
 * your decisions about them — accept, send back, stop, push.
 */
export async function routeTasks(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  id: string | undefined,
  action: string | undefined,
  sub?: string,
) {
  if (!id) {
    if (method === "GET") return send(res, 200, allTasks());
    if (method === "POST") {
      const input = await body<NewTask>(req);
      const project = findProject(String(input.projectId));
      if (!project) throw new Refusal(400, "No such project.");
      const number = project.nextNumber++;
      projectsChanged();
      const task: Task = {
        id: `${project.key}-${number}`,
        uid: `${project.key.toLowerCase()}-${number}-${randomBytes(3).toString("hex")}`,
        projectId: project.id,
        ...taskFields(input),
        images: [],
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
        startedAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      addTask(task);
      wake();
      return send(res, 201, task);
    }
    throw new Refusal(405, "Not that way.");
  }

  const task = findTask(id);
  if (!task) throw new Refusal(404, "No such task.");

  if (!action) {
    if (method === "PATCH") {
      const next = taskFields(await body<Partial<NewTask>>(req), task);
      if (next.assigneeId !== task.assigneeId && task.status === "working") {
        throw new Refusal(
          409,
          "It is being worked on. Stop the run before giving it to somebody else.",
        );
      }
      if (task.status === "done" && next.assigneeId !== task.assigneeId) {
        throw new Refusal(409, "It is done.");
      }
      Object.assign(task, next, { updatedAt: now() });
      tasksChanged();
      wake();
      return send(res, 200, task);
    }
    if (method === "DELETE") {
      if (task.status === "working") await stop(task);
      void cleanUp(task);
      removeTask(task.id);
      return send(res, 200, { ok: true });
    }
    throw new Refusal(405, "Not that way.");
  }

  if (action === "images") return routeImages(req, res, method, task, sub);
  if (action === "log" && method === "GET")
    return send(res, 200, readLog(task));
  if (method !== "POST") throw new Refusal(405, "Not that way.");

  switch (action) {
    case "accept":
      if (task.status !== "needs" || task.need !== "review") {
        throw new Refusal(409, "There is nothing to accept yet.");
      }
      if (task.unpushed.length > 0) {
        throw new Refusal(
          409,
          "Some of its commits are not on GitHub yet. Push them first.",
        );
      }
      try {
        await accept(task);
      } catch (error) {
        throw new Refusal(409, (error as Error).message);
      }
      return send(res, 200, task);

    case "send-back": {
      if (task.status !== "needs")
        throw new Refusal(409, "It is not waiting for you.");
      const comment = String(
        (await body<{ comment?: string }>(req)).comment ?? "",
      )
        .trim()
        .slice(0, 20_000);
      if (!comment && task.need !== "failed") {
        throw new Refusal(
          400,
          task.need === "question"
            ? "Write an answer."
            : "Say what should change.",
        );
      }
      if (!task.assigneeId)
        throw new Refusal(409, "Give it to somebody first.");
      sendBack(task, comment);
      return send(res, 200, task);
    }

    case "stop":
      if (task.status !== "working")
        throw new Refusal(409, "It is not running.");
      await stop(task);
      return send(res, 200, task);

    case "publish":
      if (task.status !== "needs" || task.unpushed.length === 0) {
        throw new Refusal(409, "There is nothing to push.");
      }
      await publish(task);
      return send(res, 200, task);
  }
  throw new Refusal(404, "Not found.");
}
