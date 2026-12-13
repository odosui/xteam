import type { AgentKind, ModelChoice } from "../types.ts";

// THE KINDS OF AGENT, AS BOTH SIDES SEE THEM
//
// What the hub and the UI both need to know about each agent: what it is
// called and which models it takes. Imported by both, so, like types.ts, it
// may not reach for Node or the browser. How the hub runs each one is in
// the driver beside this file (claude.ts, codex.ts) and in
// remote/agent-<kind>.sh.

export interface AgentInfo {
  kind: AgentKind;
  /** What it is called in a sentence: "Claude", "Codex". */
  name: string;
  /** The program the machine runs: "Claude Code". */
  program: string;
  /** The models to choose from. */
  models: ModelChoice[];
  defaultModel: string;
  /**
   * Whether a model not in the list may be named. Codex's models come and
   * go faster than this list could follow; the machine says which it knows
   * (the \`codex_models\` fact), and a teammate's check proves the choice.
   */
  anyModel: boolean;
}

export const AGENTS: Record<AgentKind, AgentInfo> = {
  claude: {
    kind: "claude",
    name: "Claude",
    program: "Claude Code",
    models: [
      { value: "fable", label: "Fable" },
      { value: "opus", label: "Opus" },
      { value: "sonnet", label: "Sonnet" },
      { value: "haiku", label: "Haiku" },
    ],
    defaultModel: "fable",
    anyModel: false,
  },
  codex: {
    kind: "codex",
    name: "Codex",
    program: "Codex",
    models: [{ value: "default", label: "Default" }],
    defaultModel: "default",
    anyModel: true,
  },
};

export const AGENT_KINDS = Object.keys(AGENTS) as AgentKind[];

export const isAgentKind = (value: unknown): value is AgentKind =>
  typeof value === "string" && value in AGENTS;

/** Teammates and tasks from before there was more than one kind were Claude's. */
export const agentOf = (thing: { agent?: AgentKind | null } | undefined): AgentKind =>
  thing?.agent ?? "claude";

/** Whether an agent takes a model of this name. */
export function modelFits(kind: AgentKind, model: string) {
  const info = AGENTS[kind];
  if (info.models.some((m) => m.value === model)) return true;
  // the name goes on a command line, quoted, but is kept plain all the same
  return info.anyModel && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(model);
}

/** A model as people read it: "Opus", "gpt-5.5", "Codex's default". */
export function modelLabel(kind: AgentKind, model: string) {
  if (kind === "codex" && model === "default") return "Codex default";
  return AGENTS[kind].models.find((m) => m.value === model)?.label ?? model;
}
