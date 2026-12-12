import { Localized } from "@/components/localized";
import Link from "next/link";
import { adminEnabled, isAdmin } from "@/lib/identity";
import { sql } from "@/lib/db";
import { displayKinds, displayStatuses, sourceTypes, type Perk } from "@/lib/model";
import type { Candidate, Proposal, Source } from "@/lib/workflow";
import { Empty, moment } from "@/components/ui";
import { adminLogin, adminLogout, confirmEvidence, deleteCollection, disableSource, generateEnglishTranslation, reviewCandidate, reviewProposal, reviewProposalField, saveCollection, saveEnglishTranslation, saveSource } from "./actions";
import { AdminReviewShortcuts } from "@/components/admin-review-shortcuts";
import { attachEnglishTranslations, attachEvidenceVerification } from "@/lib/catalog";
import { currentEnglishTranslation, translationSourceHash } from "@/lib/translations";
import { catalogQuality } from "@/lib/catalog-quality";
import { reviewFingerprint } from "@/lib/catalog-review";

export const dynamic = "force-dynamic";
import { localizedMetadata } from "@/lib/page-metadata";
export async function generateMetadata() { return { ...(await localizedMetadata("运营审核台")), robots: { index: false } }; }
const types = { html_watch: "官方页面", rss: "RSS / Atom", ics: "ICS 日历", github_repo: "GitHub Markdown 清单" };
const stageNames: Record<string, string> = { fetch: "抓取", parse: "解析", filter: "筛选", snapshot: "快照", deduplicate: "去重", extract: "字段抽取", normalize: "归一化", review_queue: "审核队列" };
const outcomeNames: Record<string, string> = { success: "成功", failure: "失败", skipped: "跳过", no_change: "无更新" };
const messages: Record<string, string> = {
  "review-stale": "条目或证据已更新，请重新核对。",
  "review-incomplete": "字段或原文证据不完整，无法确认核验。",
  "review-pending": "请先在“变更与失效”处理此条目的待审提议。",
  "review-saved": "已记录本次人工核验。",
  saved: "保存成功。", invalid: "请求无效，请检查字段。", login: "密码有误。", limited: "尝试过于频繁，请稍后再试。",
  stale: "这条记录已更新。请刷新并核对当前版本，旧提议可以忽略。",
  duplicate: "发布地址或官方链接已存在。填入已有条目的 URL 短名后选择合并。",
  reason: "请填写驳回原因。", json: "JSON 格式有误。",
  "unsafe-link": "发现未信任的外部链接。请使用同域链接，或将经过核验的域名加入 ALLOWED_EXTERNAL_DOMAINS。",
  "collection-items": "合集中的福利短名必须全部存在。",
  "translation-not-configured": "请配置 ANTHROPIC_API_KEY 和 ANTHROPIC_MODEL 后生成机器翻译。",
  "translation-generated": "机器翻译已生成，请核对并编辑后标记为人工审核。",
  "translation-reviewed": "英文翻译已保存并标记为人工审核。",
  "translation-invalid": "英文翻译字段无效，请检查标题、摘要、资格和步骤。",
  "translation-invalid-response": "翻译服务返回内容无法验证。",
  "translation-failed": "翻译服务暂时不可用。",
  "translation-stale": "原文或译文已更新，请刷新后重新核对。",
  "translation-reviewed-protected": "当前人工审核译文不会被机器生成覆盖，请直接编辑。",
};

function EvidenceSnapshot({ body, evidence }: { body: string; evidence: Array<{ field: string; quote: string }> }) {
  const visible = body.slice(0, 18000);
  const ranges = evidence.flatMap((item) => {
    const quote = item.quote.trim();
    if (!quote) return [];
    const start = visible.toLocaleLowerCase().indexOf(quote.toLocaleLowerCase());
    return start < 0 ? [] : [{ start, end: start + quote.length, field: item.field }];
  }).sort((a, b) => a.start - b.start || b.end - a.end);
  const segments: React.ReactNode[] = [];
  let cursor = 0;
  for (const [index, range] of ranges.entries()) {
    if (range.start < cursor) continue;
    if (range.start > cursor) segments.push(visible.slice(cursor, range.start));
    segments.push(<mark key={`${range.start}-${index}`} title={`原文证据：${range.field}`}>{visible.slice(range.start, range.end)}</mark>);
    cursor = range.end;
  }
  segments.push(visible.slice(cursor));
  return <pre className="snapshot">{segments}</pre>;
}

