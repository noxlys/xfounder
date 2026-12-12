import { vendorLogo } from "@/lib/vendor-logo";
import { cache } from "react";
import Image from "next/image";
import { bookmark } from "@/app/actions";
import { CardBookmark } from "./card-bookmark";
import { getIdentity } from "@/lib/identity";
import { sql } from "@/lib/db";
import { queryString, slugKey } from "@/lib/catalog";
import { benefitHref } from "@/lib/benefit-navigation";
import { Localized } from "@/components/localized";
import Link from "next/link";
import {
  Activity, ArrowRight, CalendarDays, CircleCheck, Clock3, Cloud, Code2, Compass,
  Database, Gift, Radio, Rss, Sparkles, TriangleAlert, X,
} from "lucide-react";
import {
  availableStatus, closedStatus, day, displayAudiences, displayKinds, displayStatuses, type Filters, type Perk, type Status,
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

export function VendorMark({ perk, monogram = false }: { perk: Perk; monogram?: boolean }) {
  const { vendor, kind, tags } = perk.data;
  const logo = vendorLogo(vendor);
  if (logo) return <span className="vendor-mark logo" aria-hidden>
    <Image src={logo} width={42} height={42} alt="" unoptimized/>
  </span>;
  if (monogram) {
    const palette = ["blue", "green", "orange", "purple", "red"];
    const first = Array.from(vendor.trim())[0] ?? "?";
    return <span className={`vendor-mark vendor-monogram ${palette[first.charCodeAt(0) % palette.length]}`} aria-hidden>{first.toUpperCase()}</span>;
  }
  const [Icon, tone] = tags.includes("database") ? [Database, "green"] as const
    : tags.includes("ai") ? [Sparkles, "purple"] as const : tags.includes("cloud") ? [Cloud, "blue"] as const
    : tags.includes("devtool") ? [Code2, "orange"] as const
    : kind === "hackathon" || kind === "meetup" ? [CalendarDays, "orange"] as const : [Gift, "red"] as const;
  return <span className={`vendor-mark ${tone}`} aria-hidden><Icon size={23}/></span>;
}

const savedPerks = cache(async () => {
  const identity = await getIdentity();
  if (!identity) return new Set<string>();
  const rows = await sql<{ slug: string }[]>`select slug from bookmarks where identity=${identity.key}`;
  return new Set(rows.map((row) => row.slug));
});

export async function PerkCard({ perk, from, filters }: { perk: Perk; from?: string; filters?: Filters }) {
  const filterLink = (key: string, value: string) => "/perks" + queryString({ ...filters, [key]: value, page: undefined });
  const { data, status, slug } = perk;
  const [locale, saved] = await Promise.all([getLocale(), savedPerks()]);
  const content = localizedPerk(data, perk.translation, locale);
  const isSaved = saved.has(slug);
  const action = locale === "en" ? (isSaved ? "Remove bookmark" : "Bookmark") : (isSaved ? "取消收藏" : "收藏");
  return <Localized><article tabIndex={-1} id={`benefit-${slug}`} className={`perk-card ${closedStatus(status) ? "closed" : ""}`}>
    <div className="card-head">
      <Link className="card-vendor" href={`/vendors/${encodeURIComponent(slugKey(data.vendor))}`} aria-label={data.vendor}>
        <VendorMark perk={perk}/>
      </Link>
      <h3><Link className="card-link" href={benefitHref(slug, from)}><span translate="no">{content.title}</span></Link></h3>
      <form action={bookmark.bind(null, slug, "toggle")}>
        <CardBookmark saved={isSaved} label={`${action} ${content.title}`}/>
      </form>
      <div className="card-tags">
        <StatusBadge status={status}/>
        <Link href={filterLink("kind", data.kind)}>{displayKinds[data.kind]}</Link>
        {data.tags.filter((tag) => !["free-tier", "credits"].includes(tag) && tagName(tag) !== displayKinds[data.kind]).slice(0, 2).map((tag) =>
          <Link key={tag} href={filterLink("tag", tag)}>{tagName(tag)}</Link>)}
      </div>
    </div>
    <div className="card-copy">
      <p className="card-description" translate="no">{content.summary}</p>
      {content.translationState && <small className="translation-label">{content.translationState === "machine" ? "Machine translated" : "Reviewed translation"}</small>}
    </div>
    <div className="card-foot">
      <span className="perk-value"><Gift size={16} aria-hidden/>{data.value != null ? <span translate="no">{data.value}</span> : <span>{data.valueUsd != null ? `USD ${data.valueUsd}` : displayAudiences[data.audiences[0]]}</span>}</span>
      <small className="card-verified">{perk.verified_at && <CircleCheck size={13} aria-hidden/>}{since(perk.verified_at)}</small>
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
