import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "../http/core.ts";
import { HOME } from "../config.ts";

// GITHUB
//
// Each project has its own personal token, made for only its repositories,
// and the hub is the only thing that holds them: it asks GitHub about
// repositories, pushes branches (from the clean copies on a machine — see
// remote/task-push.sh) and opens and merges pull requests. No agent is ever
// given one.
//
// They are kept in a file only this user can read, by project. A project
// itself knows only whose token it has; no token is ever sent to a UI.

const FILE = join(HOME, "github.json");

type Saved = { token: string; login: string };

/** Each project's token, by the project's id. */
let saved: Record<string, Saved> = (() => {
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
})();

const save = () =>
  writeFileSync(FILE, JSON.stringify(saved), { mode: 0o600 });

/**
 * Make each project say whose token it has, from the tokens themselves.
 * Tokens from when one served every project go to each project there is,
 * until it is given one of its own. Says whether any project changed.
 */
export function syncTokens(
  projects: { id: string; githubLogin?: string | null }[],
) {
  const old = saved as unknown as Partial<Saved>;
  if (typeof old.token === "string") {
    const shared = { token: old.token, login: old.login ?? "" };
    saved = Object.fromEntries(projects.map((p) => [p.id, shared]));
    save();
  }
  let changed = false;
  for (const project of projects) {
    const login = saved[project.id]?.login ?? null;
    if ((project.githubLogin ?? null) !== login) {
      project.githubLogin = login;
      changed = true;
    }
  }
  return changed;
}

export const githubToken = (projectId: string) =>
  saved[projectId]?.token ?? null;

class GitHubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function api<T>(
  method: string,
  path: string,
  data: unknown,
  token: string | null,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "xteam-hub",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(data ? { "content-type": "application/json" } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new GitHubError(0, "GitHub could not be reached.");
  }
  const answer = (await response.json().catch(() => ({}))) as {
    message?: string;
    errors?: { message?: string }[];
  };
  if (!response.ok) {
    const detail = answer.errors
      ?.map((e) => e.message)
      .filter(Boolean)
      .join(" ");
    throw new GitHubError(
      response.status,
      [answer.message, detail].filter(Boolean).join(" — ") ||
        `GitHub said ${response.status}.`,
    );
  }
  return answer as T;
}

/** Whose a token is, if GitHub accepts it at all. */
export async function checkToken(token: string) {
  if (
    !/^(github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})$/.test(token)
  ) {
    throw new Refusal(400, "That does not look like a GitHub token.");
  }
  let user: { login: string };
  try {
    user = await api<{ login: string }>("GET", "/user", undefined, token);
  } catch (error) {
    const failure = error as GitHubError;
    throw new Refusal(
      400,
      failure.status === 401
        ? "GitHub does not accept that token."
        : failure.message,
    );
  }
  return user.login;
}

/** A project's token, checked before; or none for it, with null. */
export function keepToken(projectId: string, token: string | null, login = "") {
  if (token) saved[projectId] = { token, login };
  else delete saved[projectId];
  save();
}

const repoPath = (repo: string) => `/repos/${repo}`;

/** What a project needs to know about a repository before taking it on. */
export async function lookUpRepo(repo: string, token: string | null) {
  try {
    const found = await api<{ full_name: string; default_branch: string }>(
      "GET",
      repoPath(repo),
      undefined,
      token,
    );
    return { repo: found.full_name, defaultBranch: found.default_branch };
  } catch (error) {
    const failure = error as GitHubError;
    if (failure.status === 404) {
      throw new Refusal(
        400,
        token
          ? `GitHub has no ${repo} that the project's token can see.`
          : `GitHub has no public ${repo}. If it is private, give the project a GitHub token.`,
      );
    }
    throw new Refusal(502, failure.message);
  }
}

/**
 * The pull request from a branch: opened if there is none, and either way
 * carrying the text given. Returns where it is.
 */
export async function openPull(
  repo: string,
  pull: { branch: string; base: string; title: string; body: string },
  token: string | null,
) {
  type Pull = { number: number; html_url: string; state: string };
  const owner = repo.split("/")[0];
  const open = await api<Pull[]>(
    "GET",
    `${repoPath(repo)}/pulls?state=open&head=${encodeURIComponent(`${owner}:${pull.branch}`)}`,
    undefined,
    token,
  );
  if (open[0]) {
    await api(
      "PATCH",
      `${repoPath(repo)}/pulls/${open[0].number}`,
      { body: pull.body },
      token,
    );
    return { number: open[0].number, url: open[0].html_url };
  }
  const made = await api<Pull>("POST", `${repoPath(repo)}/pulls`, {
    title: pull.title,
    head: pull.branch,
    base: pull.base,
    body: pull.body,
  }, token);
  return { number: made.number, url: made.html_url };
}

/**
 * Put pictures where a pull request can show them: a commit of nothing but
 * those files, on a branch of their own beside the task's, which it
 * replaces. Never part of the work, so never merged; and left there after,
 * or the pull request would lose them. Returns the commit, by which each
 * file can be found: see `pictureUrl`.
 */
export async function keepPictures(
  repo: string,
  branch: string,
  files: { name: string; data: Buffer }[],
  message: string,
  token: string | null,
) {
  const tree = [];
  for (const file of files) {
    const blob = await api<{ sha: string }>("POST", `${repoPath(repo)}/git/blobs`, {
      content: file.data.toString("base64"),
      encoding: "base64",
    }, token);
    tree.push({ path: file.name, mode: "100644", type: "blob", sha: blob.sha });
  }
  const made = await api<{ sha: string }>("POST", `${repoPath(repo)}/git/trees`, { tree }, token);
  const commit = await api<{ sha: string }>("POST", `${repoPath(repo)}/git/commits`, {
    message,
    tree: made.sha,
    parents: [],
  }, token);
  const ref = `heads/${branch}`;
  try {
    await api("PATCH", `${repoPath(repo)}/git/refs/${ref}`, { sha: commit.sha, force: true }, token);
  } catch (error) {
    // GitHub says 422 for a branch that is not there yet
    if (![404, 422].includes((error as GitHubError).status)) throw error;
    await api("POST", `${repoPath(repo)}/git/refs`, { ref: `refs/${ref}`, sha: commit.sha }, token);
  }
  return commit.sha;
}

/** Where a picture kept by `keepPictures` is shown from, to whoever may see the repository. */
export const pictureUrl = (repo: string, commit: string, name: string) =>
  `https://github.com/${repo}/blob/${commit}/${encodeURIComponent(name)}?raw=true`;

/** Merge a pull request, the way its repository likes them merged. */
export async function mergePull(
  repo: string,
  number: number,
  token: string | null,
) {
  const pull = await api<{ merged: boolean; state: string }>(
    "GET",
    `${repoPath(repo)}/pulls/${number}`,
    undefined,
    token,
  );
  if (pull.merged) return;
  if (pull.state !== "open")
    throw new Error(`#${number} in ${repo} was closed without merging.`);

  const settings = await api<{
    allow_squash_merge?: boolean;
    allow_merge_commit?: boolean;
    allow_rebase_merge?: boolean;
  }>("GET", repoPath(repo), undefined, token);
  const method =
    settings.allow_squash_merge !== false
      ? "squash"
      : settings.allow_merge_commit !== false
        ? "merge"
        : "rebase";
  try {
    await api(
      "PUT",
      `${repoPath(repo)}/pulls/${number}/merge`,
      { merge_method: method },
      token,
    );
  } catch (error) {
    throw new Error(
      `GitHub would not merge #${number} in ${repo}: ${(error as Error).message}`,
    );
  }
}
