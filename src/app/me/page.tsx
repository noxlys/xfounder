import { Localized } from "@/components/localized";
import Link from "next/link";
import { ArrowRight, Bell, BellOff, Bookmark, Check, CircleCheck, Gift, GitFork, Sparkles } from "lucide-react";
import { githubEnabled } from "@/auth";
import { bookmark, login, logout } from "@/app/actions";
import { moment, StatusBadge, VendorMark } from "@/components/ui";
import { benefitHref } from "@/lib/benefit-navigation";
import { attachEnglishTranslations } from "@/lib/catalog";
import { getLocale } from "@/lib/locale";
import { localizedPerk } from "@/lib/translations";
import { sql } from "@/lib/db";
import { getIdentity } from "@/lib/identity";
import { closedStatus, day, effectiveStatus, type Perk } from "@/lib/model";
import { matchGitHubRequirements } from "@/lib/github-qualification";
import { GitHubQualification } from "@/components/github-qualification";
export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("我的收藏"); }

export default async function Me({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [identity, locale, { tab }] = await Promise.all([getIdentity(), getLocale(), searchParams]);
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
  const saved = locale === "en" ? await attachEnglishTranslations(items) : items;
  const tabs = [
    { key: "all", label: "全部收藏", href: "/me", items: saved },
    { key: "unclaimed", label: "未领取", href: "/me?tab=unclaimed", items: saved.filter((item) => !item.claimed) },
    { key: "claimed", label: "已领取", href: "/me?tab=claimed", items: saved.filter((item) => item.claimed) },
  ];
  const current = tabs.find(({ key }) => key === tab) ?? tabs[0]!;
  return <Localized><div className="wrap content-page saved-page">
    <div className="page-heading"><div><h1>我的收藏</h1><p>{identity?.signedIn ? `已登录 · ${identity.name ?? "GitHub"}` : "访客收藏保存在当前浏览器的身份下。"}</p></div>
      {githubEnabled && <form action={identity?.signedIn ? logout : login}><button className="button quiet"><GitFork size={17} aria-hidden/>{identity?.signedIn ? "退出" : "GitHub 登录"}</button></form>}</div>
    <div className="saved-grid">
      <section aria-label="我的收藏">
        {items.length > 0 && <nav className="saved-tabs" aria-label="领取状态">
          {tabs.map(({ key, href, label, items }) => <Link key={key} href={href} scroll={false}
            aria-current={current.key === key ? "page" : undefined}>{label}<span>{items.length}</span></Link>)}
        </nav>}
        {current.items.length ? <div className="saved-list">{current.items.map((p) => {
          const content = localizedPerk(p.data, p.translation, locale);
          const value = p.data.value ?? (p.data.valueUsd != null ? `USD ${p.data.valueUsd}` : null);
          const remove = locale === "en" ? "Remove saved benefit" : "取消收藏";
          return <article key={p.slug} tabIndex={-1} className="panel saved-benefit" id={`benefit-${p.slug}`}>
            <div className="saved-heading">
              <VendorMark perk={p}/>
              <div>
                <h2><Link href={benefitHref(p.slug, current.href)} translate="no">{content.title}</Link></h2>
                {value ? <span className="perk-value"><Gift size={15} aria-hidden/><span translate="no">{value}</span></span>
                  : <small translate="no">{p.data.vendor}</small>}
              </div>
              <StatusBadge status={effectiveStatus(p.data, p.status)}/>
            </div>
            <div className="button-group">
              <form action={bookmark.bind(null, p.slug, "claim")}>
                <button className="button quiet" aria-pressed={p.claimed}><CircleCheck size={16} aria-hidden/>{p.claimed ? "取消已领取" : "标记已领取"}</button>
              </form>
              <form action={bookmark.bind(null, p.slug, "remind")}>
                <button className="button quiet" aria-pressed={p.remind}>
                  {p.remind ? <Bell size={16} aria-hidden/> : <BellOff size={16} aria-hidden/>}{p.remind ? "关闭截止提醒" : "开启截止提醒"}
                </button>
              </form>
              <form action={bookmark.bind(null, p.slug, "toggle")}>
                <button className="card-bookmark" title="取消收藏" aria-label={`${remove} ${content.title}`}><Bookmark size={18} fill="currentColor" aria-hidden/></button>
              </form>
            </div>
          </article>;
        })}</div> : <div className="panel saved-empty">
          <div className="saved-symbol" aria-hidden>{items.length ? <Check size={34}/> : <Bookmark size={32}/>}<Sparkles size={21}/></div>
          <h2>{!items.length ? "还没有收藏的福利。" : current.key === "claimed" ? "还没有标记已领取的福利。" : "收藏的福利都已标记为已领取。"}</h2>
          {!items.length && <p>点击福利卡片上的书签，就能在这里查看和管理。</p>}
          <Link href={items.length ? "/me" : "/perks"} className="button primary">{items.length ? "查看全部收藏" : "浏览福利库"}<ArrowRight size={16} aria-hidden/></Link>
        </div>}
      </section>
      <aside>
        <GitHubQualification signedIn={Boolean(identity?.signedIn)} hasLogin={Boolean(identity?.login)} profile={Boolean(profile[0])}
          fetchedAt={profile[0]?.fetched_at.toISOString() ?? null} lastError={profile[0]?.last_error ?? null} results={matches}/>
        {identity?.signedIn && <section className="panel"><h2>通知渠道</h2><p>将符合筛选条件的福利更新发送到 Discord、飞书或 Telegram。</p>
           <Link className="button quiet" href="/me/notifications">管理通知订阅</Link></section>}
        <section className="panel"><h2><Bell size={17} aria-hidden/>变更提醒</h2>{notices.length ? <ul className="timeline">{notices.map((entry) =>
          <li key={entry.id}><time>{moment(entry.created_at)}</time><Link href={`/p/${entry.slug}`}>{entry.message}</Link></li>)}</ul> : <p>暂无新提醒。</p>}</section>
      </aside>
    </div>
  </div></Localized>;
}
