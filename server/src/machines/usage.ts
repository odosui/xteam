import { findMachine, touch } from "../store.ts";
import type { Machine, Usage, UsageWindow } from "../types.ts";
import { redact, runScript } from "../ssh/client.ts";
import { PRELUDE, remote } from "../ssh/scripts.ts";

// HOW MUCH OF CLAUDE IS LEFT
//
// The token on a machine comes from `claude setup-token`, which may run
// models but not read the account's usage page. Claude Code itself reports
// the limits, though: every run's stream carries a `rate_limit_event` with
// the five-hour and weekly windows, how full each is and when it resets.
// The hub keeps the latest one it sees, from task runs as they go, and asks
// for a fresh one when you want it.

const when = (seconds: unknown) =>
  typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;

/** The `rate_limit_info` of a `rate_limit_event`, kept on its machine. */
export function noteUsage(machine: Machine, info: unknown) {
  if (!info || typeof info !== "object") return;
  const { status, unifiedWindows } = info as Record<string, any>;
  const windows: Record<string, UsageWindow> = {};
  for (const [name, window] of Object.entries(unifiedWindows ?? {})) {
    const w = window as Record<string, unknown>;
    if (typeof w?.utilization !== "number") continue;
    windows[name] = {
      utilization: w.utilization,
      resetsAt: when(w.resetsAt),
      status: typeof w.status === "string" ? w.status : null,
    };
  }
  if (Object.keys(windows).length === 0) return;
  machine.usage = {
    status: typeof status === "string" ? status : null,
    windows,
    seenAt: new Date().toISOString(),
  } satisfies Usage;
  touch(machine);
}

/** Ask Claude on a machine one short question, for the usage it reports. */
export async function checkUsage(id: string) {
  const machine = findMachine(id);
  if (!machine || machine.checkingUsage) return;
  machine.checkingUsage = true;
  machine.usageError = null;
  touch(machine);
  const errors: string[] = [];
  let heard = false;
  const { timedOut } = await runScript(
    machine,
    PRELUDE + remote("usage"),
    (line) => {
      const report = /^::usage (.*)$/.exec(line.text);
      if (report) {
        try {
          noteUsage(machine, JSON.parse(report[1]!).rate_limit_info);
          heard = true;
        } catch {}
      } else if (line.stream === "err") errors.push(redact(line.text));
    },
    { timeoutMs: 2 * 60_000 },
  );
  if (!heard)
    machine.usageError = timedOut
      ? "Claude took too long to answer."
      : errors.filter((e) => e.trim()).at(-1) ?? "Claude did not report the usage.";
  machine.checkingUsage = false;
  touch(machine);
  return heard;
}
