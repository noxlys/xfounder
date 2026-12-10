import { z } from "zod";
import type { PerkData } from "./model";
import { sql } from "./db";

export const githubProfileSchema = z.object({
  id: z.number().int().positive(), login: z.string().min(1).max(39),
  created_at: z.iso.datetime({ offset: true }), public_repos: z.number().int().nonnegative(),
  followers: z.number().int().nonnegative(), public_gists: z.number().int().nonnegative(),
});
export type GitHubProfile = z.infer<typeof githubProfileSchema>;
export type QualificationProfile = { created_at: string; public_repos: number; followers: number; public_gists: number };
export type QualificationResult = { status: "match" | "close" | "no_match" | "unknown"; checks: Array<{ label: string; required: number; actual: number | null; passed: boolean | null }> };

export async function fetchPublicGitHubProfile(login: string, expectedId: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(`https://api.github.com/users/${encodeURIComponent(login)}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "xFounder-qualification-checker" },
    signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!response.ok) throw Error(`github_${response.status}`);
  const parsed = githubProfileSchema.safeParse(await response.json());
  if (!parsed.success || String(parsed.data.id) !== expectedId || parsed.data.login.toLowerCase() !== login.toLowerCase()) {
    throw Error("github_profile_mismatch");
  }
  return parsed.data;
}

export function githubErrorCode(error: unknown) {
  return error instanceof Error && /^github_\d{3}$/.test(error.message) ? error.message : "github_unavailable";
}

export async function markGitHubRefreshFailure(identity: string, error: unknown) {
  const code = githubErrorCode(error);
  await sql`update github_profiles set checked_at=now(),last_error=${code} where identity=${identity}`;
  return code;
}

export function matchGitHubRequirements(data: PerkData, profile: QualificationProfile | null, now = Date.now()): QualificationResult | null {
  const rules = data.githubRequirements;
  if (!rules) return null;
  const requirements = [
    ["GitHub 账号年龄（天）", "minAccountAgeDays", profile ? Math.floor((now - Date.parse(profile.created_at)) / 86_400_000) : null],
    ["公开仓库数", "minPublicRepos", profile?.public_repos ?? null],
    ["关注者数", "minFollowers", profile?.followers ?? null],
    ["公开 Gist 数", "minPublicGists", profile?.public_gists ?? null],
  ] as const;
  const checks = requirements.flatMap(([label, key, actual]) => {
    const required = rules[key];
    return required === undefined ? [] : [{ label, required, actual, passed: actual === null ? null : actual >= required }];
  });
  if (checks.some((check) => check.actual === null)) return { status: "unknown", checks };
  const failed = checks.filter((check) => check.passed === false);
  if (!failed.length) return { status: "match", checks };
  const near = failed.filter((check) => check.actual! >= check.required * 0.8
    || (check.label.startsWith("GitHub 账号年龄") && check.required - check.actual! <= 30));
  return { status: near.length === failed.length ? "close" : "no_match", checks };
}
