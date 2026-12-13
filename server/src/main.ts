import { accountsExist, ensureUser } from "./auth.ts";
import {
  ACCOUNT_NAME,
  ACCOUNT_PASSWORD,
  HOME,
  LISTEN,
  LOCAL,
  ORIGIN,
  PORT,
} from "./config.ts";
import { startIntegrations } from "./integrations/sync.ts";
import { checkMachine } from "./machines/setup.ts";
import { checkMember } from "./members/members.ts";
import { resumeRuns } from "./runs/start.ts";
import { server } from "./server.ts";
import { syncTokens } from "./services/github.ts";
import {
  allMachines,
  allMembers,
  allProjects,
  projectsChanged,
} from "./store.ts";

if (ACCOUNT_NAME || ACCOUNT_PASSWORD) {
  try {
    if (!ACCOUNT_NAME || !ACCOUNT_PASSWORD) {
      throw new Error("Set XTEAM_USER and XTEAM_PASSWORD together.");
    }
    const done = ensureUser(ACCOUNT_NAME, ACCOUNT_PASSWORD);
    if (done !== "unchanged")
      console.log(
        `Account ${ACCOUNT_NAME}: ${done === "added" ? "made" : "new password"}.`,
      );
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

// a hub anyone can reach must ask who they are
const reachable = ORIGIN !== null || !LOCAL.test(LISTEN);
if (reachable && !accountsExist()) {
  console.error(
    "This hub can be reached from elsewhere, and nobody has an account to sign in with. " +
      "Set XTEAM_USER and XTEAM_PASSWORD.",
  );
  process.exit(1);
}

// each project says whose GitHub token it has
if (syncTokens(allProjects())) projectsChanged();

server.listen(PORT, LISTEN, () => {
  console.log(
    `xteam hub on http://${LISTEN}:${PORT}${ORIGIN ? `, reached at ${ORIGIN.origin}` : ""}, ` +
      `keeping its state in ${HOME}${accountsExist() ? "" : ", open to this computer without signing in"}`,
  );
  // what was up when the hub last ran may not be now
  for (const m of allMachines()) {
    if (m.state === "ready" || m.state === "unreachable")
      void checkMachine(m.id);
  }

  // a check the hub was stopped in the middle of is made again
  for (const m of allMembers()) {
    if (m.state === "checking") void checkMember(m.id);
  }

  resumeRuns();
  startIntegrations();
});
