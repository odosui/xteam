import type { AgentDriver, Reading } from "./driver.ts";
import { oneLine as text } from "./driver.ts";

// CLAUDE CODE
//
// Run with `--output-format stream-json --verbose` (remote/agent-claude.sh):
// a line per message, tool calls inside the assistant's messages, a
// `rate_limit_event` now and then, and a `result` at the end.

/** A thing the agent did, in a line. */
function describe(tool: string, input: Record<string, unknown>) {
  switch (tool) {
    case "Bash":
      return `$ ${text(input.command)}`;
    case "Read":
      return `Read ${text(input.file_path)}`;
    case "Edit":
    case "Write":
    case "NotebookEdit":
      return `${tool === "Write" ? "Wrote" : "Edited"} ${text(input.file_path ?? input.notebook_path)}`;
    case "Grep":
    case "Glob":
      return `Searched for ${text(input.pattern)}`;
    case "WebFetch":
      return `Fetched ${text(input.url)}`;
    case "WebSearch":
      return `Searched the web for ${text(input.query)}`;
    case "Task":
    case "Agent":
      return `Handed off: ${text(input.description)}`;
    default:
      return tool;
  }
}

export const claude: AgentDriver = {
  kind: "claude",
  lookAtPictures: "with your Read tool",
  reader: () => ({
    read(event) {
      const out: Reading[] = [];
      if (typeof event.session_id === "string") out.push({ sessionId: event.session_id });
      if (event.type === "assistant") {
        for (const part of event.message?.content ?? []) {
          if (part.type === "text" && part.text?.trim()) {
            out.push({ say: part.text.trim() });
          } else if (part.type === "tool_use") {
            out.push({ did: describe(part.name, part.input ?? {}) });
          }
        }
      } else if (event.type === "rate_limit_event") {
        out.push({ usage: event.rate_limit_info });
      } else if (event.type === "result") {
        out.push({
          ending: {
            error: !!event.is_error,
            result: typeof event.result === "string" ? event.result : "",
            turns: typeof event.num_turns === "number" ? event.num_turns : undefined,
          },
        });
      }
      return out;
    },
  }),
};
