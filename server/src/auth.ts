import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { HOME, read, write } from "./store.ts";
import { Refusal, body, send } from "./utils/http.ts";

// WHO MAY USE THE HUB
//
// People sign in with a name and a password. A session is a random token in
// a cookie the page's scripts cannot read; the hub keeps only its hash, so
// its files are no key to it. While nobody has an account the hub is open,
// as it always was on a laptop; main.ts will not let it be reached from
// anywhere else like that.
//
// Accounts are made, and passwords changed, only from outside: see
// `ensureUser`, which the hub calls as it starts.

interface User {
  name: string;
  /** `scrypt$<salt>$<key>`, both in hex. */
  hash: string;
  addedAt: string;
}

interface Session {
  /** The SHA-256 of the cookie's token. */
  id: string;
  user: string;
  expiresAt: string;
}

const USERS_FILE = join(HOME, "users.json");
const SESSIONS_FILE = join(HOME, "sessions.json");
const COOKIE = "xteam_session";
const SESSION_DAYS = 30;
/** Only over HTTPS, when that is how the hub is reached. */
const SECURE = (process.env.XTEAM_ORIGIN ?? "").startsWith("https:");

let users = read<User>(USERS_FILE);
let sessions = read<Session>(SESSIONS_FILE);

function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

function matches(password: string, stored: string) {
  const [kind, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "hex");
  const actual = scryptSync(password, Buffer.from(salt, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

// a name nobody has is checked against this, so that it takes as long to
// turn away as a wrong password does
const NOBODY = hashPassword(randomBytes(16).toString("hex"));

const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

function saveSessions() {
  sessions = sessions.filter((s) => Date.parse(s.expiresAt) > Date.now());
  write(SESSIONS_FILE, sessions);
}

/** Whether anyone has an account, and so whether signing in is needed. */
export const accountsExist = () => users.length > 0;

/**
 * Make sure there is an account with this name and this password: made if
 * there is none, its password changed if it was another. A changed password
 * signs out everywhere the old one was used.
 */
export function ensureUser(name: string, password: string) {
  if (!/^[A-Za-z0-9_.@-]{1,64}$/.test(name)) {
    throw new Error(
      "XTEAM_USER may hold only letters, digits and _ . @ -, up to 64 of them.",
    );
  }
  if (password.length < 12) {
    throw new Error("XTEAM_PASSWORD must be at least 12 characters long.");
  }
  const user = users.find((u) => u.name === name);
  if (user && matches(password, user.hash)) return "unchanged";
  if (user) {
    user.hash = hashPassword(password);
    sessions = sessions.filter((s) => s.user !== name);
    saveSessions();
  } else {
    users.push({
      name,
      hash: hashPassword(password),
      addedAt: new Date().toISOString(),
    });
  }
  write(USERS_FILE, users);
  return user ? "changed" : "added";
}

function token(req: IncomingMessage) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === COOKIE) return value.join("=");
  }
  return null;
}

/** Who sent this request, if they are signed in. */
export function signedIn(req: IncomingMessage): string | null {
  const sent = token(req);
  if (!sent) return null;
  const id = digest(sent);
  const session = sessions.find((s) => s.id === id);
  if (!session || Date.parse(session.expiresAt) <= Date.now()) return null;
  return users.some((u) => u.name === session.user) ? session.user : null;
}

function cookie(value: string, maxAge: number) {
  return [
    `${COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAge}`,
    ...(SECURE ? ["Secure"] : []),
  ].join("; ");
}

// Wrong passwords, all of them, lately. Past a score in a quarter of an hour
// nobody may try again until it has passed: with one person to lock out,
// guessing matters more than being locked out for a while.
const failures: number[] = [];
const FAILURE_WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 20;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** /api/session: who is signed in; sign in; sign out. */
export async function routeSession(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
) {
  if (method === "GET") {
    return send(res, 200, {
      user: signedIn(req),
      required: accountsExist(),
    });
  }

  if (method === "POST") {
    while (failures.length && failures[0]! < Date.now() - FAILURE_WINDOW_MS)
      failures.shift();
    if (failures.length >= MAX_FAILURES) {
      throw new Refusal(
        429,
        "Too many wrong passwords. Try again in a quarter of an hour.",
      );
    }
    const input = await body<{ name?: unknown; password?: unknown }>(req);
    const name = String(input.name ?? "").trim();
    const password = String(input.password ?? "");
    const user = users.find((u) => u.name === name);
    const right = matches(password, user?.hash ?? NOBODY) && !!user;
    if (!right) {
      failures.push(Date.now());
      await sleep(500);
      throw new Refusal(401, "That name and password do not match.");
    }
    const sent = randomBytes(32).toString("base64url");
    sessions.push({
      id: digest(sent),
      user: user.name,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
    });
    saveSessions();
    res.setHeader("set-cookie", cookie(sent, SESSION_DAYS * 86_400));
    return send(res, 200, { user: user.name, required: true });
  }

  if (method === "DELETE") {
    const sent = token(req);
    if (sent) {
      const id = digest(sent);
      sessions = sessions.filter((s) => s.id !== id);
      saveSessions();
    }
    res.setHeader("set-cookie", cookie("", 0));
    return send(res, 200, { user: null, required: accountsExist() });
  }

  throw new Refusal(405, "Not that way.");
}
