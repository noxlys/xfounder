import { Localized } from "@/components/localized";
import Link from "next/link";
import { Bookmark, GitFork } from "lucide-react";
import { githubEnabled } from "@/auth";
import { bookmark, login, logout } from "@/app/actions";
import { Empty, moment, StatusBadge } from "@/components/ui";
import { sql } from "@/lib/db";
import { getIdentity } from "@/lib/identity";
import { closedStatus, day, effectiveStatus, type Perk } from "@/lib/model";
import { matchGitHubRequirements } from "@/lib/github-qualification";
import { GitHubQualification } from "@/components/github-qualification";
export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("我的收藏"); }

export default async function Me() {
  const identity = await getIdentity();
  const [items, notices, profile, eligible] = identity ? await Promise.all([
    sql<(Perk & { claimed: boolean; remind: boolean })[]>`select p.*, b.claimed, b.remind from bookmarks b join perks p using(slug) where b.identity=${identity.key} order by b.created_at desc`,
    sql<{ id: string; slug: string; message: string; created_at: Date }[]>`select * from notices where identity=${identity.key} order by created_at desc limit 30`,
    identity.signedIn ? sql<{ login: string; account_created_at: Date; public_repos: number; followers: number; public_gists: number;
      fetched_at: Date; last_error: string | null }[]>`select * from github_profiles where identity=${identity.key}` : Promise.resolve([]),
    identity.signedIn ? sql<Perk[]>`select * from perks where data ? 'githubRequirements' order by data->>'title'` : Promise.resolve([]),
  ]) : [[], [], [], []];
  const freshProfile = profile[0] && Date.now() - profile[0].fetched_at.getTime() <= 7 * day ? profile[0] : null;
  const profileForMatch = freshProfile ? { created_at: freshProfile.account_created_at.toISOString(), public_repos: freshProfile.public_repos,
    followers: freshProfile.followers, public_gists: freshProfile.public_gists } : null;
  const matches = eligible.filter((perk) => !closedStatus(effectiveStatus(perk.data, perk.status))).map((perk) => ({
    slug: perk.slug, title: perk.data.title, ...matchGitHubRequirements(perk.data, profileForMatch)!,
  }));
  return <Localized><div className="wrap content-page narrow">
    <div className="page-heading"><div><h1>我的收藏</h1><p>{identity?.signedIn ? `已登录 · ${identity.name ?? "GitHub"}` : "访客收藏保存在当前浏览器的身份下。"} </p></div>
      {githubEnabled && <form action={identity?.signedIn ? logout : login}><button className="button quiet"><GitFork size={17} aria-hidden/>{identity?.signedIn ? "退出" : "GitHub 登录"}</button></form>}</div>
    <div className="panel">{items.length ? <div className="saved-list">{items.map((p) => <article key={p.slug}><div>
      <Link href={`/p/${p.slug}`}>{p.data.title}</Link> <StatusBadge status={effectiveStatus(p.data, p.status)}/>
      </div><div className="button-group"><form action={bookmark.bind(null, p.slug, "claim", "me")}><button className="button quiet">{p.claimed ? "取消已领取" : "标记已领取"}</button></form>
      <form action={bookmark.bind(null, p.slug, "remind", "me")}><button className="button quiet" aria-pressed={p.remind}>{p.remind ? "关闭截止提醒" : "开启截止提醒"}</button></form>
      <form action={bookmark.bind(null, p.slug, "toggle", "me")}><button className="button quiet" aria-label={`取消收藏 ${p.data.title}`}><Bookmark size={16} aria-hidden/>取消收藏</button></form></div></article>)}</div> :
       <Empty><p>还没有收藏的福利。</p><Link href="/perks">浏览福利库</Link></Empty>}</div>
    <GitHubQualification signedIn={Boolean(identity?.signedIn)} hasLogin={Boolean(identity?.login)} profile={Boolean(profile[0])}
      fetchedAt={profile[0]?.fetched_at.toISOString() ?? null} lastError={profile[0]?.last_error ?? null} results={matches}/>
     {identity?.signedIn && <section className="panel"><h2>通知渠道</h2><p>将符合筛选条件的福利更新发送到 Discord、飞书或 Telegram。</p>
       <Link className="button quiet" href="/me/notifications">管理通知订阅</Link></section>}
     <section className="panel"><h2>变更提醒</h2>{notices.length ? <ul className="timeline">{notices.map((entry) =>
      <li key={entry.id}><time>{moment(entry.created_at)}</time><Link href={`/p/${entry.slug}`}>{entry.message}</Link></li>)}</ul> : <p>暂无新提醒。</p>}</section>
  </div></Localized>;
}
