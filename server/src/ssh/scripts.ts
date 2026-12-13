import { readFileSync } from "node:fs";

// THE SCRIPTS IN remote/
//
// Everything the hub does on a machine is one of the shell scripts in
// server/remote, sent over SSH with the prelude in front of it.

/** Bump to have every machine rebuild its agent image on the next setup. */
const IMAGE_VERSION = "1";

export const remote = (name: string) =>
  readFileSync(new URL(`../../remote/${name}.sh`, import.meta.url), "utf8");

export const PRELUDE = `export XTEAM_IMAGE_VERSION=${IMAGE_VERSION}\n${remote("_prelude")}\n`;
