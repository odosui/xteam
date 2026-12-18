import type { Priority } from "../types.ts";
import {
  type Config,
  type Driver,
  type Found,
  IntegrationError,
} from "./driver.ts";

// SENTRY
//
// Every new issue in a Sentry project — an error it has not grouped before —
// becomes a task, with what Sentry knows of its latest event (the exception
// and its stack trace) as the description, since an agent cannot ask Sentry
// itself. Only an auth token that can read events is needed; Sentry is
// asked, rather than told, so nothing has to reach the hub from outside.
// sentry.io is asked by default; an EU organisation or a Sentry of one's own
// is reached by giving its address.

const DEFAULT_HOST = "https://sentry.io";

/** Sentry's levels, least to most serious. */
const LEVELS = ["debug", "info", "warning", "error", "fatal"] as const;
type Level = (typeof LEVELS)[number];

const PRIORITY: Record<Level, Priority> = {
  fatal: "high",
  error: "medium",
  warning: "low",
  info: "low",
  debug: "low",
};

/** How many pages of new issues to read at most each time. */
const MAX_PAGES = 10;

interface Issue {
  id: string;
  shortId?: string;
  title?: string;
  culprit?: string;
  permalink?: string;
  level?: string;
  status?: string;
  count?: string | number;
  userCount?: number;
  firstSeen?: string;
  lastSeen?: string;
}

interface Frame {
  filename?: string | null;
  absPath?: string | null;
  module?: string | null;
  lineNo?: number | null;
  colNo?: number | null;
  function?: string | null;
  context?: [number, string][];
}

interface ExceptionValue {
  type?: string | null;
  value?: string | null;
  stacktrace?: { frames?: Frame[] } | null;
}

interface Entry {
  type?: string;
  data?: {
    values?: ExceptionValue[];
    formatted?: string;
    message?: string;
    url?: string;
    method?: string;
  };
}

interface Event {
  entries?: Entry[];
  message?: string;
  release?: { version?: string } | null;
  tags?: { key?: string; value?: string }[];
}

/** Where the hub's requests go: the API of the Sentry given, or sentry.io's. */
const apiOf = (config: Config) =>
  `${(config.host || DEFAULT_HOST).replace(/\/+$/, "")}/api/0`;

/** The next page's address, from the Link header Sentry pages with. */
function nextCursor(link: string | null) {
  for (const part of (link ?? "").split(",")) {
    if (!/rel="next"/.test(part)) continue;
    if (!/results="true"/.test(part)) return null;
    return part.match(/cursor="([^"]+)"/)?.[1] ?? null;
  }
  return null;
}

