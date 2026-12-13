import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Refusal, body, send } from "../http/core.ts";
import { removeIntegrationsOf } from "../integrations/store.ts";
import { cleanUp } from "../runs/decisions.ts";
import { keepToken } from "../services/github.ts";
import {
  addProject,
  allProjects,
  allTasks,
  findProject,
  projectsChanged,
  removeProject,
  removeTask,
} from "../store.ts";
import type { NewProject, Project } from "../types.ts";
import { projectFields } from "./fields.ts";

const now = () => new Date().toISOString();

/** /api/projects: add, change and remove projects, with their repositories and GitHub token. */
export async function routeProjects(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  id: string | undefined,
) {
  if (!id) {
    if (method === "GET") return send(res, 200, allProjects());
    if (method === "POST") {
      const { fields, token } = await projectFields(await body<NewProject>(req));
      const project: Project = {
        id: randomBytes(5).toString("hex"),
        ...fields,
        nextNumber: 1,
        addedAt: now(),
      };
      keepToken(project.id, token, fields.githubLogin ?? "");
      addProject(project);
      return send(res, 201, project);
    }
    throw new Refusal(405, "Not that way.");
  }

  const project = findProject(id);
  if (!project) throw new Refusal(404, "No such project.");

  if (method === "PATCH") {
    const { fields: next, token } = await projectFields(
      await body<NewProject>(req),
      project,
    );
    // task numbers already carry the old key
    if (
      next.key !== project.key &&
      allTasks().some((t) => t.projectId === project.id)
    ) {
      throw new Refusal(
        409,
        "The key cannot change once the project has tasks.",
      );
    }
    keepToken(project.id, token, next.githubLogin ?? "");
    Object.assign(project, next);
    projectsChanged();
    return send(res, 200, project);
  }

  if (method === "DELETE") {
    const tasks = allTasks().filter((t) => t.projectId === project.id);
    if (tasks.some((t) => t.status === "working")) {
      throw new Refusal(
        409,
        "An agent is working on one of its tasks. Stop it first.",
      );
    }
    for (const task of tasks) {
      void cleanUp(task, project.repos);
      removeTask(task.id);
    }
    removeIntegrationsOf(project.id);
    removeProject(project.id);
    keepToken(project.id, null);
    return send(res, 200, { ok: true });
  }
  throw new Refusal(405, "Not that way.");
}
