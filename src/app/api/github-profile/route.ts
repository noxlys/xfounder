import { auth } from "@/auth";
import { rateLimit, sql } from "@/lib/db";
import { fetchPublicGitHubProfile, markGitHubRefreshFailure } from "@/lib/github-qualification";

export async function POST() {
  const session = await auth();
  const user = session?.user as { id?: string; login?: string | null } | undefined;
  if (!user?.id || !user.login || !/^\d+$/.test(user.id)) return Response.json({ error: "github_login_required" }, { status: 401 });
  const identity = `github:${user.id}`;
  if (!await rateLimit(`github-profile:${user.id}`, 6, 3600)) return Response.json({ error: "rate_limited" }, { status: 429 });
  try {
    const profile = await fetchPublicGitHubProfile(user.login, user.id);
    await sql`insert into github_profiles (identity,login,account_created_at,public_repos,followers,public_gists,fetched_at,checked_at,last_error)
      values (${identity},${profile.login},${profile.created_at},${profile.public_repos},${profile.followers},${profile.public_gists},now(),now(),null)
      on conflict (identity) do update set login=excluded.login,account_created_at=excluded.account_created_at,
        public_repos=excluded.public_repos,followers=excluded.followers,public_gists=excluded.public_gists,
        fetched_at=now(),checked_at=now(),last_error=null`;
    return Response.json({ refreshed: true }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    const code = await markGitHubRefreshFailure(identity, error);
    return Response.json({ error: code }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
