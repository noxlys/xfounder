import { Localized } from "@/components/localized";
import Link from "next/link";
import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, CircleCheck, Clock3, Cloud, Code2, Compass,
  Database, Gift, GraduationCap, Radio, Rocket, Rss, Sparkles, TriangleAlert, X,
} from "lucide-react";
import {
  availableStatus, closedStatus, day, displayAudiences, displayKinds, displayStatuses, type Perk, type Status,
} from "@/lib/model";
import { tagName } from "@/lib/tags";
import { getLocale } from "@/lib/locale";
import { localizedPerk } from "@/lib/translations";

export const moment = (date: Date | string) => new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Shanghai",
}).format(new Date(date));
export const shortDate = (date: Date | string) => new Intl.DateTimeFormat("zh-CN", {
  month: "numeric", day: "numeric", timeZone: "Asia/Shanghai",
}).format(new Date(date));
export const since = (date: Date | null) => {
  if (!date) return "待核验";
  const elapsed = Math.max(0, Math.floor((Date.now() - date.getTime()) / day));
  return elapsed === 0 ? "今天核验" : `${elapsed} 天前核验`;
};

const stateIcon = {
  active: CircleCheck, upcoming: Clock3, ending_soon: Clock3, suspect: TriangleAlert,
  paused: Activity, expired: X, archived: X,
};

export function StatusBadge({ status }: { status: Status }) {
  const Icon = stateIcon[status];
  return <Localized><span className={`status ${status}`}><Icon size={13} aria-hidden />{displayStatuses[status]}</span></Localized>;
}

export function VendorMark({ perk }: { perk: Perk }) {
  const kind = perk.data.kind;
  const domain = new URL(perk.data.officialUrl).hostname;
  const icon = domain.includes("github") ? Code2 : perk.data.tags.includes("database") ? Database
    : perk.data.tags.includes("ai") ? Sparkles : perk.data.tags.includes("cloud") ? Cloud
    : kind === "hackathon" || kind === "meetup" ? CalendarDays : Gift;
  const Icon = icon;
  const colors: Record<string, string> = { GitHub: "ink", Cloudflare: "orange", AWS: "amber", Docker: "blue",
    Supabase: "green", Groq: "purple", Vercel: "ink", Microsoft: "blue" };
  return <span className={`vendor-mark ${colors[perk.data.vendor] ?? "red"}`} aria-hidden><Icon size={20}/></span>;
}

export async function PerkCard({ perk }: { perk: Perk }) {
  const { data, status } = perk;
  const content = localizedPerk(data, perk.translation, await getLocale());
  return <Localized><article className={`perk-card ${closedStatus(status) ? "closed" : ""}`}>
    <div className="card-head"><VendorMark perk={perk}/><StatusBadge status={status}/></div>
    <div className="card-content">
      <div className="card-meta"><Link href={`/vendors/${encodeURIComponent(data.vendor.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 100))}`}><span translate="no">{data.vendor}</span></Link><span>·</span>{displayKinds[data.kind]}</div>
      <h3><Link className="card-link" href={`/p/${perk.slug}`}><span translate="no">{content.title}</span><ArrowUpRight size={15} aria-hidden /></Link></h3>
      <p className="card-description" translate="no">{content.summary}</p>
      {content.translationState && <small className="translation-label">{content.translationState === "machine" ? "Machine translated" : "Reviewed translation"}</small>}
      {data.value && <p className="perk-value" translate="no">{data.value}</p>}
      <div className="card-tags">{data.tags.filter((tag) => !["free-tier", "credits"].includes(tag)).slice(0, 3).map((tag) =>
        <Link key={tag} href={`/perks?tag=${encodeURIComponent(tag)}`}>{tagName(tag)}</Link>)}</div>
    </div>
    <div className="card-foot">
      <span><CircleCheck size={13} aria-hidden /> {since(perk.verified_at)}</span>
      <span>{displayAudiences[data.audiences[0]]}</span>
    </div>
  </article></Localized>;
}

export function SectionHead({ title, href, link, icon }: { title: string; href?: string; link?: string; icon?: "radar" | "calendar" | "clock" | "activity" }) {
  const Icon = { radar: Radio, calendar: CalendarDays, clock: Clock3, activity: Activity }[icon ?? "radar"];
  return <Localized><div className="section-head">
    <h2><Icon size={18} aria-hidden />{title}</h2>
    {href && <Link href={href}>{link ?? "查看全部"}<ArrowRight size={14} aria-hidden /></Link>}
  </div></Localized>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <Localized><div className="empty"><Compass size={22} aria-hidden />{children}</div></Localized>;
}

export const quickFilters = [
  { icon: Code2, label: "开源维护者", href: "/perks?aud=oss_maintainer" },
  { icon: GraduationCap, label: "学生", href: "/perks?aud=student" },
  { icon: Rocket, label: "创业团队", href: "/perks?aud=startup" },
  { icon: Sparkles, label: "AI 额度", href: "/perks?tag=ai" },
  { icon: CalendarDays, label: "找黑客松", href: "/events?kind=hackathon" },
];

export async function EventList({ events }: { events: Perk[] }) {
  const locale = await getLocale();
  if (!events.length) return <Empty>当前没有符合条件的活动。</Empty>;
  return <Localized><div className="event-list">{events.map((event) => <Link key={event.slug} href={`/p/${event.slug}`} className="event-row">
    <span className="event-date">{event.data.startsAt ? shortDate(event.data.startsAt) : "待定"}</span>
      <span className="event-name"><strong translate="no">{localizedPerk(event.data, event.translation, locale).title}</strong>
      <small><span translate="no">{event.data.city ?? (event.data.mode === "online" ? "线上" : event.data.vendor)}</span>{event.data.value ? ` · ${event.data.value}` : ""}</small></span>
    <StatusBadge status={event.status}/>
  </Link>)}</div></Localized>;
}
export function FeedLink({ href, label = "RSS" }: { href: string; label?: string }) {
  return <Localized><Link className="button quiet" href={href}><Rss size={15} aria-hidden />{label}</Link></Localized>;
}
export function canApply(perk: Perk) {
  return availableStatus(perk.status) || perk.status === "suspect";
}
