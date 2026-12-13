import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const PORT = Number(process.env.XTEAM_PORT ?? 4317);
export const LISTEN = process.env.XTEAM_LISTEN ?? "127.0.0.1";
export const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export const ORIGIN = (() => {
  const raw = process.env.XTEAM_ORIGIN?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw 0;
    return url;
  } catch {
    console.error(`XTEAM_ORIGIN is not an address: ${raw}`);
    process.exit(1);
  }
})();

export const ACCOUNT_NAME = process.env.XTEAM_USER?.trim();
export const ACCOUNT_PASSWORD = process.env.XTEAM_PASSWORD;

export const HOME = process.env.XTEAM_HOME ?? join(homedir(), ".xteam");

export const CLIENT_DIR = resolve(
  process.env.XTEAM_CLIENT ??
    join(import.meta.dirname, "..", "..", "client", "dist"),
);

export const WAKE_MS = Number(process.env.XTEAM_WAKE_SECONDS ?? 60) * 1000;
export const RUN_SECONDS = Number(process.env.XTEAM_RUN_MINUTES ?? 60) * 60;
/** How often integrations look for new things. */
export const SYNC_MS =
  Math.max(1, Number(process.env.XTEAM_SYNC_MINUTES) || 30) * 60_000;
