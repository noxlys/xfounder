import { Localized } from "@/components/localized";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Bookmark, CalendarDays, ChevronDown, CircleCheck, Clock3, ExternalLink, FileText, Flag, Gift, History, ListChecks, PencilLine, Users } from "lucide-react";
import { getPerk, listPerks, alternatives, routeSlug, slugKey, versions } from "@/lib/catalog";
import { benefitHref, benefitOrigin } from "@/lib/benefit-navigation";
import { sql } from "@/lib/db";
import { getIdentity, siteUrl } from "@/lib/identity";
import { closedStatus, displayAudiences, displayKinds, eventKind } from "@/lib/model";
import { canApply, moment, PerkCard, since, StatusBadge, VendorMark } from "@/components/ui";
import { tagName } from "@/lib/tags";
import { bookmark, correctPerk, feedback } from "@/app/actions";
import { getLocale } from "@/lib/locale";
import { localizedPerk } from "@/lib/translations";

export const dynamic = "force-dynamic";
const verification = { human: "人工", auto: "自动巡检", community: "社区确认" };
const evidenceLabels = { official: "官方资料", value: "福利价值", eligibility: "资格", deadline: "截止", status: "状态",
  opensAt: "开放日期", startsAt: "活动开始", endsAt: "活动结束" };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string; feedback?: string; correction?: string; historyPage?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const perk = await getPerk(routeSlug((await params).slug));
  const content = perk && localizedPerk(perk.data, perk.translation, await getLocale());
  return perk && content ? { title: content.title, description: content.summary, alternates: { canonical: `/p/${perk.slug}` } } : {};
}

