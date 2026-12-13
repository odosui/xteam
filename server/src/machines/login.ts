import type { ChildProcess } from "node:child_process";
import { AGENTS } from "../agents/catalog.ts";
import { redact, runInteractive, runScript } from "../ssh/client.ts";
import { signedInNow, storeToken } from "./setup.ts";
import { findMachine, touch } from "../store.ts";
import type { AgentKind, Machine } from "../types.ts";

// SIGNING A MACHINE IN, FROM THE UI
//
// Each agent's own sign-in runs on the machine, in a terminal, and the hub
// reads its screen. Claude's (`claude setup-token`) shows a link, takes the
// code that link gives, and prints a token, which the hub stores. Codex's
// (`codex login --device-auth`) shows a link and a code to enter there, and
// waits until that is done; it writes its credentials itself.

const CONTAINER = "xteam-login";

// a wide terminal, so neither the link nor the token is wrapped onto two
// lines; root or sudo, as everywhere else
const command = (...run: string[]) =>
  [
    'if [ "$(id -u)" -eq 0 ]; then S=; else S="sudo -n"; fi',
    `$S docker rm -f ${CONTAINER} >/dev/null 2>&1`,
    "stty cols 400 rows 50 2>/dev/null",
    ...run,
  ].join("; ");

const COMMANDS: Record<AgentKind, string> = {
  claude: command(
    `exec $S docker run --rm -it --name ${CONTAINER} xteam-agent:latest claude setup-token`,
  ),
  // straight into the machine's own Codex folder (see remote/agent-codex.sh)
  codex: command(
    "$S mkdir -p /etc/xteam/codex",
    "$S chmod 700 /etc/xteam /etc/xteam/codex",
    "$S chown 1000:1000 /etc/xteam/codex",
    `exec $S docker run --rm -it --name ${CONTAINER} -v /etc/xteam/codex:/home/agent/.codex-auth -e CODEX_HOME=/home/agent/.codex-auth xteam-agent:latest codex login --device-auth`,
  ),
};

const LINK: Record<AgentKind, RegExp> = {
  claude: /https:\/\/claude\.ai\/oauth\/[^\s\x07\x1b]+/,
  codex: /https:\/\/auth\.openai\.com\/[^\s\x07\x1b]+/,
};
const TOKEN = /sk-ant-oat[A-Za-z0-9_-]{20,}/;
// Codex's one-time code: "ZXEU-ORK9F"
const USER_CODE = /\b[A-Z0-9]{4,6}-[A-Z0-9]{4,6}\b/;

/** What a terminal would show: the control sequences taken out. */
const plain = (raw: string) =>
  raw
    // "move to column n" is how the screen writes its spaces
    .replace(/\x1b\[\d*G/g, " ")
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[()][A-Z0-9]|\x1b[=>78]/g, "");

interface Session {
  agent: AgentKind;
  child: ChildProcess;
  timer: NodeJS.Timeout;
  done: boolean;
  /** Everything the command has written to its terminal so far. */
  screen: string;
  /** How much of that was there when the code was typed in. */
  typedAt: number;
  /** Running once a refusal has started to appear, while it finishes. */
  verdict?: NodeJS.Timeout;
  /** Running while a code is being checked, in case nothing ever comes. */
  patience?: NodeJS.Timeout;
}

// how the command says no: a cross at the start of the line, whatever
// words follow it — and, in case the cross ever goes, the usual words
const REFUSED = /✘|\b(invalid|expired|failed|error|unable|denied)\b/i;

const sessions = new Map<string, Session>();

const GIVE_UP_AFTER = 10 * 60_000;

