import { Refusal } from "../http/core.ts";
import { checkToken, githubToken, lookUpRepo } from "../services/github.ts";
import { allProjects } from "../store.ts";
import type { NewProject, Project, ProjectRepo } from "../types.ts";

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

/**
 * What the project form sent, checked — its repositories against GitHub.
 * Given the project being changed, anything left out keeps its value.
 */
export async function projectFields(input: NewProject, existing?: Project) {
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
