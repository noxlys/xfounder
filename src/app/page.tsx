import { Localized } from "@/components/localized";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, CircleCheck, Clock3, Radio, Search } from "lucide-react";
import { listPerks } from "@/lib/catalog";
import { availableStatus, day, eventKind } from "@/lib/model";
import { Empty, EventList, PerkCard, SectionHead, quickFilters, since } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [catalog, expired] = await Promise.all([listPerks(), listPerks({ status: "expired" })]);
  const active = catalog.filter((p) => availableStatus(p.status));
  const now = Date.now();
  const fresh = active.filter((p) => p.verified_at && now - p.verified_at.getTime() <= 30 * day).length;
  const today = catalog.filter((p) => now - p.created_at.getTime() <= day);
  const ending = catalog.filter((p) => p.status === "ending_soon");
  const events = catalog.filter((p) => eventKind(p.data.kind) && p.data.startsAt)
    .sort((a, b) => Date.parse(a.data.startsAt!) - Date.parse(b.data.startsAt!));
  const week = events.filter((p) => Date.parse(p.data.startsAt!) < now + 7 * day);
  const featured = ["docker-sponsored-oss", "aws-activate", "groqcloud-free"];
  const latest = today.filter((p) => !eventKind(p.data.kind));
  const cards = (latest.length ? latest : catalog.filter((p) => !eventKind(p.data.kind))).sort((a, b) => {
    const order = (slug: string) => featured.includes(slug) ? featured.indexOf(slug) : featured.length;
    return order(a.slug) - order(b.slug);
  }).slice(0, 6);
  return <Localized><div className="wrap home">
    <section className="hero">
      <div className="hero-copy">
        <span className="hero-label"><Radio size={17} aria-hidden/> 开发者机会一站追踪</span>
        <h1>开发者福利<span>雷达</span></h1>
        <p>发现开源计划、AI 额度、云 Credits 和开发者活动。<br className="hero-break"/>每条福利都有官方来源和核验记录。</p>
        <form className="hero-search" action="/perks">
          <Search size={19} aria-hidden/><input name="q" aria-label="搜索福利" placeholder="试试 “AI API” 或 “开源”"/>
          <button type="submit" className="button primary">搜索<ArrowRight size={15} aria-hidden/></button>
        </form>
      </div>
      <div className="radar-art" aria-hidden="true">
        <div className="radar-orbit"><div className="radar-sweep"/><div className="radar-cross"/><i/><b/><span/><em/></div>
      </div>
      <div className="hero-stats">
        <span><strong>{active.length}</strong> 可领取福利</span>
        <span><CircleCheck size={16} aria-hidden/><strong>{active.length ? `${Math.round(fresh / active.length * 100)}%` : "—"}</strong> 近 30 天已核验</span>
        <span><strong>{today.length}</strong> 24 小时内新增</span>
        <span><Clock3 size={16} aria-hidden/><strong>{ending.length}</strong> 即将截止</span>
      </div>
    </section>
    <div className="quick-filters" aria-label="快捷筛选">
      {quickFilters.map(({ icon: Icon, label, href }) => <Link key={href} href={href}><Icon size={16} aria-hidden />{label}<ArrowUpRight size={13} aria-hidden /></Link>)}
    </div>
    <div className="home-grid">
      <section>
        <SectionHead title={latest.length ? "最近新增" : "福利库精选"} href="/perks" link="浏览福利库"/>
        {cards.length ? <div className="cards">{cards.map((p) => <PerkCard key={p.slug} perk={p}/>)}</div> : <Empty>暂无已发布福利。</Empty>}
      </section>
      <aside className="home-side">
        <section className="side-panel"><SectionHead title="即将截止" icon="clock" href="/perks?status=ending_soon"/>
          {ending.length ? <div className="side-list">{ending.slice(0, 4).map((p) => <Link key={p.slug} href={`/p/${p.slug}`}><span><strong>{p.data.title}</strong><small>{since(p.verified_at)}</small></span>
            <mark>{Math.max(1, Math.ceil((Date.parse(p.data.deadline ?? p.data.endsAt ?? p.data.startsAt!) - now) / day))} 天</mark></Link>)}</div> :
            <Empty>未来 7 天暂无截止福利。</Empty>}
        </section>
        <section className="side-panel"><SectionHead title={week.length ? "本周活动" : "近期活动"} icon="calendar" href="/events" link="日历"/>
          <EventList events={(week.length ? week : events).slice(0, 3)}/>
        </section>
        <section className="side-panel"><SectionHead title="最近失效" icon="activity" href="/perks?status=expired"/>
          {expired.length ? <div className="side-list">{expired.slice(0, 3).map((p) =>
            <Link key={p.slug} href={`/p/${p.slug}`}><span><strong>{p.data.title}</strong><small>{p.reason}</small></span><ArrowUpRight size={14} aria-hidden/></Link>)}</div> :
            <div className="side-note">近期暂无已失效的条目。</div>}
        </section>
        <Link href="/events" className="mobile-calendar"><CalendarDays size={17} aria-hidden/>查看活动日历</Link>
      </aside>
    </div>
  </div></Localized>;
}