export function startLogin(id: string, agent: AgentKind) {
  const machine = findMachine(id);
  if (!machine || machine.busy) return false;
  cancelLogin(id);

  machine.login = { agent, state: "starting" };
  touch(machine);

  const child = runInteractive(machine, COMMANDS[agent]);
  const session: Session = {
    agent,
    child,
    done: false,
    screen: "",
    typedAt: 0,
    timer: setTimeout(
      () =>
        fail(
          machine,
          session,
          "Nobody finished signing in, so it was stopped.",
        ),
      GIVE_UP_AFTER,
    ),
  };
  sessions.set(id, session);

  child.stdout!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    if (session.done) return;
    session.screen += chunk;

    if (agent === "codex") {
      // a link and a code, and then nothing until it is over
      if (!machine.login?.url) {
        const screen = plain(session.screen);
        const link = LINK.codex.exec(screen);
        const code = USER_CODE.exec(screen.slice(link?.index ?? 0));
        if (link && code) {
          machine.login = { agent, state: "awaiting-approval", url: link[0], userCode: code[0] };
          touch(machine);
        }
      }
      return;
    }

    const token = TOKEN.exec(plain(session.screen));
    if (token) {
      finish(machine, session, token[0]);
      return;
    }

    if (!machine.login?.url) {
      const link = LINK.claude.exec(session.screen);
      if (link) {
        machine.login = { agent, state: "awaiting-code", url: link[0] };
        touch(machine);
      }
      return;
    }

    // after the code went in, the screen either shows a token (above) or
    // says why not
    if (machine.login.state === "checking" && !session.verdict) {
      if (REFUSED.test(plain(session.screen.slice(session.typedAt)))) {
        // its reason may still be arriving: let it finish the sentence
        session.verdict = setTimeout(
          () => fail(machine, session, reason(session)),
          400,
        );
      }
    }
  });

  let errors = "";
  child.stderr!.setEncoding("utf8");
  child.stderr!.on("data", (chunk: string) => (errors += chunk));
  child.stdin!.on("error", () => {});

  child.on("close", (code) => {
    if (session.done) return;
    if (agent === "codex" && code === 0 && machine.login?.state === "awaiting-approval") {
      // Codex has written its credentials on the machine
      end(machine, session);
      machine.login = null;
      signedInNow(machine, agent);
      return;
    }
    const last =
      tidy(errors.trim().split("\n").at(-1) ?? "") ||
      (agent === "codex" ? lastWords(session) : "");
    fail(machine, session, last || `The sign-in ended before ${agent === "codex" ? "it was approved" : "it gave a token"}.`);
  });
  return true;
}

/** Type the code from the sign-in page into the waiting command. */
export function submitCode(id: string, code: string) {
  const machine = findMachine(id);
  const session = sessions.get(id);
  if (
    !machine ||
    !session ||
    session.done ||
    machine.login?.state !== "awaiting-code"
  ) {
    return false;
  }
  session.typedAt = session.screen.length;
  session.patience = setTimeout(
    () =>
      fail(
        machine,
        session,
        `${AGENTS[session.agent].name} never said whether that code was right. Try again.`,
      ),
    60_000,
  );
  machine.login = { ...machine.login, state: "checking", error: undefined };
  touch(machine);
  // the code first, then Enter a moment later: arriving together they read
  // as one pasted block, and the Enter is not taken as "submit"
  session.child.stdin!.write(code.trim());
  setTimeout(() => session.child.stdin!.write("\r"), 250);
  return true;
}

export function cancelLogin(id: string) {
  const session = sessions.get(id);
  const machine = findMachine(id);
  if (session) end(machine, session);
  if (machine?.login) {
    machine.login = null;
    touch(machine);
  }
}

/** The last thing a sign-in said before it stopped, in a line. */
function lastWords(session: Session) {
  const lines = plain(session.screen)
    .split(/[\r\n]+/)
    .map((line) => tidy(line))
    .filter(Boolean);
  return lines.at(-1) ?? "";
}

/** Why the code was turned down, in the command's own words. */
function reason(session: Session) {
  const lines = plain(session.screen.slice(session.typedAt))
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line, at, all) => line && line !== all[at - 1]);
  const at = lines.findIndex((line) => REFUSED.test(line));
  if (at === -1) return `${AGENTS[session.agent].name} did not accept that code.`;
  // the sentence often runs on to a second line; the prompt coming back
  // is not part of it
  const next = lines[at + 1];
  const more =
    next && !/^(>|\*|Paste|Press|https?:)/i.test(next) ? ` ${next}` : "";
  return tidy(lines[at] + more);
}

function finish(machine: Machine, session: Session, token: string) {
  if (session.done) return;
  end(machine, session);
  machine.login = null;
  touch(machine);
  void storeToken(machine.id, "claude", token);
}

function fail(machine: Machine, session: Session, error: string) {
  if (session.done) return;
  end(machine, session);
  machine.login = { agent: session.agent, state: "failed", error: redact(error) };
  touch(machine);
}

/** Stop the command, here and on the machine, whatever state it is in. */
function end(machine: Machine | undefined, session: Session) {
  session.done = true;
  clearTimeout(session.timer);
  clearTimeout(session.verdict);
  clearTimeout(session.patience);
  session.child.kill();
  if (!machine) return;
  sessions.delete(machine.id);
  // the container outlives the SSH connection that started it
  void runScript(
    machine,
    `if [ "$(id -u)" -eq 0 ]; then S=; else S="sudo -n"; fi; $S docker rm -f ${CONTAINER} >/dev/null 2>&1 || true`,
    () => {},
    { timeoutMs: 20_000 },
  );
}

/** One line of plain words: no runs of space, no leading tick or cross. */
const tidy = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/^[^A-Za-z0-9]+/, "")
    .trim();
