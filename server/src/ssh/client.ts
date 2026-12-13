import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOME } from "../config.ts";
import type { Machine } from "../types.ts";

type Target = Pick<Machine, "host" | "port" | "user" | "identityFile">;

const KNOWN_HOSTS = join(HOME, "known_hosts");

/**
 * Where shared connections keep their sockets. A socket's path may only be
 * about a hundred characters long, which a home directory can use up on its
 * own, so they live under /tmp, in a folder nobody else can enter. If that
 * folder cannot be made ours, connections are simply not shared.
 */
const SOCKETS = (() => {
  const dir = `/tmp/xteam-${process.getuid?.() ?? "hub"}`;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (statSync(dir).uid !== process.getuid?.()) return null;
    chmodSync(dir, 0o700);
    return dir;
  } catch {
    return null;
  }
})();

export const expandHome = (path: string) =>
  path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;

/**
 * The arguments that reach a machine, up to and including its address.
 *
 * It is the system's own `ssh`, so the user's config, agent and keys all
 * apply: an alias from ~/.ssh/config works as a host. Never interactive —
 * a host that wants a password fails at once instead of hanging on a prompt
 * nobody can see. Host keys are trusted on first sight and kept in the hub's
 * own file. Connections are shared and held open briefly, since setup makes
 * many in a row.
 */
export function sshArgs(target: Target, extra: string[] = []): string[] {
  const args = [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    `UserKnownHostsFile=${KNOWN_HOSTS}`,
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=4",
    "-o",
    "LogLevel=ERROR",
  ];
  if (SOCKETS) {
    args.push(
      "-o",
      "ControlMaster=auto",
      "-o",
      `ControlPath=${join(SOCKETS, "%C")}`,
      "-o",
      "ControlPersist=120",
    );
  }
  if (target.port) args.push("-p", String(target.port));
  if (target.identityFile) {
    args.push(
      "-i",
      expandHome(target.identityFile),
      "-o",
      "IdentitiesOnly=yes",
    );
  }
  args.push(...extra);
  args.push(target.user ? `${target.user}@${target.host}` : target.host);
  return args;
}

/** Forget a machine's host key, so adding it again starts from nothing. */
export function forgetHostKey(target: Target) {
  if (!existsSync(KNOWN_HOSTS)) return;
  const name = target.port ? `[${target.host}]:${target.port}` : target.host;
  spawn("ssh-keygen", ["-R", name, "-f", KNOWN_HOSTS], { stdio: "ignore" });
  // a shared connection would outlive the key it was made with
  spawn("ssh", [...sshArgs(target, ["-O", "exit"])], { stdio: "ignore" });
}

/** A token must never reach a log, a screen or a file of the hub's. */
export const redact = (text: string) =>
  text
    .replace(/sk-ant-[A-Za-z0-9_-]{6,}/g, "sk-ant-…")
    // OpenAI's keys, for Codex
    .replace(/\bsk-(?!ant-)[A-Za-z0-9_-]{16,}/g, "sk-…")
    .replace(/\b(github_pat_|gh[pousr]_)[A-Za-z0-9_]{6,}/g, "$1…");

export type Line = { stream: "out" | "err"; text: string };

/**
 * Run a shell script on a machine, handing back each line it prints as it
 * prints it. The script goes over standard input, so nothing in it — a
 * token, say — is ever an argument that a process list could show.
 */
export function runScript(
  target: Target,
  script: string,
  onLine: (line: Line) => void,
  { timeoutMs = 15 * 60_000 }: { timeoutMs?: number } = {},
): Promise<{ code: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("ssh", [...sshArgs(target), "bash -s"], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    lines(child.stdout!, (text) => onLine({ stream: "out", text }));
    lines(child.stderr!, (text) => onLine({ stream: "err", text }));

    child.on("error", (error) => {
      onLine({ stream: "err", text: `Could not start ssh: ${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, timedOut });
    });

    child.stdin!.on("error", () => {});
    child.stdin!.end(script);
  });
}

/** Split a stream into lines; a carriage return ends one too. */
function lines(stream: NodeJS.ReadableStream, onLine: (text: string) => void) {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk: string) => {
    const parts = (rest + chunk).split(/\r\n|\n|\r/);
    rest = parts.pop() ?? "";
    for (const part of parts) if (part.trim()) onLine(part);
  });
  stream.on("end", () => {
    if (rest.trim()) onLine(rest);
  });
}

/**
 * Run something on a machine that expects a terminal and a person at it.
 * The far side gets a real terminal; this side gets pipes to read what it
 * shows and to type into it.
 */
export function runInteractive(target: Target, command: string): ChildProcess {
  return spawn("ssh", [...sshArgs(target, ["-tt"]), command], {
    stdio: ["pipe", "pipe", "pipe"],
  });
}
