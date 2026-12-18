import { readFileSync } from "node:fs";
import { AGENT_KINDS } from "../agents/catalog.ts";

// THE SCRIPTS IN remote/
//
// Everything the hub does on a machine is one of the shell scripts in
// server/remote, sent over SSH with the prelude in front of it. The prelude
// carries what each kind of agent defines (remote/agent-<kind>.sh), so any
// script can ask after any of them.

/** Bump to have every machine rebuild its agent image (see checkMachine). */
const IMAGE_VERSION = "2";

/** The agent image the hub expects a machine to have. */
export const IMAGE_TAG = `xteam-agent:${IMAGE_VERSION}`;

export const remote = (name: string) =>
  readFileSync(new URL(`../../remote/${name}.sh`, import.meta.url), "utf8");

export const PRELUDE = [
  `export XTEAM_IMAGE_VERSION=${IMAGE_VERSION} XTEAM_AGENTS='${AGENT_KINDS.join(" ")}'`,
  remote("_prelude"),
  ...AGENT_KINDS.map((kind) => remote(`agent-${kind}`)),
  "",
].join("\n");
