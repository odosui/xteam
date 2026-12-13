import { githubToken } from "../services/github.ts";
import { redact, runScript } from "../ssh/client.ts";
import { PRELUDE, remote } from "../ssh/scripts.ts";
import { findProject } from "../store.ts";
import type { Machine, ProjectRepo, Task } from "../types.ts";

// A TASK'S BUSINESS ON ITS MACHINE
//
// Each thing done there is one of the scripts in remote/task-*.sh, sent
// with what it needs to know about the task in front of it.

const quote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

/** The name of a repository's clean copy on a machine. */
const mirror = (repo: string) => repo.toLowerCase().replace("/", "__");

type Result = {
  code: number;
  out: string[];
  facts: Record<string, string>;
  error: string;
  /** The machine itself did not answer. */
  unreachable: boolean;
};

export async function onMachine(
  machine: Machine,
  task: Task,
  script: string,
  options: {
    vars?: Record<string, string>;
    repos?: ProjectRepo[];
    token?: boolean;
    timeoutMs?: number;
    /** More script, run after the script itself. */
    tail?: string;
  } = {},
): Promise<Result> {
  const repos = options.repos ?? findProject(task.projectId)?.repos ?? [];
  const vars: Record<string, string> = {
    XTEAM_TASK: task.uid,
    XTEAM_BRANCH: task.branch ?? "",
    XTEAM_REPOS: repos
      .map((r) => `${r.dir}|${r.repo}|${r.base}|${mirror(r.repo)}`)
      .join("\n"),
    ...options.vars,
  };
  const token = options.token ? githubToken(task.projectId) : null;
  if (token) vars.XTEAM_GH_TOKEN = token;
  const head = Object.entries(vars)
    .map(([key, value]) => `export ${key}=${quote(value)}`)
    .join("\n");

  const out: string[] = [];
  const errors: string[] = [];
  const facts: Record<string, string> = {};
  const { code, timedOut } = await runScript(
    machine,
    `${head}\n${PRELUDE}${remote("_task")}\n${remote(script)}\n${options.tail ?? ""}\n`,
    (line) => {
      const fact = /^::fact ([a-z_]+)=(.*)$/.exec(line.text);
      if (fact) facts[fact[1]!] = fact[2]!;
      else if (line.stream === "err") errors.push(redact(line.text));
      else out.push(line.text);
    },
    { timeoutMs: options.timeoutMs ?? 10 * 60_000 },
  );
  return {
    code,
    out,
    facts,
    error: timedOut
      ? "The machine took too long."
      : (errors.at(-1) ?? `Exited with ${code}.`),
    unreachable: code === 255,
  };
}

// work on a machine's clean copies is done one piece at a time: two fetches
// into the same repository would trip over each other
const queues = new Map<string, Promise<unknown>>();

export function inTurn<T>(
  machine: Machine,
  work: () => Promise<T>,
): Promise<T> {
  const turn = (queues.get(machine.id) ?? Promise.resolve()).then(work, work);
  queues.set(
    machine.id,
    turn.catch(() => {}),
  );
  return turn;
}
