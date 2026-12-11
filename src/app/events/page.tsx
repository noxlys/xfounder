import { Localized } from "@/components/localized";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Empty, EventList, shortDate } from "@/components/ui";
import { listPerks, queryString, readFilters } from "@/lib/catalog";
import { tagName, tagOptions } from "@/lib/tags";

export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return localizedMetadata("活动日历"); }
const dateKey = (date: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(date);

export default async function Events({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = readFilters(await searchParams);
  const defaultMonth = dateKey(new Date()).slice(0, 7);
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(filters.month ?? "") ? filters.month! : defaultMonth;
  const start = new Date(`${month}-01T00:00:00Z`);
  const offset = (start.getUTCDay() + 6) % 7;
  const adjacent = (difference: number) => new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + difference, 1)).toISOString().slice(0, 7);
  const [events, all] = await Promise.all([listPerks(filters, true), listPerks({}, true)]);
  const cities = [...new Set(all.flatMap((p) => p.data.city ? [p.data.city] : []))];
  const tags = tagOptions(all.flatMap((p) => p.data.tags));
  const view = ["calendar", "city"].includes(filters.view ?? "") ? filters.view : "list";
  const grouped = Object.groupBy(events, (p) => p.data.city ?? "线上");
  return <Localized><div className="wrap content-page">
    <div className="page-heading"><div><h1>开发者活动</h1><p>查找黑客松、线上活动和城市 Meetup。日历使用北京时间。</p></div>
      <a className="button quiet" href={`/calendar.ics${queryString(filters)}`}><CalendarDays size={16} aria-hidden/>导出日历</a></div>
    <form className="event-filters" action="/events">
      <input type="hidden" name="view" value={view}/><input type="hidden" name="month" value={month}/>
      <label>类型<select name="kind" defaultValue={filters.kind ?? ""}><option value="">全部活动</option><option value="hackathon">黑客松</option><option value="meetup">Meetup</option></select></label>
      <label>城市<select name="city" defaultValue={filters.city ?? ""}><option value="">所有城市</option>{cities.map((city) => <option key={city}>{city}</option>)}</select></label>
      <label>形式<select name="mode" defaultValue={filters.mode ?? ""}><option value="">不限</option><option value="online">线上</option><option value="onsite">线下</option><option value="hybrid">混合</option></select></label>
      <label>主题<select name="tag" defaultValue={filters.tag ?? ""}><option value="">所有主题</option>{tags.map((tag) => <option key={tag} value={tag}>{tagName(tag)} · {tag}</option>)}</select></label>
      <button className="button primary">筛选</button>
    </form>
    <nav className="tabs" aria-label="活动视图">{[["list", "列表"], ["calendar", "日历"], ["city", "城市"]].map(([key, label]) =>
      <Link key={key} aria-current={view === key ? "page" : undefined} href={`/events${queryString({ ...filters, view: key })}`}>{label}</Link>)}</nav>
    {view === "calendar" ? <section className="panel calendar-panel">
      <div className="calendar-heading"><Link href={`/events${queryString({ ...filters, month: adjacent(-1) })}`}>上个月</Link>
        <h2>{month}</h2><Link href={`/events${queryString({ ...filters, month: adjacent(1) })}`}>下个月</Link></div>
      <div className="calendar">{["一", "二", "三", "四", "五", "六", "日"].map((d) => <strong key={d}>周{d}</strong>)}
        {Array.from({ length: 42 }, (_, i) => {
          const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1 + i - offset));
          const key = date.toISOString().slice(0, 10);
          const dayEvents = events.filter((p) => p.data.startsAt && dateKey(new Date(p.data.startsAt)) === key);
          return <div key={key} className={`calendar-day ${key.slice(0, 7) !== month ? "outside" : ""}`}>
            <time dateTime={key}>{date.getUTCDate()}</time>{dayEvents.map((p) => <Link key={p.slug} href={`/p/${p.slug}`}>{p.data.title}</Link>)}</div>;
        })}
      </div>
      <div className="calendar-mobile">{events.filter((p) => p.data.startsAt && dateKey(new Date(p.data.startsAt)).startsWith(month)).map((p) =>
        <Link key={p.slug} href={`/p/${p.slug}`}>{shortDate(p.data.startsAt!)} · {p.data.title}</Link>)}</div>
    </section> : view === "city" ? <div className="city-groups">{Object.entries(grouped).length ? Object.entries(grouped).map(([city, items]) =>
      <section className="panel" key={city}><h2>{city}</h2><EventList events={items ?? []}/></section>) : <Empty>当前没有符合条件的活动。</Empty>}</div>
      : <div className="panel"><EventList events={events}/></div>}
  </div></Localized>;
}
