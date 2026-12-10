import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;

try {
  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { seedData, seeds } = await import("../data/seed");
  const { fetchPublicGitHubProfile, githubErrorCode, markGitHubRefreshFailure, matchGitHubRequirements } = await import("../src/lib/github-qualification");
  const { perkSchema } = await import("../src/lib/model");
  const now = Date.parse("2026-12-11T00:00:00.000Z");
  const base = seedData(seeds[0]!);
  const data = perkSchema.parse({ ...base, githubRequirements: { minAccountAgeDays: 30, minPublicRepos: 10, minFollowers: 5 } });
  assert.throws(() => perkSchema.parse({ ...base, githubRequirements: { minPublicRepos: -1 } }));
  const profile = { created_at: "2026-09-02T00:00:00.000Z", public_repos: 10, followers: 5, public_gists: 0 };
  assert.equal(matchGitHubRequirements(data, profile, now)?.status, "match");
  assert.equal(matchGitHubRequirements(data, { ...profile, public_repos: 8 }, now)?.status, "close");
  assert.equal(matchGitHubRequirements(data, { ...profile, public_repos: 2 }, now)?.status, "no_match");
  assert.equal(matchGitHubRequirements(data, null, now)?.status, "unknown");
  const github = { id: 123, login: "fixture-user", created_at: profile.created_at,
    public_repos: 10, followers: 5, public_gists: 0 };
  const fetched = await fetchPublicGitHubProfile("fixture-user", "123", async () => new Response(JSON.stringify(github), { status: 200 }));
  assert.equal(fetched.login, "fixture-user");
  await assert.rejects(fetchPublicGitHubProfile("fixture-user", "456", async () => new Response(JSON.stringify(github), { status: 200 })), /mismatch/);
  await assert.rejects(fetchPublicGitHubProfile("fixture-user", "123", async () => new Response("{}", { status: 403 })), /github_403/);
  assert.equal(githubErrorCode(Error("secret-bearing transport details")), "github_unavailable");

  await scoped`insert into github_profiles (identity,login,account_created_at,public_repos,followers,public_gists,fetched_at,checked_at)
    values ('github:123','fixture-user',${profile.created_at},10,5,0,now(),now())`;
  assert.equal(await markGitHubRefreshFailure("github:123", Error("github_502")), "github_502");
  const [saved] = await scoped`select * from github_profiles where identity='github:123'`;
  assert.equal(saved.public_repos, 10);
  assert.equal(saved.followers, 5);
  assert.equal(saved.last_error, "github_502");
  console.log("PASS GitHub qualification: validated rule schema, match/close/no-match/unknown explanations, public API validation, and stale metrics preserved on failure");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
