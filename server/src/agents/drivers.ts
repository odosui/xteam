import type { AgentKind } from "../types.ts";
import { claude } from "./claude.ts";
import { codex } from "./codex.ts";
import type { AgentDriver } from "./driver.ts";

/** Every kind of agent's driver (see driver.ts). */
const DRIVERS: Record<AgentKind, AgentDriver> = { claude, codex };

export const driverFor = (kind: AgentKind) => DRIVERS[kind];
