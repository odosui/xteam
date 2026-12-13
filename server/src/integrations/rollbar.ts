import type { Priority } from "../types.ts";
import {
  type Config,
  type Driver,
  type Found,
  IntegrationError,
} from "./driver.ts";

// ROLLBAR
//
// Every new item in a Rollbar project — an error it has not seen before —
// becomes a task, with what Rollbar knows of its latest occurrence (the
// exception and its stack trace) as the description, since an agent cannot
// ask Rollbar itself. Only a project access token with the read scope is
// needed; Rollbar is asked, rather than told, so nothing has to reach the
// hub from outside.

const API = "https://api.rollbar.com/api/1";

/** Rollbar's levels, least to most serious, and the numbers it also uses for them. */
const LEVELS = ["debug", "info", "warning", "error", "critical"] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_NUMBERS: Record<number, Level> = {
  10: "debug",
  20: "info",
  30: "warning",
  40: "error",
  50: "critical",
};

const PRIORITY: Record<Level, Priority> = {
  critical: "high",
  error: "medium",
  warning: "low",
  info: "low",
  debug: "low",
};

/** How many pages of open items to read at most each time: a hundred to a page. */
const MAX_PAGES = 10;

interface Item {
  id: number;
  counter: number;
  title?: string;
  level?: string | number;
  environment?: string;
  status?: string;
  framework?: string | number;
  total_occurrences?: number;
  first_occurrence_timestamp?: number;
  last_occurrence_timestamp?: number;
}

interface Frame {
  filename?: string;
  lineno?: number;
  colno?: number;
  method?: string;
  code?: string;
}

interface Trace {
  exception?: { class?: string; message?: string; description?: string };
  frames?: Frame[];
}

interface Instance {
  data?: {
    body?: {
      trace?: Trace;
      trace_chain?: Trace[];
      message?: { body?: string };
      crash_report?: { raw?: string };
    };
    request?: { url?: string; method?: string };
    code_version?: string;
  };
}

async function ask<T>(path: string, token: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: {
        accept: "application/json",
        "user-agent": "xteam-hub",
        "x-rollbar-access-token": token,
      },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new IntegrationError("Rollbar could not be reached.");
  }
  const answer = (await response.json().catch(() => ({}))) as {
    err?: number;
    message?: string;
    result?: T;
  };
  if (response.status === 401)
    throw new IntegrationError("Rollbar does not accept that token.");
  if (response.status === 403) {
    throw new IntegrationError(
      "That token cannot read from Rollbar: give it the read scope.",
    );
  }
  if (!response.ok || answer.err || answer.result === undefined) {
    throw new IntegrationError(
      `Rollbar said: ${answer.message || `${response.status}`}`,
    );
  }
  return answer.result;
}

const levelOf = (item: Item): Level => {
  const raw = item.level;
  if (typeof raw === "number") return LEVEL_NUMBERS[raw] ?? "error";
  return (LEVELS as readonly string[]).includes(String(raw))
    ? (raw as Level)
    : "error";
};

const when = (seconds?: number) =>
  seconds ? new Date(seconds * 1000).toISOString().replace(/\.\d+Z$/, "Z") : "?";

/** An item's page on Rollbar, if we were told where its items are. */
function itemUrl(config: Config, counter: number) {
  const base = config.itemsUrl?.replace(/\/+$/, "");
  return base ? `${base}/${counter}` : null;
}

/** A stack trace as a person would read it, innermost call last. */
function traceText(trace: Trace) {
  const lines: string[] = [];
  const error = trace.exception;
  if (error) {
    lines.push(
      [error.class, error.message].filter(Boolean).join(": ") || "Exception",
    );
    if (error.description && error.description !== error.message)
      lines.push(error.description);
  }
  for (const frame of trace.frames ?? []) {
    const where = [frame.filename ?? "?", frame.lineno, frame.colno]
      .filter((part) => part !== undefined)
      .join(":");
    lines.push(`  at ${where}${frame.method ? ` in ${frame.method}` : ""}`);
    if (frame.code?.trim()) lines.push(`      ${frame.code.trim()}`);
  }
  return lines.join("\n");
}

/** What the latest occurrence of an item says about it, as plain text. */
async function latest(item: Item, token: string) {
  const result = await ask<{ instances?: Instance[] } | Instance[]>(
    `/item/${item.id}/instances/?page=1`,
    token,
  );
  const instances = Array.isArray(result) ? result : (result.instances ?? []);
  const data = instances[0]?.data;
  const body = data?.body;
  if (!body) return null;
  const text = body.trace_chain?.length
    ? body.trace_chain.map(traceText).join("\n\nCaused by:\n")
    : body.trace
      ? traceText(body.trace)
      : (body.message?.body ?? body.crash_report?.raw ?? null);
  if (!text) return null;
  const extra = [
    data.request?.url &&
      `Request: ${data.request.method ?? ""} ${data.request.url}`.trim(),
    data.code_version && `Code version: ${data.code_version}`,
  ].filter(Boolean);
  return { text: text.slice(0, 12_000), extra: extra as string[] };
}

