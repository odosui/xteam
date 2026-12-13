import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { touch } from "../runs/state.ts";
import { IMAGES } from "../store.ts";
import type { Task, TaskImage } from "../types.ts";
import { Refusal, rawBody, send } from "../http/core.ts";

// A TASK'S PICTURES
//
// Screenshots and the like, added beside the description for the agent to
// look at. The hub keeps them, a folder a task; each run gets the set as it
// stands, read-only, at /images in its container — never in the workspace,
// where they could end up committed.

/** The kinds Claude can look at, and the ending each is kept under. */
const KINDS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const MAX_BYTES = 10 * 1024 * 1024;

/** What a file of each kind starts with, so a picture is a picture. */
function looksLike(type: string, data: Buffer) {
  const starts = (hex: string, at = 0) =>
    data.subarray(at, at + hex.length / 2).toString("hex") === hex;
  switch (type) {
    case "image/png":
      return starts("89504e470d0a1a0a");
    case "image/jpeg":
      return starts("ffd8ff");
    case "image/gif":
      return starts("474946383761") || starts("474946383961");
    case "image/webp":
      return starts("52494646") && starts("57454250", 8);
  }
  return false;
}

const folder = (task: Task) => join(IMAGES, task.uid);
const file = (task: Task, image: TaskImage) =>
  join(folder(task), `${image.id}.${KINDS[image.type]}`);

/** Where the agent finds a picture: its id keeps the name the same run to run. */
export function agentPath(image: TaskImage) {
  const stem =
    image.name
      .replace(/\.[^.]*$/, "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "image";
  return `/images/${image.id}-${stem}.${KINDS[image.type]}`;
}

/**
 * The pictures, as the end of a script for a machine: each one written into
 * the task's folder there by `image_in` (see remote/task-images.sh).
 */
export function imagesScript(task: Task) {
  return task.images
    .map((image) => {
      const data = readFileSync(file(task, image))
        .toString("base64")
        .replace(/.{76}/g, "$&\n");
      // base64 has no underscore, so no line of it can end the heredoc
      return `image_in '${agentPath(image).slice("/images/".length)}' <<'XTEAM_IMAGE'\n${data}\nXTEAM_IMAGE`;
    })
    .join("\n");
}

/** A picture goes with the description: yours to change while the description is. */
function editable(task: Task) {
  if (task.status === "working")
    throw new Refusal(409, "It is being worked on. Stop the run first.");
  if (task.status === "done") throw new Refusal(409, "It is done.");
}

export async function routeImages(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  task: Task,
  id: string | undefined,
) {
  if (!id) {
    if (method !== "POST") throw new Refusal(405, "Not that way.");
    editable(task);
    const type = (req.headers["content-type"] ?? "").split(";")[0]!.trim();
    if (!KINDS[type])
      throw new Refusal(415, "Pictures can be PNG, JPEG, GIF or WebP.");
    const data = await rawBody(req, MAX_BYTES).catch((error) => {
      if (error instanceof Refusal && error.status === 413)
        throw new Refusal(413, "A picture can be up to 10 MB.");
      throw error;
    });
    if (!looksLike(type, data))
      throw new Refusal(400, `That is not a ${KINDS[type]!.toUpperCase()}.`);

    let name = "image";
    try {
      name = decodeURIComponent(String(req.headers["x-file-name"] ?? ""));
    } catch {}
    const image: TaskImage = {
      id: randomBytes(4).toString("hex"),
      name: name.trim().slice(0, 200) || "image",
      type,
      size: data.length,
      addedAt: new Date().toISOString(),
      sent: false,
    };
    mkdirSync(folder(task), { recursive: true, mode: 0o700 });
    writeFileSync(file(task, image), data, { mode: 0o600 });
    touch(task, { images: [...task.images, image] });
    return send(res, 201, image);
  }

  const image = task.images.find((i) => i.id === id);
  if (!image) throw new Refusal(404, "No such picture.");

  if (method === "GET") {
    let data: Buffer;
    try {
      data = readFileSync(file(task, image));
    } catch {
      throw new Refusal(404, "No such picture.");
    }
    res.writeHead(200, {
      "content-type": image.type,
      "content-length": data.length,
      // a picture's id is never reused, so it never changes
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    });
    return res.end(data);
  }

  if (method === "DELETE") {
    editable(task);
    rmSync(file(task, image), { force: true });
    touch(task, { images: task.images.filter((i) => i !== image) });
    return send(res, 200, { ok: true });
  }
  throw new Refusal(405, "Not that way.");
}
