import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  checkToken,
  githubToken,
  keepToken,
  lookUpRepo,
} from "./services/github.ts";
import { Refusal, body, send } from "./utils/http.ts";
import { accept, cleanUp, sendBack, stop } from "./runs/decisions.ts";
import { routeImages } from "./images.ts";
import { readLog } from "./runs/log.ts";
import { publish } from "./runs/publish.ts";
import { wake } from "./runs/wake.ts";
import {
  addProject,
  addTask,
  allProjects,
  allTasks,
  findMember,
  findProject,
  findTask,
  projectsChanged,
  removeProject,
  removeTask,
  tasksChanged,
} from "./store.ts";
import type {
  NewProject,
  NewTask,
  Priority,
  Project,
  ProjectRepo,
  Task,
} from "./types.ts";

const now = () => new Date().toISOString();

// PROJECTS
/**
 * A repository as somebody would type or paste it — `owner/name`, or any of
 * GitHub's addresses for it, with a branch after a `#` if not the default —
 * checked against GitHub.
 */
async function repoFrom(
  text: string,
  token: string | null,
): Promise<Omit<ProjectRepo, "dir">> {
  const [address = "", branch] = text.trim().split("#");
  const named =
    /^(?:https?:\/\/github\.com\/|git@github\.com:)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
      address.trim(),
    );
  if (!named)
    throw new Refusal(
      400,
      `"${text}" is not a GitHub repository: write it as owner/name.`,
    );
  const base = branch?.trim();
  if (
    base &&
    (!/^[A-Za-z0-9._\/-]+$/.test(base) ||
      base.startsWith("-") ||
      base.includes(".."))
  ) {
    throw new Refusal(400, `"${base}" is not a branch name.`);
  }
  const found = await lookUpRepo(`${named[1]}/${named[2]}`, token);
  return { repo: found.repo, base: base || found.defaultBranch };
}

async function projectFields(input: NewProject, existing?: Project) {
  const name = (
    input.name === undefined ? (existing?.name ?? "") : String(input.name)
  ).trim();
  if (!name || name.length > 40)
    throw new Refusal(400, "Give the project a name of up to 40 characters.");

  const others = allProjects().filter((p) => p !== existing);
  let key = String(input.key ?? existing?.key ?? "")
    .trim()
    .toUpperCase();
  if (!key) {
    // the initials of its words, or the start of its one word
    const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? ["P"];
    const guess = (
      words.length > 1 ? words.map((w) => w[0]).join("") : words[0]!
    ).slice(0, 3);
    const stem = /^[A-Z]/.test(guess)
      ? guess.padEnd(2, "X")
      : `P${guess}`.slice(0, 3);
    key = stem;
    for (let n = 2; others.some((p) => p.key === key); n++) key = `${stem}${n}`;
  }
  if (!/^[A-Z][A-Z0-9]{1,5}$/.test(key)) {
    throw new Refusal(
      400,
      "The key is two to six letters or digits, starting with a letter.",
    );
  }
  if (others.some((p) => p.key === key))
    throw new Refusal(409, `Another project already uses the key ${key}.`);

  // the token it is given, checked first: the repositories are looked up
  // with it. Left out, it keeps the one it has.
  let token = existing ? githubToken(existing.id) : null;
  let githubLogin = existing?.githubLogin ?? null;
  if (input.githubToken !== undefined) {
    token = String(input.githubToken ?? "").trim() || null;
    githubLogin = token ? await checkToken(token) : null;
  }

  let repos = existing?.repos ?? [];
  if (input.repos !== undefined) {
    if (!Array.isArray(input.repos) || input.repos.length > 12)
      throw new Refusal(400, "Up to twelve repositories.");
    const found = await Promise.all(
      input.repos
        .filter((r) => String(r).trim())
        .map((r) => repoFrom(String(r), token)),
    );
    repos = [];
    for (const repo of found) {
      if (repos.some((r) => r.repo.toLowerCase() === repo.repo.toLowerCase()))
        continue;
      // side by side in one folder: two of the same name take their owners' too
      const [owner, short] = repo.repo.split("/") as [string, string];
      const dir = repos.some((r) => r.dir.toLowerCase() === short.toLowerCase())
        ? `${owner}-${short}`
        : short;
      repos.push({ ...repo, dir });
    }
  }
  const description = String(input.description ?? existing?.description ?? "")
    .trim()
    .slice(0, 300);
  return { fields: { name, key, description, repos, githubLogin }, token };
}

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
    removeProject(project.id);
    keepToken(project.id, null);
    return send(res, 200, { ok: true });
  }
  throw new Refusal(405, "Not that way.");
}

// TASKS
const PRIORITIES: Priority[] = ["high", "medium", "low"];

function taskFields(input: Partial<NewTask>, existing?: Task) {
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