export default async function Detail({ params, searchParams }: Props) {
  const slug = routeSlug((await params).slug);
  const query = await searchParams;
  const origin = benefitOrigin(query.from);
  const historyLink = (page: number) => benefitHref(slug, origin?.href, { historyPage: String(page) }) + "#history";
  const historyPage = Math.min(1000000, Math.max(1, Number.parseInt(query.historyPage ?? "1", 10) || 1));
  const [perk, catalog, history, identity] = await Promise.all([
    getPerk(slug), listPerks(), versions(slug, historyPage), getIdentity(),
  ]);
  if (!perk) notFound();
  const content = localizedPerk(perk.data, perk.translation, await getLocale());
  const [saved] = identity ? await sql`select claimed,remind from bookmarks where identity=${identity.key} and slug=${slug}` : [];
  const { data, status } = perk;
  const event = eventKind(data.kind);
  const VerificationIcon = perk.verified_at ? CircleCheck : Clock3;
  const vendorUrl = `/vendors/${encodeURIComponent(slugKey(data.vendor))}`;
  const recommendations = alternatives(perk, catalog);
  const fields = [
    ["地区", { cn: "中国大陆可用", global: "全球", limited: "地区受限", unknown: "未核实" }[data.region]],
    ["信用卡", data.card == null ? "未核实" : data.card ? "需要" : "无需"],
    ["申请截止", data.deadline ? moment(data.deadline) : "未公布"],
    ...(event ? [["活动日期", data.startsAt ? moment(data.startsAt) : "待定"], ["活动地点", data.city ?? "线上"]] : []),
  ];
  const structured = event ? {
    "@context": "https://schema.org", "@type": "Event", name: data.title, description: data.summary,
    ...(data.startsAt ? { startDate: data.startsAt } : {}),
    ...(data.endsAt ? { endDate: data.endsAt } : {}),
    url: `${siteUrl()}/p/${slug}`,
    ...(status !== "paused" ? { eventStatus: "https://schema.org/EventScheduled" } : {}),
    ...(data.mode === "online" ? { location: { "@type": "VirtualLocation", url: data.officialUrl } }
      : data.city ? { location: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: data.city } } } : {}),
  } : {
    "@context": "https://schema.org", "@type": "Offer", name: data.title, description: data.summary,
    url: data.officialUrl,
    availability: closedStatus(status) ? "https://schema.org/Discontinued"
      : status === "upcoming" ? "https://schema.org/PreOrder"
        : ["paused", "suspect"].includes(status) ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
    ...(data.deadline && data.evidence.some((item) => item.field === "deadline" && item.snapshot) ? { validThrough: data.deadline } : {}),
  };
  const messages = { saved: "已收到反馈。", limited: "同一条福利每 24 小时可反馈一次。", reason: "请为失效或变更选择原因。" };
  return <Localized><div className="wrap content-page detail-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }}/>
    <div className="breadcrumb">
      {/* Native fragment navigation also moves keyboard focus to the originating item. */}
      <a className="return-link" href={origin ? `${origin.href}#benefit-${slug}` : event ? "/events" : "/perks"}>
        <ArrowLeft size={15} aria-hidden/>{origin?.label ?? (event ? "返回活动" : "返回福利库")}
      </a>
    </div>
    <div className="detail-heading">
      <VendorMark perk={perk}/>
      <div>
        <div className="card-meta"><Link href={vendorUrl} translate="no">{data.vendor}</Link> · {displayKinds[data.kind]}</div>
        <h1 translate="no">{content.title}</h1><p translate="no">{content.summary}</p>
        {content.translationState && <small className="translation-label">{content.translationState === "reviewed" ? "Reviewed translation" : "Machine translated"}</small>}
        <div className="tag-row">{data.tags.map((tag) =>
          <Link key={tag} href={`/perks?tag=${encodeURIComponent(tag)}`}>{tagName(tag)}</Link>)}</div>
      </div>
      <StatusBadge status={status}/>
    </div>
    {(closedStatus(status) || ["suspect", "paused"].includes(status)) && <div className={`notice ${status}`}><StatusBadge status={status}/> {perk.reason}</div>}
    <div className="detail-grid">
      <aside className="detail-aside">
        <div className="panel claim-panel">
          <div className="claim-value">
            <div className="field-title"><Gift size={17} aria-hidden/>福利价值</div>
            <h2>{data.value ?? (data.valueUsd != null ? `USD ${data.valueUsd}` : "以官方页面为准")}</h2>
          </div>
          <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {canApply(perk) && <a className="button primary apply-link" href={data.applyUrl} target="_blank" rel="noopener noreferrer">
            <span>前往官方申请<ExternalLink size={15} aria-hidden/></span>
            <small translate="no">{new URL(data.applyUrl).hostname}</small>
          </a>}
          <div className="button-group"><form action={bookmark.bind(null, slug, "toggle")}><button className="button quiet"><Bookmark size={16} fill={saved ? "currentColor" : "none"} aria-hidden/>{saved ? "取消收藏" : "收藏福利"}</button></form>
            {saved && <><form action={bookmark.bind(null, slug, "claim")}><button className="button quiet">{saved.claimed ? "取消已领取" : "标记已领取"}</button></form>
              <form action={bookmark.bind(null, slug, "remind")}><button className="button quiet" aria-pressed={saved.remind}>{saved.remind ? "关闭截止提醒" : "开启截止提醒"}</button></form></>}</div>
          {event && <Link className="button quiet" href={`/calendar.ics?slug=${encodeURIComponent(slug)}`}><CalendarDays size={16} aria-hidden/>导出活动</Link>}
        </div>
        <div className="panel feedback-panel" id="feedback"><h2><Flag size={17} aria-hidden/>还能用吗？</h2>
          <p><VerificationIcon size={15} aria-hidden/> {since(perk.verified_at)}{perk.verified_by && <> · {verification[perk.verified_by as keyof typeof verification]}</>}</p>
          <p>{perk.confirms} 人确认可用 · {perk.reports} 条问题反馈</p>
          <details open={Boolean(query.feedback)}>
            <summary>反馈领取情况<ChevronDown size={16} aria-hidden/></summary>
            <form action={feedback.bind(null, slug, origin?.href)} className="feedback-form">
              <button className="button quiet" name="type" value="works">刚领到</button>
              <label>失效或变更原因<select name="reason" defaultValue=""><option value="">选择原因</option>
                <option value="closed">活动结束或暂停</option><option value="terms">资格或额度变更</option>
                <option value="region">地区受限</option><option value="link">链接失效</option><option value="other">其他</option></select></label>
              <div className="button-group"><button className="button quiet" name="type" value="broken">已失效</button>
                <button className="button quiet" name="type" value="changed">信息有变</button></div>
            </form>
            {query.feedback && <p role="status">{messages[query.feedback as keyof typeof messages]}</p>}
          </details>
        </div>
      </aside>
      <div className="detail-main">
        <section className="panel claim-guide">
          <h2><Users size={20} aria-hidden/>申请资格</h2>
          <div className="tag-row">{data.audiences.map((audience) =>
            <Link key={audience} href={`/perks?aud=${audience}`}>{displayAudiences[audience]}</Link>)}</div>
          {content.eligibility ? <p translate="no">{content.eligibility}</p> : <p>具体资格与限制请见官方资料。</p>}
          <a href={data.officialUrl} target="_blank" rel="noopener noreferrer">查看官方资料 <ArrowUpRight size={14} aria-hidden/></a>
          {content.steps.length > 0 && <>
            <h2><ListChecks size={20} aria-hidden/>领取步骤</h2>
            <ol>{content.steps.map((step, i) => <li translate="no" key={i}>{step}</li>)}</ol>
          </>}
        </section>
        <section className="panel evidence-panel"><h2><FileText size={19} aria-hidden/>原文证据</h2>
          {data.evidence.map((item, i) => <blockquote key={i}><p translate="no">{item.quote}</p><footer><a href={item.url} target="_blank" rel="noopener noreferrer">{evidenceLabels[item.field]} · {new URL(item.url).hostname} <ArrowUpRight size={13} aria-hidden/></a>
            <small>{item.snapshot ? "已关联官方快照" : "快照证据待补充"}</small></footer></blockquote>)}
        </section>
        <details className="panel" id="correction" open={Boolean(query.correction)}>
          <summary><PencilLine size={17} aria-hidden/>提交内容更正<ChevronDown size={17} aria-hidden/></summary>
          <p>指出需要修正的字段并提供官方来源。建议会进入审核队列，不会直接修改已发布内容。</p>
          <form action={correctPerk.bind(null, slug, origin?.href)} className="stacked-form">
            <label>字段<input name="field" maxLength={40} required placeholder="例如 eligibility 或 deadline"/></label>
            <label>建议内容<textarea name="value" maxLength={1000} required rows={3}/></label>
            <label>官方来源链接<input name="source" type="url" required defaultValue={data.officialUrl}/></label>
            <label className="honeypot" aria-hidden="true">留空<input name="address" tabIndex={-1} autoComplete="off"/></label>
            {query.correction && <p role="status">{{sent:"更正建议已进入人工审核队列。",limited:"提交过于频繁，请稍后再试。",invalid:"请检查字段内容和官方来源链接。"}[query.correction] ?? ""}</p>}
            <button className="button quiet" type="submit">提交更正建议</button>
          </form>
        </details>
        <section className="panel" id="history"><h2><History size={18} aria-hidden/>变更历史</h2>
          <ul className="timeline">{history.map((entry) => <li key={entry.version}><time dateTime={entry.created_at.toISOString()}>{moment(entry.created_at)}</time>
            <span><strong>{entry.reason}</strong><small>版本 {entry.version} · {entry.actor === "system" ? "系统" : entry.actor === "seed" ? "目录导入" : "人工审核"}</small>
              <StatusBadge status={entry.status}/>
              {Object.keys(entry.diff).length > 0 && <details><summary>字段变化</summary><dl className="diff">{Object.entries(entry.diff).map(([field, change]) =>
                <div key={field}><dt>{evidenceLabels[field as keyof typeof evidenceLabels] ?? field}</dt>
                  <dd>{JSON.stringify(change.from)} → {JSON.stringify(change.to)}</dd></div>)}</dl></details>}
              {entry.data.evidence.length > 0 && <details><summary>此版本的官方证据（{entry.data.evidence.length}）</summary><ul>
                {entry.data.evidence.map((evidence, index) => <li key={`${evidence.field}-${index}`}><strong>{evidenceLabels[evidence.field]}</strong>
                  <blockquote>{evidence.quote}</blockquote><a href={evidence.url} target="_blank" rel="noopener noreferrer">查看来源<span className="sr-only">（新窗口）</span></a>
                </li>)}</ul></details>}
            </span></li>)}</ul>
          {(historyPage > 1 || history.length === 100) && <nav className="button-group" aria-label="历史分页">
            {historyPage > 1 && <Link className="button quiet" href={historyLink(historyPage - 1)}>较新的记录</Link>}
            {history.length === 100 && <Link className="button quiet" href={historyLink(historyPage + 1)}>更早的记录</Link>}
          </nav>}
        </section>
      </div>
    </div>
    {recommendations.length > 0 && <section className="recommendations"><h2>{closedStatus(status) ? "可领取的替代福利" : "相似福利"}</h2><div className="cards">{recommendations.map((p) => <PerkCard perk={p} key={p.slug}/>)}</div></section>}
  </div></Localized>;
}
