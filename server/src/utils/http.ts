import type { IncomingMessage, ServerResponse } from "node:http";

/** Something the hub will not do, with the reason, for the UI to show. */
export class Refusal extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function body<T>(req: IncomingMessage): Promise<T> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 256_000) throw new Refusal(413, "Too much.");
  }
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new Refusal(400, "That is not JSON.");
  }
}

export const send = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
};
