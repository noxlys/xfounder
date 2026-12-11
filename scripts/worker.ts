import nextEnv from "@next/env";
import { setTimeout as wait } from "node:timers/promises";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");
const jobs = await import("./jobs");
const once = process.argv.includes("--once");
let stopping = false;
const abort = new AbortController();
const stop = () => { stopping = true; abort.abort(); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

try {
  do {
    let failed = false;
    for (const job of [jobs.applyTimeRules, jobs.syncSources, jobs.prefillSubmissions, jobs.freshnessChecks, jobs.weeklyDigests, jobs.cleanupFrontendErrors, jobs.syncSearchIndex, jobs.deliverChannelNotifications]) {
      if (stopping) break;
      try { await job(); }
      catch (error) { failed = true; console.error(job.name, error); }
    }
    if (once) {
      process.exitCode = failed ? 1 : 0;
      break;
    }
    if (!stopping) await wait(60_000, undefined, { signal: abort.signal }).catch(() => {});
  } while (!stopping);
} finally {
  await sql.end();
}
