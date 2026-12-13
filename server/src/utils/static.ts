import { existsSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

// THE UI, BUILT
//
// Where the hub is deployed it serves the UI itself, from `npm run build`'s
// output, so that one address is all there is. In development Vite serves
// it instead and this folder may not exist.

const DIR = resolve(
  process.env.XTEAM_CLIENT ??
    join(import.meta.dirname, "..", "..", "..", "client", "dist"),
);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

export const hasClient = () => existsSync(join(DIR, "index.html"));

/** Send a file of the UI; anything that is not one gets the page itself. */
export function serveClient(path: string, res: ServerResponse) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {}
  let file = resolve(DIR, "." + normalize("/" + decoded));
  if (!file.startsWith(DIR + sep) || !isFile(file)) {
    file = join(DIR, "index.html");
  }
  const hashed = file.startsWith(join(DIR, "assets") + sep);
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    // Vite names what it builds by its content; the page itself may change
    "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "same-origin",
  });
  res.end(readFileSync(file));
}

function isFile(path: string) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
