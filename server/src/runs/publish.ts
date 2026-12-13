import { githubToken, openPull } from "../services/github.ts";
import { findMachine, findMember, findProject } from "../store.ts";
import type { Task } from "../types.ts";
import { log } from "./log.ts";
import { inTurn, onMachine } from "./machine.ts";
import { touch } from "./state.ts";

// TO GITHUB
//
// The agent has no way to reach GitHub. The hub pushes for it, from the
// clean copies on the machine, and opens the pull requests itself.

/**
 * Push a task's branch and open its pull requests, in every repository with
 * commits that are not on GitHub yet. What goes wrong is said on the task,
 * and can be tried again.
 */
export async function publish(task: Task) {
  const project = findProject(task.projectId);
  const machine = task.machineId ? findMachine(task.machineId) : undefined;
  const repos =
    project?.repos.filter((r) => task.unpushed.includes(r.dir)) ?? [];
  if (!project || repos.length === 0) return;
  if (!machine)
    return touch(task, { error: "The commits are on a machine that is gone." });
  const token = githubToken(project.id);
  if (!token) {
    return touch(task, {
      error:
        "The commits are not on GitHub: give the project a GitHub token in its settings, then push.",
    });
  }

  touch(task, { note: "Pushing to GitHub", error: null });
  const pushed = await inTurn(machine, () =>
    onMachine(machine, task, "task-push", { repos, token: true }),
  );
  const done = pushed.out.flatMap(
    (line) => /^::pushed (\S+)$/.exec(line)?.[1] ?? [],
  );
  for (const dir of done) {
    if (task.heads[dir]) task.pushed[dir] = task.heads[dir];
  }
  task.unpushed = task.unpushed.filter((dir) => !done.includes(dir));

  const problems: string[] = [];
  if (pushed.code !== 0) problems.push(pushed.error);

  const member = task.assigneeId ? findMember(task.assigneeId) : undefined;
  for (const repo of repos.filter((r) => done.includes(r.dir))) {
    try {
      const pull = await openPull(repo.repo, {
        branch: task.branch!,
        base: repo.base,
        title: task.title,
        body: `${task.summary ?? ""}\n\n---\n${task.id}${member ? ` · ${member.name}` : ""} · opened by xteam`,
      }, token);
      const known = task.pulls.find((p) => p.repo === repo.repo);
      if (known) Object.assign(known, { ...pull, merged: false });
      else task.pulls.push({ repo: repo.repo, ...pull, merged: false });
      log(task, "hub", `Pull request: ${pull.url}`);
    } catch (error) {
      problems.push(
        `${repo.repo} was pushed, but no pull request could be opened: ${(error as Error).message}`,
      );
    }
  }
  touch(task, { note: null, error: problems.join(" ") || null });
}
