import { githubToken, keepPictures, openPull, pictureUrl } from "../services/github.ts";
import { findMachine, findMember, findProject } from "../store.ts";
import { readShot, shotPath } from "../tasks/images.ts";
import type { Task, TaskShot } from "../types.ts";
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
    let summary = task.summary ?? "";
    if (task.shots.length > 0) {
      try {
        const commit = await keepPictures(
          repo.repo,
          `${task.branch!}-pictures`,
          task.shots.map((shot) => ({ name: shot.name, data: readShot(task, shot) })),
          `Pictures for the pull request of ${task.id}`,
          token,
        );
        summary = withPictures(summary, task.shots, (shot) => pictureUrl(repo.repo, commit, shot.name));
      } catch (error) {
        problems.push(
          `The pictures could not be put on ${repo.repo}, so its pull request goes without them: ${(error as Error).message}`,
        );
        summary = withPictures(summary, task.shots, null);
      }
    }
    try {
      const pull = await openPull(repo.repo, {
        branch: task.branch!,
        base: repo.base,
        title: task.title,
        body: `${summary}\n\n---\n${task.id}${member ? ` · ${member.name}` : ""} · opened by xteam`,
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

/**
 * A summary with its pictures where GitHub can show them: each
 * `![…](/shots/<name>)` pointed at the picture's place, or, with nowhere to
 * point, said in words. Pictures it does not show go at its end.
 */
export function withPictures(
  summary: string,
  shots: TaskShot[],
  url: ((shot: TaskShot) => string) | null,
) {
  const shown = new Set<TaskShot>();
  const show = (alt: string, shot: TaskShot) => {
    shown.add(shot);
    return url ? `![${alt}](${url(shot)})` : `*(picture: ${alt || shot.name})*`;
  };
  const text = summary.replace(
    /!\[([^\]]*)\]\(\s*<?(\/shots\/[^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g,
    (whole, alt: string, path: string) => {
      const shot = shots.find((s) => shotPath(s) === path);
      return shot ? show(alt, shot) : whole;
    },
  );
  const rest = shots.filter((shot) => !shown.has(shot));
  if (rest.length === 0 || !url) return text;
  return `${text}\n\n${rest.map((shot) => show(shot.name, shot)).join("\n\n")}`;
}