async function ask<T>(
  config: Config,
  path: string,
): Promise<{ result: T; next: string | null }> {
  let response: Response;
  try {
    response = await fetch(`${apiOf(config)}${path}`, {
      headers: {
        accept: "application/json",
        "user-agent": "xteam-hub",
        authorization: `Bearer ${config.token ?? ""}`,
      },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new IntegrationError("Sentry could not be reached.");
  }
  const answer = (await response.json().catch(() => undefined)) as unknown;
  if (response.status === 401)
    throw new IntegrationError("Sentry does not accept that token.");
  if (response.status === 403) {
    throw new IntegrationError(
      "That token cannot read from Sentry: give it the event:read scope.",
    );
  }
  if (response.status === 404) {
    throw new IntegrationError(
      "Sentry knows no such organization and project, or not at that address.",
    );
  }
  if (!response.ok || answer === undefined) {
    const detail =
      answer && typeof answer === "object" && "detail" in answer
        ? String((answer as { detail: unknown }).detail)
        : "";
    throw new IntegrationError(`Sentry said: ${detail || response.status}`);
  }
  return {
    result: answer as T,
    next: nextCursor(response.headers.get("link")),
  };
}

const levelOf = (issue: Issue): Level =>
  (LEVELS as readonly string[]).includes(String(issue.level))
    ? (issue.level as Level)
    : "error";

const when = (iso?: string) => {
  const time = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(time)
    ? "?"
    : new Date(time).toISOString().replace(/\.\d+Z$/, "Z");
};

const slug = (text: string) => encodeURIComponent(text);

/** The issues of the project, newest first, for a query. */
const issuesPath = (config: Config, query: string, cursor?: string) => {
  const params = new URLSearchParams({ query, sort: "new", statsPeriod: "" });
  if (cursor) params.set("cursor", cursor);
  return `/projects/${slug(config.organization ?? "")}/${slug(config.project ?? "")}/issues/?${params}`;
};

/** A stack trace as a person would read it, innermost call last. */
function exceptionText(exception: ExceptionValue) {
  const lines = [
    [exception.type, exception.value].filter(Boolean).join(": ") ||
      "Exception",
  ];
  for (const frame of exception.stacktrace?.frames ?? []) {
    const file = frame.filename || frame.absPath || frame.module || "?";
    const where = [file, frame.lineNo, frame.colNo]
      .filter((part) => part !== undefined && part !== null)
      .join(":");
    lines.push(`  at ${where}${frame.function ? ` in ${frame.function}` : ""}`);
    const code = frame.context?.find(([line]) => line === frame.lineNo)?.[1];
    if (code?.trim()) lines.push(`      ${code.trim()}`);
  }
  return lines.join("\n");
}

/** What the latest event of an issue says about it, as plain text. */
async function latest(issue: Issue, config: Config) {
  const { result: event } = await ask<Event>(
    config,
    `/organizations/${slug(config.organization ?? "")}/issues/${slug(issue.id)}/events/latest/`,
  );
  const entries = event.entries ?? [];
  const entry = (type: string) => entries.find((e) => e.type === type)?.data;

  // Sentry lists a chain of exceptions with the one raised last at the end;
  // that one first, then what caused it
  const exceptions = [...(entry("exception")?.values ?? [])].reverse();
  const message = entry("message");
  const text = exceptions.length
    ? exceptions.map(exceptionText).join("\n\nCaused by:\n")
    : (message?.formatted ?? message?.message ?? event.message ?? null);
  if (!text) return null;

  const request = entry("request");
  const environment = event.tags?.find((t) => t.key === "environment")?.value;
  const extra = [
    request?.url && `Request: ${request.method ?? ""} ${request.url}`.trim(),
    environment && `Environment: ${environment}`,
    event.release?.version && `Release: ${event.release.version}`,
  ].filter(Boolean);
  return { text: text.slice(0, 12_000), extra: extra as string[] };
}

/** Text as a block of code, which nothing in it can end early. */
const fence = (text: string) =>
  "```\n" + text.replace(/```/g, "'''") + "\n```";

function describe(issue: Issue, config: Config) {
  return async () => {
    const name = issue.shortId ?? issue.id;
    const named = issue.permalink ? `[${name}](${issue.permalink})` : name;
    const facts = [
      `- Level: ${levelOf(issue)}`,
      issue.culprit && `- Culprit: ${issue.culprit}`,
      `- Events: ${issue.count ?? "?"}, users: ${issue.userCount ?? "?"}, first at ${when(issue.firstSeen)}, last at ${when(issue.lastSeen)}`,
    ].filter(Boolean);
    const parts = [
      `Sentry reported a new error, issue ${named}:`,
      fence(issue.title ?? ""),
      facts.join("\n"),
    ];
    let event: Awaited<ReturnType<typeof latest>> = null;
    try {
      event = await latest(issue, config);
    } catch {
      // the issue is worth a task even without its trace
    }
    if (event) {
      parts.push("Its latest event:", fence(event.text));
      if (event.extra.length)
        parts.push(event.extra.map((line) => `- ${line}`).join("\n"));
    }
    parts.push(
      "Find out why it happens and fix it. If it is not something the code " +
        "should change, say why instead.",
    );
    return parts.join("\n\n");
  };
}

/** The search for unresolved issues, in the environment if one is given. */
const queryOf = (config: Config) =>
  ["is:unresolved", config.environment && `environment:"${config.environment}"`]
    .filter(Boolean)
    .join(" ");

export const sentry: Driver = {
  kind: "sentry",
  name: "Sentry",
  description: "Each new issue Sentry sees becomes a task, with its stack trace.",
  fields: [
    {
      key: "token",
      label: "Auth token",
      type: "secret",
      required: true,
      placeholder: "A token with the event:read scope",
      hint: "In Sentry: Settings, then Developer Settings, a new internal integration with Issue & Event read access; or a personal token with event:read.",
    },
    {
      key: "organization",
      label: "Organization",
      type: "text",
      required: true,
      placeholder: "my-org",
      hint: "Its slug, as in the address of its Sentry pages.",
    },
    {
      key: "project",
      label: "Project",
      type: "text",
      required: true,
      placeholder: "my-project",
      hint: "Its slug, as in the project's Settings.",
    },
    {
      key: "level",
      label: "Lowest level",
      type: "select",
      default: "error",
      options: [
        { value: "fatal", label: "Fatal" },
        { value: "error", label: "Error and fatal" },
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
      hint: "Only issues seen in this environment. Every environment, when empty.",
    },
    {
      key: "host",
      label: "Sentry address",
      type: "text",
      placeholder: DEFAULT_HOST,
      hint: "Only for an organization in the EU (https://de.sentry.io) or a Sentry of your own. sentry.io, when empty.",
    },
  ],

  async check(config) {
    if (config.host && !/^https:\/\/[^\s/?#]+\/?$/.test(config.host)) {
      throw new IntegrationError(
        "The Sentry address is not an https address, like https://sentry.io.",
      );
    }
    for (const [key, what] of [
      ["organization", "an organization"],
      ["project", "a project"],
    ] as const) {
      if (!/^[A-Za-z0-9_.-]{1,100}$/.test(config[key] ?? ""))
        throw new IntegrationError(`That is not the slug of ${what}.`);
    }
    if (
      config.environment &&
      !/^[A-Za-z0-9_.:\/-]{1,64}$/.test(config.environment)
    ) {
      throw new IntegrationError("That is not the name of an environment.");
    }
    await ask(config, issuesPath(config, "is:unresolved"));
  },

  async find(config, since) {
    const after = Date.parse(since);
    const lowest = LEVELS.indexOf((config.level || "error") as Level);
    const query = queryOf(config);

    // newest first, so reading can stop at the first issue seen before `since`
    const issues: Issue[] = [];
    let cursor: string | undefined;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { result, next } = await ask<Issue[]>(
        config,
        issuesPath(config, query, cursor),
      );
      const batch = Array.isArray(result) ? result : [];
      issues.push(...batch);
      const older = batch.some(
        (issue) => (Date.parse(issue.firstSeen ?? "") || 0) <= after,
      );
      if (older || !next || batch.length === 0) break;
      cursor = next;
    }

    const found: Found[] = [];
    const seen = new Set<string>();
    for (const issue of issues) {
      if (seen.has(issue.id)) continue;
      seen.add(issue.id);
      if (issue.status && issue.status !== "unresolved") continue;
      if ((Date.parse(issue.firstSeen ?? "") || 0) <= after) continue;
      const level = levelOf(issue);
      if (LEVELS.indexOf(level) < lowest) continue;
      const name = issue.shortId ?? issue.id;
      found.push({
        ref: String(issue.id),
        label: `Sentry ${name}`,
        url: issue.permalink ?? null,
        title: issue.title?.trim() || `Sentry issue ${name}`,
        priority: PRIORITY[level],
        describe: describe(issue, config),
      });
    }
    // oldest first, so that task numbers follow the order they appeared in
    const firstSeen = new Map(
      issues.map((i) => [String(i.id), Date.parse(i.firstSeen ?? "") || 0]),
    );
    return found.sort((a, b) => firstSeen.get(a.ref)! - firstSeen.get(b.ref)!);
  },
};