/** Text as a block of code, which nothing in it can end early. */
const fence = (text: string) =>
  "```\n" + text.replace(/```/g, "'''") + "\n```";

function describe(item: Item, config: Config, token: string) {
  return async () => {
    const url = itemUrl(config, item.counter);
    const named = url ? `[#${item.counter}](${url})` : `#${item.counter}`;
    const facts = [
      `- Level: ${levelOf(item)}`,
      item.environment && `- Environment: ${item.environment}`,
      `- Occurrences: ${item.total_occurrences ?? "?"}, first at ${when(item.first_occurrence_timestamp)}, last at ${when(item.last_occurrence_timestamp)}`,
    ].filter(Boolean);
    const parts = [
      `Rollbar reported a new error, item ${named}:`,
      fence(item.title ?? ""),
      facts.join("\n"),
    ];
    let occurrence: Awaited<ReturnType<typeof latest>> = null;
    try {
      occurrence = await latest(item, token);
    } catch {
      // the item is worth a task even without its trace
    }
    if (occurrence) {
      parts.push(
        "Its latest occurrence:",
        fence(occurrence.text),
      );
      if (occurrence.extra.length)
        parts.push(occurrence.extra.map((line) => `- ${line}`).join("\n"));
    }
    parts.push(
      "Find out why it happens and fix it. If it is not something the code " +
        "should change, say why instead.",
    );
    return parts.join("\n\n");
  };
}

export const rollbar: Driver = {
  kind: "rollbar",
  name: "Rollbar",
  description: "Each new error Rollbar sees becomes a task, with its stack trace.",
  fields: [
    {
      key: "token",
      label: "Project access token",
      type: "secret",
      required: true,
      placeholder: "A token with the read scope",
      hint: "In Rollbar: the project's Settings, then Project Access Tokens. Read scope is all it needs.",
    },
    {
      key: "level",
      label: "Lowest level",
      type: "select",
      default: "error",
      options: [
        { value: "critical", label: "Critical" },
        { value: "error", label: "Error and critical" },
        { value: "warning", label: "Warning and above" },
        { value: "info", label: "Info and above" },
        { value: "debug", label: "Everything" },
      ],
    },
    {
      key: "environment",
      label: "Environment",
      type: "text",
      placeholder: "production",
      hint: "Only errors from this environment. Every environment, when empty.",
    },
    {
      key: "itemsUrl",
      label: "Link to items",
      type: "text",
      placeholder: "https://app.rollbar.com/a/ACCOUNT/fix/item/PROJECT",
      hint: "The address of any of its items, without the number at the end, so that tasks can link to Rollbar.",
    },
  ],

  async check(config) {
    if (config.itemsUrl && !/^https:\/\/[^\s]+$/.test(config.itemsUrl))
      throw new IntegrationError("The link to items is not an https address.");
    if (
      config.environment &&
      !/^[A-Za-z0-9_.:\/-]{1,100}$/.test(config.environment)
    ) {
      throw new IntegrationError("That is not the name of an environment.");
    }
    await ask(`/items/?status=active&page=1`, config.token ?? "");
  },

  async find(config, since) {
    const token = config.token ?? "";
    const after = Date.parse(since) / 1000;
    const lowest = LEVELS.indexOf((config.level || "error") as Level);
    const query = new URLSearchParams({ status: "active" });
    if (config.environment) query.set("environment", config.environment);

    const items: Item[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      query.set("page", String(page));
      const result = await ask<{ items?: Item[] }>(`/items/?${query}`, token);
      const batch = result.items ?? [];
      items.push(...batch);
      if (batch.length === 0) break;
    }

    const found: Found[] = [];
    const seen = new Set<number>();
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      if (item.status && item.status !== "active") continue;
      if ((item.first_occurrence_timestamp ?? 0) <= after) continue;
      if (config.environment && item.environment !== config.environment)
        continue;
      const level = levelOf(item);
      if (LEVELS.indexOf(level) < lowest) continue;
      found.push({
        ref: String(item.id),
        label: `Rollbar #${item.counter}`,
        url: itemUrl(config, item.counter),
        title: item.title?.trim() || `Rollbar item #${item.counter}`,
        priority: PRIORITY[level],
        describe: describe(item, config, token),
      });
    }
    // oldest first, so that task numbers follow the order they appeared in
    const firstSeen = new Map(
      items.map((i) => [String(i.id), i.first_occurrence_timestamp ?? 0]),
    );
    return found.sort(
      (a, b) => firstSeen.get(a.ref)! - firstSeen.get(b.ref)!,
    );
  },
};