function SourceForm({ source }: { source?: Source }) {
  return <Localized><form className="stacked-form" action={saveSource}>
    <div className="field-pair"><label>来源 ID<input name="id" required defaultValue={source?.id} readOnly={Boolean(source)}/></label>
      <label>显示名称<input name="name" required defaultValue={source?.name}/></label></div>
    <label>来源链接<input type="url" name="url" required defaultValue={source?.url}/></label>
    <div className="field-pair"><label>抓取方式<select name="type" defaultValue={source?.type}>{sourceTypes.map((key) =>
      <option key={key} value={key}>{types[key]}</option>)}</select></label>
    <label>预设福利类型<select name="kind" defaultValue={source?.kind ?? ""}><option value="">未指定</option>{Object.entries(displayKinds).map(([key,value]) =>
      <option key={key} value={key}>{value}</option>)}</select></label></div>
    <div className="field-pair"><label>预设厂商<input name="vendor" defaultValue={source?.vendor ?? ""}/></label>
      <label>间隔（分钟）<input name="interval" type="number" min={15} max={43200} defaultValue={source?.interval_minutes ?? 360} required/></label>
      <label>信任度<input name="trust" type="number" min={1} max={5} defaultValue={source?.trust ?? 3} required/></label></div>
    <label className="checkbox"><input name="enabled" type="checkbox" defaultChecked={source?.enabled ?? true}/>启用</label>
    <button className="button primary">保存来源</button>
  </form></Localized>;
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ result?: string; tab?: string; slug?: string }> }) {
  const { result, tab, slug } = await searchParams;
  const proposalSlug = typeof slug === "string" && slug.length <= 100 ? slug : null;
  const notice = result ? messages[result] ?? result : null;
  if (!await isAdmin()) return <Localized><div className="wrap content-page narrow"><div className="page-heading"><h1>运营审核台</h1></div>
    <div className="panel">{adminEnabled() ? <form className="stacked-form" action={adminLogin}>
      <label>审核密码<input type="password" name="password" required autoComplete="current-password"/></label>
      {notice && <p role="alert">{notice}</p>}<button className="button primary">进入审核台</button></form> :
      <p>在本地配置中设置 ADMIN_PASSWORD 和 AUTH_SECRET，重启应用后启用审核台。</p>}</div></div></Localized>;

  const active = ["proposals", "sources", "collections", "translations", "evidence", "audit", "errors"].includes(tab ?? "") ? tab : "candidates";
  const [candidates, proposals, pending, sources, audit, collections, pipelineSummary, pipelineTrend, errors, translationPerks] = await Promise.all([
    sql<(Candidate & { body: string | null })[]>`select c.*, s.body from candidates c left join snapshots s on s.id=c.snapshot_id
      where c.state='pending' order by c.source_id nulls first, c.confidence desc, c.created_at desc limit 30`,
    sql<(Proposal & { title: string; body: string | null; data: Record<string, unknown>; version: number; status: string;
      field_reviews: { field: string; decision: string }[]; signal_reports: { kind: string; reason: string | null; weight: number; created_at: Date }[];
      check_reports: { result: string; detail: string | null; created_at: Date }[] })[]>
      `select q.*, p.data->>'title' as title, p.data, p.version, p.status, s.body,
        coalesce((select json_agg(json_build_object('field',r.field,'decision',r.decision)) from proposal_field_reviews r where r.proposal_id=q.id),'[]'::json) as field_reviews,
        coalesce((select json_agg(json_build_object('kind',g.kind,'reason',g.reason,'weight',g.weight,'created_at',g.created_at)
          order by g.created_at desc) from (select * from signals where slug=q.slug order by created_at desc limit 20) g),'[]'::json) as signal_reports,
        coalesce((select json_agg(json_build_object('result',c.result,'detail',c.detail,'created_at',c.created_at)
          order by c.created_at desc) from (select * from checks where slug=q.slug order by created_at desc limit 20) c),'[]'::json) as check_reports
        from proposals q join perks p using(slug) left join snapshots s on s.id=q.snapshot_id where q.state='pending'
        and ${active === "proposals"} and ${proposalSlug ? sql`q.slug=${proposalSlug}` : sql`true`}
        order by (p.status='suspect') desc, p.reports desc, q.created_at desc, q.id limit 30`,
    sql<{ slug: string; base_version: number }[]>`select slug,base_version from proposals where state='pending'`,
    sql<Source[]>`select * from sources order by name`,
    sql<{ id: string; actor: string; action: string; object_type: string; object_id: string;
      summary: Record<string, unknown>; created_at: Date }[]>`select * from audit_log order by created_at desc limit 100`,
    sql<{ slug: string; title: string; description: string; items: string[]; published: boolean }[]>`select * from perk_collections order by updated_at desc`,
    sql<{ source_id: string | null; pipeline: string; stage: string; attempts: number; successes: number; failures: number;
      skipped: number; no_changes: number; throughput: number; average_ms: number; last_at: Date }[]>`select source_id,pipeline,stage,count(*)::int as attempts,
        count(*) filter (where outcome='success')::int as successes,
        count(*) filter (where outcome='failure')::int as failures,coalesce(sum(item_count),0)::int as throughput,
        count(*) filter (where outcome='skipped')::int as skipped,
        count(*) filter (where outcome='no_change')::int as no_changes,
        coalesce(round(avg(elapsed_ms)),0)::int as average_ms,max(created_at) as last_at from pipeline_metrics
        where created_at>=now()-interval '7 days' group by source_id,pipeline,stage order by source_id nulls first,pipeline,stage`,
    sql<{ day: Date; stage: string; outcome: string; attempts: number; throughput: number }[]>`select date_trunc('day',created_at)::date as day,
        stage,outcome,count(*)::int as attempts,coalesce(sum(item_count),0)::int as throughput from pipeline_metrics
        where created_at>=now()-interval '7 days' group by 1,2,3 order by 1 desc,2,3`,
    sql<{ id: number; request_id: string; app_version: string; category: string; fingerprint: string; created_at: Date }[]>`
      select id,request_id,app_version,category,fingerprint,created_at from frontend_errors order by created_at desc limit 100`,
    sql<Perk[]>`select * from perks where status<>'archived' order by data->>'title'`,
  ]);
  const translatedPerks = await attachEnglishTranslations(translationPerks);
  const evidencePerks = await attachEvidenceVerification(translationPerks);
  const quality = catalogQuality(evidencePerks);
  const evidenceGaps = quality.gaps.sort((a, b) => Number(b.readyForReview) - Number(a.readyForReview));
  const bySlug = new Map(evidencePerks.map((perk) => [perk.slug, perk]));
  const pendingSlugs = new Set(pending.filter((item) => bySlug.get(item.slug)?.version === item.base_version).map((item) => item.slug));
  const states = Object.entries(displayStatuses).filter(([key]) => !["ending_soon", "archived"].includes(key));
  return <Localized><div className="wrap content-page">
    <div className="page-heading"><div><h1>运营审核台</h1><p>核对候选条目和巡检结果后发布。</p></div>
      <form action={adminLogout}><button className="button quiet">退出审核台</button></form></div>
    {notice && <div role="status" className="notice">{notice.startsWith("evidence:")
      ? `关键字段缺少可核验的快照证据：${notice.slice("evidence:".length)}。补充对应原文并保存后才能发布。` : notice}</div>}
      <nav className="tabs" aria-label="审核台导航">{[["candidates", "候选福利", candidates.length], ["proposals", "变更与失效", pending.length], ["sources", "数据源", sources.length], ["collections", "福利合集", collections.length], ["translations", "英文翻译", translatedPerks.length], ["evidence", "来源核验", evidenceGaps.length], ["audit", "审计记录", audit.length], ["errors", "前台错误", errors.length]].map(([key, label, count]) =>
      <Link key={key} aria-current={key === active ? "page" : undefined} href={`/admin?tab=${key}`}>{label} <small>{count}</small></Link>)}</nav>
    {active === "evidence" && <section className="admin-list"><div className="panel"><h2>官方来源核验清单</h2>
      <p>近 30 天人工核验达标 <strong>{quality.verified} / {quality.target}</strong> · 资料齐全待复核 <strong>{quality.readyForReview}</strong></p>
      <p>请打开官方资料，逐项核对权益、资格和适用日期。条款有变化时请先处理变更提议。</p></div>
      {!evidenceGaps.length && <Empty>所有条目均满足当前字段、证据和审核时效要求。</Empty>}
      {evidenceGaps.map((gap) => {
        const perk = bySlug.get(gap.slug)!;
        const { data } = perk;
        return <article className="panel" key={gap.slug}>
        <h3><Link href={`/p/${gap.slug}`}><span translate="no">{gap.title}</span></Link></h3>
        <p>缺失或过期：{[
          ...gap.missingFields.map((field) => `字段 ${field}`), ...gap.missingEvidence.map((field) => `证据 ${field}`),
          ...(gap.missingHumanReview ? ["人工审核记录"] : []), ...(gap.stale ? ["30 天内人工核验"] : []),
        ].map((label, index) => <span key={label}>{index > 0 && " · "}{label}</span>)}</p>
        <a href={data.officialUrl} target="_blank" rel="noopener noreferrer">查看官方资料</a>
        {pendingSlugs.has(gap.slug) ? <p><Link href={`/admin?tab=proposals&slug=${encodeURIComponent(gap.slug)}`}>查看待审提议</Link></p>
          : gap.readyForReview && <details><summary>核对条款与原文</summary>
          <p translate="no">{data.summary}</p>
          <dl>
            <div><dt>权益</dt><dd translate="no">{data.value ?? `USD ${data.valueUsd}`}</dd></div>
            <div><dt>资格</dt><dd translate="no">{data.eligibility}</dd></div>
            {(["opensAt", "deadline", "startsAt", "endsAt"] as const).map((key) => data[key] &&
              <div key={key}><dt>{key}</dt><dd>{data[key]}</dd></div>)}
          </dl>
          {data.evidence.map((proof, index) => proof.snapshot && <blockquote key={index} translate="no">
            <a href={proof.url} target="_blank" rel="noopener noreferrer">{proof.field} · #{proof.snapshot}</a> {proof.quote}
          </blockquote>)}
          <form action={confirmEvidence.bind(null, perk.slug, reviewFingerprint(perk))} className="stacked-form">
            <label className="checkbox"><input type="checkbox" name="confirmed" value="yes" required/>我已核对官方条款，确认以上信息准确。</label>
            <button className="button primary">确认人工核验</button>
          </form>
        </details>}</article>; })}
    </section>}
    {active === "candidates" && <div className="admin-list"><AdminReviewShortcuts />
      {!candidates.length && <Empty>暂时没有待审核的候选。</Empty>}
      {candidates.map((c) => {
        const template = { title: c.title ?? "", vendor: "", kind: "program", summary: "", audiences: ["everyone"], region: "unknown",
          officialUrl: c.url, applyUrl: c.url, steps: [], tags: [], evidence: [{ field: "official", quote: "", url: c.url }], ...c.extracted };
        return <details className="panel review-card" tabIndex={0} key={c.id}><summary>{c.title || new URL(c.url).hostname}<small>{c.source_id ?? "用户投稿"} · {moment(c.created_at)}</small></summary>
          <div className="review-grid"><div><h3>原始资料</h3><a href={c.url} target="_blank" rel="noopener noreferrer">{c.url}</a>
            {c.notes && <p>{c.notes}</p>}{c.prefill_error && <p>预填失败：{c.prefill_error}</p>}{c.match_slug && <p>疑似重复：<Link href={`/p/${c.match_slug}`}>{c.match_slug}</Link></p>}
            {c.body && <EvidenceSnapshot body={c.body} evidence={c.extracted.evidence ?? []}/>}</div>
          <form action={reviewCandidate.bind(null, c.id)} className="stacked-form">
            <label>福利字段与原文证据<textarea name="payload" rows={15} defaultValue={JSON.stringify(template, null, 2)} spellCheck={false}/></label>
            <div className="field-pair"><label>URL 短名<input name="slug" defaultValue={c.match_slug ?? ""} placeholder="留空从标题生成"/></label>
              <label>状态<select name="status" defaultValue="active">{states.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
            <label>审核说明<input name="note" placeholder="驳回时必填"/></label>
              <div className="button-group"><button className="button primary" data-shortcut="approve" name="decision" value="publish">通过并发布</button>
              <button className="button quiet" name="decision" value="merge">合并更新</button><button className="button quiet" data-shortcut="reject" name="decision" value="reject">驳回</button></div>
          </form></div></details>;
      })}
    </div>}
    {active === "proposals" && <div className="admin-list">
      {proposalSlug && <Link href="/admin?tab=proposals">查看全部待审提议</Link>}
      {!proposals.length && <Empty>暂时没有待复核的变更。</Empty>}
      {proposals.map((q) => {
        const reviewed = new Map(q.field_reviews.map((review) => [review.field, review.decision]));
        const changes = Object.entries(q.patch).filter(([key]) => key !== "evidence");
        if (q.suggested_status) changes.push(["__status__", q.suggested_status]);
        return <details className="panel review-card" tabIndex={0} key={q.id}><summary>{q.title}<small>{q.reason}{!q.key.startsWith("seed-fields:") && <> · 变更置信度 {Math.round(q.confidence * 100)}%</>}</small></summary>
        <div className="review-grid"><div><h3>当前版本与巡检结果</h3><Link href={`/p/${q.slug}`}>查看条目</Link>
          <p>当前版本 {q.version} · 基于版本 {q.base_version}</p>
          {changes.length > 0 && <dl className="diff">{changes.map(([key, value]) => {
            const field = key === "__status__" ? key : key as keyof typeof q.data;
            const decision = reviewed.get(key);
            const oldValue = key === "__status__" ? q.status : q.data[field];
            return <div key={key}><dt>{key === "__status__" ? "status" : key}</dt><dd>{JSON.stringify(oldValue)} → {JSON.stringify(value)}
              {decision ? <strong> · {decision === "accept" ? "已接受" : "已驳回"}</strong> : <span className="button-group">
                <form action={reviewProposalField.bind(null, q.id, field as string, "accept")}><button className="button primary">接受此字段</button></form>
                <form action={reviewProposalField.bind(null, q.id, field as string, "dismiss")}><button className="button quiet">驳回此字段</button></form>
              </span>}</dd></div>;
          })}</dl>}
          {q.key.startsWith("seed-fields:") && q.patch.evidence?.map((proof, index) => <blockquote key={index} translate="no">
            <a href={proof.url} target="_blank" rel="noopener noreferrer">{proof.field} · #{proof.snapshot}</a> {proof.quote}
          </blockquote>)}
          {q.body && <EvidenceSnapshot body={q.body} evidence={q.patch.evidence ?? []}/>}</div>
          <div><h3>近期用户反馈</h3>{q.signal_reports.length ? <ul>{q.signal_reports.map((signal, index) =>
            <li key={`${signal.created_at}-${index}`}>{signal.kind} · {signal.reason ?? "—"} · 权重 {signal.weight} · {moment(signal.created_at)}</li>)}</ul> : <p>暂无用户反馈。</p>}
          {q.check_reports.length > 0 && <><h3>自动巡检记录</h3><ul>{q.check_reports.map((check, index) =>
              <li key={`${check.created_at}-${index}`}>{check.result} · {check.detail ?? "无附加说明"} · {moment(check.created_at)}</li>)}</ul></>}
            <form className="stacked-form" action={reviewProposal.bind(null, q.id)}>
              <label>人工复核状态<select name="status" defaultValue={q.suggested_status ?? (q.status === "ending_soon" ? "active" : q.status === "archived" ? "expired" : q.status)}>
                {states.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
              <label>整条提议复核说明<input name="note"/></label><div className="button-group">
                 <button className="button primary" data-shortcut="approve" name="decision" value="accept" disabled={q.version !== q.base_version || q.field_reviews.length > 0}>接受整条提议</button>
                 <button className="button quiet" data-shortcut="reject" name="decision" value="dismiss">忽略整条提议</button></div>
            </form></div></div></details>;
      })}
    </div>}
    {active === "sources" && <div className="admin-list">
      <section className="panel"><h2>流水线阶段指标（近 7 天）</h2><p>只记录阶段、结果、耗时和条目数量，不保存抓取正文、用户内容或请求凭证。</p>
        {pipelineTrend.length ? <div className="table-scroll"><table><thead><tr><th>日期</th><th>阶段</th><th>结果</th><th>运行次数</th><th>条目数</th></tr></thead>
          <tbody>{pipelineTrend.map((row) => <tr key={`${row.day.toISOString()}-${row.stage}-${row.outcome}`}><td><time dateTime={row.day.toISOString()}>{moment(row.day)}</time></td>
            <td>{stageNames[row.stage] ?? row.stage}</td><td>{outcomeNames[row.outcome] ?? row.outcome}</td><td>{row.attempts}</td><td>{row.throughput}</td></tr>)}</tbody></table></div>
          : <Empty>暂无流水线运行指标。</Empty>}
      </section>
      <section className="panel"><h2>来源健康（近 7 天）</h2><div className="table-scroll"><table><thead><tr><th>来源</th><th>阶段</th><th>运行次数</th><th>成功</th><th>失败</th><th>跳过</th><th>无更新</th><th>吞吐</th><th>平均耗时</th><th>最近运行</th></tr></thead>
        <tbody>{sources.map((source) => {
          const metrics = pipelineSummary.filter((row) => row.source_id === source.id);
          if (!metrics.length) return <tr key={source.id}><td>{source.name}</td><td colSpan={9}>{source.enabled ? "等待首次运行" : "已停用"}</td></tr>;
          return metrics.map((row) => <tr key={`${source.id}-${row.pipeline}-${row.stage}`}>
            <td>{source.name}{source.fail_streak >= 3 && <strong role="status"> · 连续失败 {source.fail_streak} 次</strong>}</td>
            <td>{stageNames[row.stage] ?? row.stage}</td><td>{row.attempts}</td><td>{row.successes}</td><td>{row.failures}</td><td>{row.skipped}</td><td>{row.no_changes}</td>
            <td>{row.throughput}</td><td>{row.average_ms} ms</td>
            <td><time dateTime={row.last_at.toISOString()}>{moment(row.last_at)}</time></td></tr>);
        })}{!sources.length && <tr><td colSpan={10}>尚未配置数据源。</td></tr>}</tbody></table></div>
      </section>
      <details className="panel"><summary>添加来源</summary><SourceForm/></details>
      {sources.map((source) => <details className="panel" key={source.id}><summary>{source.name}<small>{source.fail_streak >= 3 ? `异常 · 连续失败 ${source.fail_streak} 次` :
        source.enabled ? source.last_ok_at ? `最近成功 ${moment(source.last_ok_at)}` : "等待抓取" : "已停用"}</small></summary>
        {source.last_error && <p role="status">{source.last_error}</p>}<SourceForm source={source}/>
        {source.enabled && <form action={disableSource.bind(null, source.id)}><button className="button quiet">停用来源</button></form>}</details>)}
    </div>}
    {active === "collections" && <div className="admin-list"><details className="panel"><summary>新建福利合集</summary><CollectionForm/></details>
      {collections.map((collection) => <details className="panel" key={collection.slug}><summary>{collection.title}<small>{collection.published ? "已发布" : "草稿"} · {collection.items.length} 项</small></summary>
        <CollectionForm collection={collection}/><form action={deleteCollection.bind(null, collection.slug)}>
          <button className="button quiet" type="submit">删除合集</button></form></details>)}
    </div>}
    {active === "translations" && <div className="admin-list"><section className="panel"><h2>英文机器翻译与复核</h2>
      <p>生成结果会标记为机器翻译；请编辑并核对专有名词、资格条件和步骤，再保存为人工审核。原文更新后旧译文会自动回退原文。</p>
      {!process.env.ANTHROPIC_API_KEY || !process.env.ANTHROPIC_MODEL ? <p>生成机器翻译需要配置 ANTHROPIC_API_KEY 与 ANTHROPIC_MODEL。</p> : null}
      </section>{translatedPerks.map((perk) => {
        const translation = perk.translation;
        const current = currentEnglishTranslation(perk);
        return <details className="panel" key={perk.slug}><summary>{perk.data.title}<small>{translation
          ? `${translation.state === "reviewed" ? "人工审核" : "机器翻译"}${current ? " · 当前译文" : " · 原文已变更，需要更新"}`
          : "缺少英文翻译"}</small></summary>
          <p><strong>中文标题：</strong>{perk.data.title}</p><p><strong>中文摘要：</strong>{perk.data.summary}</p>
          <p><strong>中文资格：</strong>{perk.data.eligibility ?? "—"}</p><ol>{perk.data.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          <form action={generateEnglishTranslation.bind(null, perk.slug)}>
            <input type="hidden" name="sourceHash" value={translationSourceHash(perk.data)}/>
            <input type="hidden" name="translationUpdatedAt" value={translation?.updated_at.toISOString() ?? ""}/>
            <button className="button quiet" disabled={!process.env.ANTHROPIC_API_KEY || !process.env.ANTHROPIC_MODEL || current?.state === "reviewed"}>生成/更新机器翻译</button></form>
          <form className="stacked-form" action={saveEnglishTranslation.bind(null, perk.slug)}>
            <input type="hidden" name="sourceHash" value={translationSourceHash(perk.data)}/>
            <input type="hidden" name="translationUpdatedAt" value={translation?.updated_at.toISOString() ?? ""}/>
            <label>英文标题<input name="title" required maxLength={150} defaultValue={translation?.title ?? ""}/></label>
            <label>英文摘要<textarea name="summary" required maxLength={500} rows={3} defaultValue={translation?.summary ?? ""}/></label>
            <label>英文资格说明<textarea name="eligibility" maxLength={500} rows={3} defaultValue={translation?.eligibility ?? ""}/></label>
            <label>英文步骤（JSON 字符串数组）<textarea name="steps" required rows={5} defaultValue={JSON.stringify(translation?.steps ?? [], null, 2)} spellCheck={false}/></label>
            <button className="button primary" type="submit">保存并标记人工审核</button>
          </form>
        </details>;
      })}</div>}
    {active === "audit" && <div className="panel"><h2>最近 100 条审核操作</h2>{audit.length ? <div className="table-scroll"><table>
      <thead><tr><th>时间</th><th>操作者</th><th>操作</th><th>对象</th><th>摘要</th></tr></thead>
      <tbody>{audit.map((entry) => <tr key={entry.id}><td><time dateTime={entry.created_at.toISOString()}>{moment(entry.created_at)}</time></td>
        <td>{entry.actor}</td><td>{entry.action}</td><td>{entry.object_type}: {entry.object_id}</td>
        <td><code>{JSON.stringify(entry.summary)}</code></td></tr>)}</tbody>
     </table></div> : <Empty>尚无审核操作记录。</Empty>}</div>}
    {active === "errors" && <div className="panel"><h2>最近 100 条前台错误</h2><p>仅包含请求编号、构建版本、错误类别和不可逆指纹；事件 30 天后自动清理。</p>{errors.length ? <div className="table-scroll"><table>
      <thead><tr><th>时间</th><th>请求编号</th><th>构建版本</th><th>错误类别</th><th>指纹</th></tr></thead>
      <tbody>{errors.map((entry) => <tr key={entry.id}><td><time dateTime={entry.created_at.toISOString()}>{moment(entry.created_at)}</time></td>
        <td><code>{entry.request_id}</code></td><td>{entry.app_version}</td><td>{entry.category}</td><td><code>{entry.fingerprint}</code></td></tr>)}</tbody>
    </table></div> : <Empty>尚无前台错误；请确认监控开关已启用。</Empty>}</div>}
  </div></Localized>;
}

function CollectionForm({ collection }: { collection?: { slug: string; title: string; description: string; items: string[]; published: boolean } }) {
  return <Localized><form className="stacked-form" action={saveCollection}>
    <div className="field-pair"><label>短名<input name="slug" required maxLength={100} defaultValue={collection?.slug}/></label>
      <label>名称<input name="title" required maxLength={120} defaultValue={collection?.title}/></label></div>
    <label>合集说明<textarea name="description" required maxLength={1000} rows={3} defaultValue={collection?.description}/></label>
    <label>福利短名（每行一项，顺序即展示顺序，最多 50 项）<textarea name="items" required rows={8} defaultValue={collection?.items.join("\n")}/></label>
    <label className="checkbox"><input type="checkbox" name="published" defaultChecked={collection?.published ?? false}/>公开发布</label>
    <button className="button primary" type="submit">保存合集</button>
  </form></Localized>;
}
