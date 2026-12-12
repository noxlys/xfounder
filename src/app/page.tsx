import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, CalendarDays, CircleCheck, Clock3, Cloud, Code2, GraduationCap, History,
  PackageOpen, Rocket, Sparkles, WandSparkles,
} from "lucide-react";
import { listPerks, matchesFilters, queryString } from "@/lib/catalog";
import { availableStatus, closedStatus, day, eventKind, type Filters } from "@/lib/model";
import { getLocale } from "@/lib/locale";
import { localizedPerk } from "@/lib/translations";
import { tagName } from "@/lib/tags";
import { BenefitSearch } from "@/components/benefit-search";
import { Localized } from "@/components/localized";
import { Empty, EventList, PerkCard, SectionHead, since } from "@/components/ui";

export const dynamic = "force-dynamic";

const sections: { key: string; title: string; icon: typeof Sparkles; filters: Filters }[] = [
  { key: "featured", title: "精选福利", icon: Sparkles, filters: {} },
  { key: "latest", title: "最新收录", icon: History, filters: { sort: "newest" } },
  { key: "ai", title: "AI 额度", icon: WandSparkles, filters: { tag: "ai" } },
  { key: "cloud", title: "云服务", icon: Cloud, filters: { tag: "cloud" } },
  { key: "oss", title: "开源计划", icon: Code2, filters: { aud: "oss_maintainer" } },
  { key: "students", title: "学生专享", icon: GraduationCap, filters: { aud: "student" } },
  { key: "startups", title: "创业团队", icon: Rocket, filters: { aud: "startup" } },
];
const picks = ["github-student-developer-pack", "aws-activate", "cloudflare-workers-free",
  "supabase-free", "docker-sponsored-oss", "vercel-hobby", "notion-for-education", "openrouter-free-models", "neon-open-source-sponsorship"];

export default async function Home({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const [{ category }, all, locale] = await Promise.all([searchParams, listPerks({ status: "all" }), getLocale()]);
  const selected = sections.find(({ key }) => key === category) ?? sections[0];
  const catalog = all.filter((p) => !closedStatus(p.status));
  const expired = all.filter((p) => p.status === "expired");
  const active = catalog.filter((p) => availableStatus(p.status));
  const now = Date.now();
  const fresh = active.filter((p) => p.verified_at && now - p.verified_at.getTime() <= 30 * day).length;
  const today = catalog.filter((p) => now - p.created_at.getTime() <= day);
  const ending = catalog.filter((p) => p.status === "ending_soon");
  const events = catalog.filter((p) => eventKind(p.data.kind) && p.data.startsAt)
    .sort((a, b) => Date.parse(a.data.startsAt!) - Date.parse(b.data.startsAt!));
  const week = events.filter((p) => {
    const start = Date.parse(p.data.startsAt!);
    return start >= now && start < now + 7 * day;
  });
  const results = catalog.filter((p) => !eventKind(p.data.kind) && matchesFilters(p, selected.filters));
  if (selected.key === "featured") {
    const rank = (slug: string) => picks.includes(slug) ? picks.indexOf(slug) : picks.length;
    results.sort((a, b) => Number(availableStatus(b.status)) - Number(availableStatus(a.status)) || rank(a.slug) - rank(b.slug));
  }

  return <Localized><div className="home">
    <section className="hero">
      <div className="hero-landscape" aria-hidden>
        <Image className="hero-art" src="/radar-range.webp" alt="" width={2172} height={724} preload unoptimized/>
      </div>
      <div className="wrap hero-copy">
        <div className="hero-label">正在追踪 <strong>{active.length}</strong> 项可领取福利</div>
        <h1>开发者福利{locale === "en" && " "}雷达</h1>
        <p>发现开源计划、AI 额度、云服务和开发者活动。</p>
        <BenefitSearch entries={catalog.map(({ slug, data, translation }) => ({
          slug, vendor: data.vendor, title: localizedPerk(data, translation, locale).title,
          keywords: [...data.aliases, ...data.tags.flatMap((tag) => [tag, tagName(tag)])].join(" "),
        }))}/>
        <div className="quick-filters" aria-label="快捷筛选">
          <span>快捷搜索</span>
          {["GitHub", "AWS", "AI API", "Vercel"].map((term) =>
            <Link key={term} href={`/perks${queryString({ q: term })}`} translate="no">{term}</Link>)}
          <Link href="/events?kind=hackathon">黑客松</Link>
        </div>
      </div>
    </section>

    <section className="wrap explore" aria-label="浏览福利">
      <div className="explore-head">
        <nav aria-label="福利分类">
          {sections.map(({ key, title, icon: Icon }) => <Link key={key} href={key === "featured" ? "/" : `/?category=${key}`}
            aria-current={key === selected.key ? "page" : undefined} scroll={false}><Icon size={17} aria-hidden/>{title}</Link>)}
        </nav>
        <Link className="all-perks" href={`/perks${queryString(selected.filters)}`}>查看全部<ArrowRight size={16} aria-hidden/></Link>
      </div>
      {results.length ? <div className="cards">{results.slice(0, 9).map((p) => <PerkCard key={p.slug} perk={p}
        from={selected.key === "featured" ? "/" : `/?category=${selected.key}`}/>)}</div>
        : <Empty>没有符合条件的福利。<Link href="/perks">浏览福利库</Link></Empty>}
      <div className="more-benefits"><Link className="button quiet" href={`/perks${queryString(selected.filters)}`}>浏览福利库<ArrowRight size={16} aria-hidden/></Link></div>
    </section>

    <div className="wrap home-side">
      <section className="side-panel"><SectionHead title={week.length ? "未来 7 天活动" : "开发者活动"} icon="calendar" href="/events" link="日历"/>
        <EventList events={(week.length ? week : events).slice(0, 3)}/>
      </section>
      <section className="side-panel"><SectionHead title="即将截止" icon="clock" href="/perks?status=ending_soon"/>
        {ending.length ? <div className="side-list">{ending.slice(0, 4).map((p) => <Link key={p.slug} href={`/p/${p.slug}`}><span><strong>{p.data.title}</strong><small>{since(p.verified_at)}</small></span>
          <mark>{Math.max(1, Math.ceil((Date.parse(p.data.deadline ?? p.data.endsAt ?? p.data.startsAt!) - now) / day))} 天</mark></Link>)}</div> :
          <Empty>未来 7 天暂无截止福利。</Empty>}
        <SectionHead title="最近失效" icon="activity" href="/perks?status=expired"/>
        {expired.length ? <div className="side-list">{expired.slice(0, 3).map((p) =>
          <Link key={p.slug} href={`/p/${p.slug}`}><span><strong>{p.data.title}</strong><small>{p.reason}</small></span><ArrowUpRight size={14} aria-hidden/></Link>)}</div> :
          <div className="side-note">近期暂无已失效的条目。</div>}
      </section>
    </div>
    <div className="wrap hero-stats">
      <span><PackageOpen size={16} aria-hidden/><strong>{active.length}</strong> 可领取福利</span>
      <span><CircleCheck size={16} aria-hidden/><strong>{active.length ? `${Math.round(fresh / active.length * 100)}%` : "—"}</strong> 近 30 天已核验</span>
      <span><CalendarDays size={16} aria-hidden/><strong>{today.length}</strong> 24 小时内新增</span>
      <span><Clock3 size={16} aria-hidden/><strong>{ending.length}</strong> 即将截止</span>
    </div>
  </div></Localized>;
}
