import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "../utils/http.ts";
import { HOME, broadcast } from "../store.ts";
import type { GitHubStatus } from "../types.ts";

// GITHUB
//
// The hub holds one personal token, and is the only thing that does: it
// asks GitHub about repositories, pushes branches (from the clean copies on
// a machine — see remote/task-push.sh) and opens and merges pull requests.
// No agent is ever given it.
//
// It is kept in a file only this user can read. It is never sent to a UI.

const FILE = join(HOME, "github.json");

let saved: { token: string; login: string } | null = (() => {
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch {
    return null;
  }
})();

export const githubToken = () => saved?.token ?? null;

export const githubStatus = (): GitHubStatus => ({
  connected: saved !== null,
  login: saved?.login ?? null,
});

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
  data?: unknown,
  token: string | null = githubToken(),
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

/** Take a token: it is kept only if GitHub knows whose it is. */
export async function connectGitHub(token: string) {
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
  saved = { token, login: user.login };
  writeFileSync(FILE, JSON.stringify(saved), { mode: 0o600 });
  broadcast({ type: "github", github: githubStatus() });
}

export function disconnectGitHub() {
  saved = null;
  rmSync(FILE, { force: true });
  broadcast({ type: "github", github: githubStatus() });
}

const repoPath = (repo: string) => `/repos/${repo}`;

/** What a project needs to know about a repository before taking it on. */
export async function lookUpRepo(repo: string) {
  try {
    const found = await api<{ full_name: string; default_branch: string }>(
      "GET",
      repoPath(repo),
    );
    return { repo: found.full_name, defaultBranch: found.default_branch };
  } catch (error) {
    const failure = error as GitHubError;
    if (failure.status === 404) {
      throw new Refusal(
        400,
        githubToken()
          ? `GitHub has no ${repo} that the token can see.`
          : `GitHub has no public ${repo}. If it is private, connect GitHub first.`,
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
) {
  type Pull = { number: number; html_url: string; state: string };
  const owner = repo.split("/")[0];
  const open = await api<Pull[]>(
    "GET",
    `${repoPath(repo)}/pulls?state=open&head=${encodeURIComponent(`${owner}:${pull.branch}`)}`,
  );
  if (open[0]) {
    await api("PATCH", `${repoPath(repo)}/pulls/${open[0].number}`, {
      body: pull.body,
    });
    return { number: open[0].number, url: open[0].html_url };
  }
  const made = await api<Pull>("POST", `${repoPath(repo)}/pulls`, {
    title: pull.title,
    head: pull.branch,
    base: pull.base,
    body: pull.body,
  });
  return { number: made.number, url: made.html_url };
}

/** Merge a pull request, the way its repository likes them merged. */
export async function mergePull(repo: string, number: number) {
  const pull = await api<{ merged: boolean; state: string }>(
    "GET",
    `${repoPath(repo)}/pulls/${number}`,
  );
  if (pull.merged) return;
  if (pull.state !== "open")
    throw new Error(`#${number} in ${repo} was closed without merging.`);

  const settings = await api<{
    allow_squash_merge?: boolean;
    allow_merge_commit?: boolean;
    allow_rebase_merge?: boolean;
  }>("GET", repoPath(repo));
  const method =
    settings.allow_squash_merge !== false
      ? "squash"
      : settings.allow_merge_commit !== false
        ? "merge"
        : "rebase";
  try {
    await api("PUT", `${repoPath(repo)}/pulls/${number}/merge`, {
      merge_method: method,
    });
  } catch (error) {
    throw new Error(
      `GitHub would not merge #${number} in ${repo}: ${(error as Error).message}`,
    );
  }
}
