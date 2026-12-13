import type { AgentDriver, Reading } from "./driver.ts";
import { oneLine as text } from "./driver.ts";

// CODEX
//
// Run as `codex exec --json` (remote/agent-codex.sh), which writes a line
// per event:
//   {"type":"thread.started","thread_id":"…"}       the session, to resume
//   {"type":"item.started"|"item.completed","item":{"type":…}}
//       agent_message (text), command_execution (command), file_change
//       (changes: path, kind), web_search (query), mcp_tool_call (server,
//       tool), reasoning, todo_list, error (a warning: the run goes on)
//   {"type":"turn.completed","usage":{…}}           the run is done
//   {"type":"turn.failed","error":{"message":"…"}}  the run failed
//   {"type":"error","message":"…"}                  trouble, maybe passing
// The final answer is the last agent_message before turn.completed.

/** `bash -lc 'npm test'` as `npm test`: the shell Codex wraps it in says nothing. */
function command(value: unknown) {
  const line = Array.isArray(value) ? value.join(" ") : String(value ?? "");
  const wrapped = /^(?:\/(?:usr\/)?bin\/)?(?:ba|z)?sh -l?c (['"])([\s\S]*)\1$/.exec(line.trim());
  return text(wrapped ? wrapped[2] : line);
}

function did(item: Record<string, any>): string | null {
  switch (item.type) {
    case "command_execution":
      return `$ ${command(item.command)}`;
    case "file_change": {
      const changes: { path?: string; kind?: string }[] = Array.isArray(item.changes) ? item.changes : [];
      if (changes.length === 0) return "Edited files";
      const verb = (kind?: string) => (kind === "add" ? "Wrote" : kind === "delete" ? "Deleted" : "Edited");
      return changes.length === 1
        ? `${verb(changes[0]!.kind)} ${text(changes[0]!.path)}`
        : `Edited ${changes.length} files: ${text(changes.map((c) => c.path).join(", "))}`;
    }
    case "web_search":
      return `Searched the web for ${text(item.query)}`;
    case "mcp_tool_call":
      return `Used ${text([item.server, item.tool].filter(Boolean).join(" "))}`;
    default:
      return null;
  }
}

export const codex: AgentDriver = {
  kind: "codex",
  lookAtPictures: "with your view_image tool",
  reader: () => {
    // what it last said, which is its answer if the turn ends now; and the
    // last trouble it reported, in case the run ends without saying more
    let last = "";
    let trouble = "";
    let turns = 0;
    return {
      read(event) {
        const out: Reading[] = [];
        const item: Record<string, any> = event.item ?? {};
        switch (event.type) {
          case "thread.started":
            if (typeof event.thread_id === "string") out.push({ sessionId: event.thread_id });
            break;
          case "turn.started":
            turns++;
            break;
          case "item.started":
            // commands are shown as they start, since they can take long
            if (item.type === "command_execution") out.push({ did: did(item)! });
            break;
          case "item.completed":
            if (item.type === "agent_message" && typeof item.text === "string" && item.text.trim()) {
              last = item.text.trim();
              out.push({ say: last });
            } else if (item.type !== "command_execution") {
              const line = did(item);
              if (line) out.push({ did: line });
            }
            break;
          case "error":
            if (typeof event.message === "string") trouble = event.message;
            break;
          case "turn.completed":
            out.push({ ending: { error: false, result: last, turns } });
            break;
          case "turn.failed":
            out.push({
              ending: {
                error: true,
                result: String(event.error?.message ?? trouble ?? "") || "Codex ended the run with an error.",
                turns,
              },
            });
            break;
        }
        return out;
      },
    };
  },
};
