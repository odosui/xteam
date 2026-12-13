import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from "node:http";
import { accountsExist, routeSession, signedIn } from "./auth.ts";
import { LOCAL, ORIGIN } from "./config.ts";
import { Refusal, send } from "./http/core.ts";
import { hasClient, serveClient } from "./http/ui.ts";
import { routeIntegrations } from "./integrations/routes.ts";
import { allIntegrations } from "./integrations/store.ts";
import { routeMachines } from "./machines/routes.ts";
import { routeMembers } from "./members/routes.ts";
import { routeProjects } from "./projects/routes.ts";
import {
  allMachines,
  allMembers,
  allProjects,
  allTasks,
  subscribe,
} from "./store.ts";
import { routeTasks } from "./tasks/routes.ts";
import type { HubEvent } from "./types.ts";

/**
 * Only the hub's own pages may talk to it: this computer's, or those at
 * XTEAM_ORIGIN. A page on some other site can make a browser send requests
 * here; these two checks are what stop it: the address the request was
 * meant for, and where it came from.
 */
function guard(req: IncomingMessage) {
  const host = req.headers.host ?? "";
  if (!LOCAL.test(host) && host !== ORIGIN?.host)
    throw new Refusal(403, "Not for this host.");

  const origin = req.headers.origin;

  if (
    origin &&
    !LOCAL.test(origin.replace(/^https?:\/\//, "")) &&
    origin !== ORIGIN?.origin
  ) {
    throw new Refusal(403, "Not from this origin.");
  }

  // JSON, or a picture: either way not something a page elsewhere can send
  // without asking first
  if (
    req.method !== "GET" &&
    !/^(application\/json|image\/(png|jpeg|gif|webp))\b/.test(
      req.headers["content-type"] ?? "",
    )
  ) {
    throw new Refusal(415, "Send JSON.");
  }
}

/** /api/events: everything, as it changes. */
function streamEvents(req: IncomingMessage, res: ServerResponse) {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-store",
    connection: "keep-alive",
  });
  const write = (event: HubEvent) =>
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  write({ type: "machines", machines: allMachines() });
  write({ type: "members", members: allMembers() });
  write({ type: "projects", projects: allProjects() });
  write({ type: "tasks", tasks: allTasks() });
  write({ type: "integrations", integrations: allIntegrations() });
  const stop = subscribe(write);
  const beat = setInterval(() => res.write(": still here\n\n"), 20_000);
  req.on("close", () => {
    stop();
    clearInterval(beat);
  });
}

async function route(req: IncomingMessage, res: ServerResponse) {
  guard(req);
  const url = new URL(req.url ?? "/", "http://localhost");
  const [, api, resource, id, action, sub] = url.pathname.split("/");
  const method = req.method ?? "GET";
  if (api !== "api") {
    if (method === "GET" && hasClient()) return serveClient(url.pathname, res);
    throw new Refusal(404, "Not found.");
  }

  // signing in is the one thing that needs no account
  if (resource === "session" && !id) return routeSession(req, res, method);
  if (accountsExist() && !signedIn(req))
    throw new Refusal(401, "Sign in first.");

  if (resource === "events" && method === "GET")
    return streamEvents(req, res);
  if (resource === "machines")
    return routeMachines(req, res, method, id, action, sub);
  if (resource === "members") return routeMembers(req, res, method, id, action);
  if (resource === "projects") return routeProjects(req, res, method, id);
  if (resource === "tasks")
    return routeTasks(req, res, method, id, action, sub);
  if (resource === "integrations")
    return routeIntegrations(req, res, method, id, action);
  throw new Refusal(404, "Not found.");
}

export const server = createServer((req, res) => {
  route(req, res).catch((error) => {
    if (res.headersSent) return res.end();
    if (error instanceof Refusal)
      return send(res, error.status, { error: error.message });
    console.error(error);
    send(res, 500, { error: "The hub tripped over that." });
  });
});
