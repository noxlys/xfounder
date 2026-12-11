import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import ical from "node-ical";
import { sql, type Transaction } from "../src/lib/db";
import { checkInterval, digestPerks, listPerks, publishPerk, readFilters } from "../src/lib/catalog";
import {
  availableStatus, closedStatus, day, effectiveStatus, includesQuote, normalizeText, normalizeUrl,
  publicUrl, type Perk, type PerkData,
} from "../src/lib/model";
import { propose, proposalConfidence, type Candidate, type Snapshot, type Source } from "../src/lib/workflow";
import { sendMail } from "../src/lib/mail";
import { matchesFilters } from "../src/lib/catalog";
import { decryptChannelSecret, deliveryError, sendChannelMessage, type ChannelProvider } from "../src/lib/channels";
import { signedToken, siteUrl } from "../src/lib/identity";
import { crawl, CrawlError, readPage } from "./crawl";
import { extractFields } from "./extract";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const closure = /applications? (?:are (?:now |currently )?closed|have closed)|no longer accepting|registration (?:is )?closed|报名已截止|停止申请|暂停申请|活动已结束|已下线|sold out/i;
const perkWords = /\b(?:free|tokens?|credits?|discount|hackathon|meetup|scholarship|open.source|developer pack|grant)\b|免费|福利|额度|赠送|黑客松|开源|资助/i;
const safeError = (error: unknown) => error instanceof Error ? error.message.slice(0, 240) : "任务执行失败";

async function pipelineMetric(sourceId: string | null, pipeline: string, stage: string,
  outcome: "success" | "failure" | "skipped" | "no_change", startedAt: number, itemCount = 0) {
  await sql`insert into pipeline_metrics (source_id,pipeline,stage,outcome,elapsed_ms,item_count)
    values (${sourceId},${pipeline},${stage},${outcome},${Math.max(0, Date.now() - startedAt)},${itemCount})`
    .catch((error) => console.warn(`Pipeline metric unavailable: ${safeError(error)}`));
}

async function saveSnapshot(url: string, body: string) {
  const [row] = await sql<Snapshot[]>`
    insert into snapshots (url,hash,body) values (${url},${hash(body)},${body})
    on conflict (url,hash) do update set url=excluded.url returning *
  `;
  return row;
}

type RawItem = { key: string; url: string; title: string; text: string; fields?: Partial<PerkData>; proofs?: PerkData["evidence"] };
const plain = (value: string) => readPage(`<p>${value}</p>`).text.slice(0, 15000);
function usable(raw: string, base: string) {
  try {
    const value = publicUrl.safeParse(new URL(raw, base).href);
    return value.success ? normalizeUrl(value.data) : null;
  } catch { return null; }
}
function text(value: unknown): string {
  if (["number", "string"].includes(typeof value)) return String(value);
  if (value && typeof value === "object" && "#text" in value) return text(value["#text"]);
  return "";
}
function items(value: unknown): unknown[] { return Array.isArray(value) ? value : value ? [value] : []; }

function rss(body: string, base: string) {
  const parser = new XMLParser({ ignoreAttributes: false, processEntities: false });
  if (!/<(?:rss|feed|rdf:RDF)[\s>]/i.test(body) || /<!DOCTYPE/i.test(body)) throw new Error("RSS 格式无效");
  const parsed = parser.parse(body);
  return items(parsed.rss?.channel?.item ?? parsed.feed?.entry).flatMap((record) => {
    const entry = record as Record<string, unknown>;
    const link = items(entry.link).find((item) => item && typeof item === "object" && "@_href" in item
      && (!("@_rel" in item) || item["@_rel"] === "alternate"));
    const raw = link && typeof link === "object" && "@_href" in link ? text(link["@_href"]) : text(entry.link);
    const url = raw ? usable(raw.replaceAll("&amp;", "&"), base) : null;
    const title = plain(text(entry.title)).slice(0, 150);
    return url && title ? [{ key: url, url, title, text: title + "\n" + plain(text(entry.description ?? entry.summary ?? entry.content)) }] : [];
  });
}

async function calendar(body: string, base: string) {
  if (!/^\s*BEGIN:VCALENDAR/i.test(body)) throw new Error("ICS 格式无效");
  const entries = await ical.async.parseICS(body);
  const result: RawItem[] = [];
  for (const event of Object.values(entries)) {
    if (event?.type !== "VEVENT" || !event.summary || !event.start || event.recurrenceid || event.rrule) continue;
    const url = typeof event.url === "string" && event.url ? usable(event.url, base) : null;
    if (!url) continue;
    const start = event.start.toISOString();
    const end = event.end && event.end > event.start ? event.end.toISOString() : null;
    if (Date.parse(end ?? start) < Date.now() - 30 * day) continue;
    const title = String(event.summary).slice(0, 150);
    const body = [title, event.description, event.location, `Start: ${start}`, end ? `End: ${end}` : null].filter(Boolean).join("\n").slice(0, 180000);
    const location = typeof event.location === "string" ? event.location : "";
    result.push({
      key: event.uid || url, url, title, text: body,
      fields: { startsAt: start, endsAt: end, mode: /https?:|online|线上/i.test(location) ? "online" : null },
      proofs: [
        { field: "startsAt", quote: `Start: ${start}`, url },
        ...(end ? [{ field: "endsAt" as const, quote: `End: ${end}`, url }] : []),
      ],
    });
  }
  return result;
}

function githubList(body: string, base: string) {
  if (new URL(base).hostname === "api.github.com") {
    const response = JSON.parse(body) as { encoding?: string; content?: string };
    if (response.encoding !== "base64" || typeof response.content !== "string") throw Error("GitHub README 格式无效");
    body = Buffer.from(response.content, "base64").toString("utf8");
  }
  if (!/^#\s/m.test(body)) throw new Error("GitHub 清单正文格式无效");
  return body.split("\n").flatMap((line) => {
    const match = /^\s*[-*]\s+\[([^\]]{2,150})\]\((https:\/\/[^\s)]+)\)/.exec(line);
    if (!match) return [];
    const url = usable(match[2], base);
    if (!url) return [];
    return [{ key: url, url, title: match[1], text: line.trim().slice(0, 2000) }];
  });
}

function draftItem(item: RawItem, snapshot: Snapshot, source?: Source, extracted: Partial<PerkData> = {}) {
  return {
    title: item.title, ...(source?.kind ? { kind: source.kind } : {}),
    ...(source?.vendor ? { vendor: source.vendor } : {}),
    ...item.fields, ...extracted,
    evidence: [
      ...(item.title && includesQuote(snapshot.body, item.title)
        ? [{ field: "official" as const, quote: item.title, url: snapshot.url, snapshot: snapshot.id }] : []),
      ...(item.proofs ?? []).map((proof) => ({ ...proof, snapshot: snapshot.id })),
      ...(extracted.evidence ?? []),
    ],
  };
}

async function missingEvidence(perk: Perk, snapshot: Snapshot) {
  return perk.data.evidence.filter((e) => normalizeUrl(e.url) === normalizeUrl(snapshot.url) && !includesQuote(snapshot.body, e.quote));
}

async function materialChange(perk: Perk, snapshot: Snapshot, previous?: Snapshot) {
  const missing = await missingEvidence(perk, snapshot);
  const closed = snapshot.body.split("\n").find((line) => closure.test(line) && !previous?.body.includes(line));
  const keywords = /(?:\d|quota|credits|eligible|available|免费|额度|资格|截止)/i;
  const priorLines = new Set(previous?.body.split("\n") ?? []);
  const changedLines = previous && snapshot.body.split("\n").filter((line) => !priorLines.has(line) && keywords.test(line));
  if (!missing.length && !closed && !changedLines?.length) return null;
  const evidence = [...perk.data.evidence];
  const patch: Partial<PerkData> = {};
  let suggested = "";
  let extractionSucceeded = false;
  if (closed) {
    suggested = "paused";
    evidence.push({ field: "status", quote: closed.slice(0, 240), url: snapshot.url, snapshot: snapshot.id });
  }
  try {
    const draft = await extractFields(snapshot.body, snapshot.url, snapshot.id);
    extractionSucceeded = true;
    for (const field of ["value", "eligibility", "deadline"] as const) {
      if (!draft[field] || draft[field] === perk.data[field]) continue;
      patch[field] = draft[field];
      const matching = draft.evidence?.find((item) => item.field === field);
      if (matching) evidence.splice(0, evidence.length, ...evidence.filter((item) => item.field !== field), matching);
      if (field === "value" && perk.data.valueUsd != null) patch.valueUsd = null;
    }
  } catch (error) { console.warn(safeError(error)); }
  if (evidence.length !== perk.data.evidence.length || Object.keys(patch).length) patch.evidence = evidence.slice(-20);
  const reason = closed ? "官方页面出现申请停止或结束提示"
    : missing.length ? `原文证据发生变化（${[...new Set(missing.map((e) => e.field))].join("、")}）`
      : "官方页面的额度、资格或日期相关段落有变化";
  const changedFields = Object.keys(patch).filter((field) => field !== "evidence");
  const supportedFields = changedFields.filter((field) => evidence.some((item) => item.field === field && item.snapshot === snapshot.id)).length;
  const confidence = proposalConfidence(extractionSucceeded, supportedFields, Boolean(closed));
  return { reason, status: suggested === "paused" ? "paused" as const : null, patch, confidence };
}

export async function discover(source: Source, fetchPage: typeof crawl = crawl) {
  const fetchStarted = Date.now();
  let response: Awaited<ReturnType<typeof crawl>>;
  try { response = await fetchPage(source.url); }
  catch (error) {
    await pipelineMetric(source.id, "source_discovery", "fetch", "failure", fetchStarted);
    throw error;
  }
  await pipelineMetric(source.id, "source_discovery", "fetch", "success", fetchStarted);
  const parseStarted = Date.now();
  let rows: RawItem[];
  try {
    const page = source.type === "html_watch" ? readPage(response.body) : null;
    if (page && !/html/i.test(response.type)) throw new Error("官方页面响应类型不匹配");
    if (page && page.text.length < 30) throw new Error("官方页面正文不足");
    rows = source.type === "rss" ? rss(response.body, response.url)
      : source.type === "ics" ? await calendar(response.body, response.url)
        : source.type === "github_repo" ? githubList(response.body, response.url)
          : [{ key: normalizeUrl(source.url), url: normalizeUrl(response.url), title: page!.title, text: page!.text }];
    if (source.type === "github_repo" && rows.length === 0) throw new Error("未从清单识别到链接");
    await pipelineMetric(source.id, "source_discovery", "parse", "success", parseStarted, rows.length);
  } catch (error) {
    await pipelineMetric(source.id, "source_discovery", "parse", "failure", parseStarted);
    throw error;
  }
  const inventory = [...new Set(rows.map((item) => item.key))];
  // A watched official URL that already has a published perk is handled by the freshness queue.
  const prior = new Set(source.inventory);
  const isList = source.type === "github_repo";
  const filterStarted = Date.now();
  const viable = rows.filter((item) => source.type === "html_watch" || source.type === "ics" || Boolean(source.kind) || perkWords.test(item.title + " " + item.text));
  await pipelineMetric(source.id, "source_discovery", "filter", "success", filterStarted, viable.length);
  if (rows.length > viable.length) await pipelineMetric(source.id, "source_discovery", "filter", "skipped", filterStarted, rows.length - viable.length);
  const observed = viable.filter((item) => !isList || !prior.has(item.key)).slice(0, source.inventory.length ? 120 : 25);
  const queueStarted = Date.now();
  try {
    const processed = await Promise.all(observed.map((item) => processSourceItem(item, source)));
    let queued = 0;
    await sql.begin(async (tx) => {
      const [current] = await tx`select id from sources where id=${source.id} and lease_token=${source.lease_token} for update`;
      if (!current) return;
      for (const row of processed) {
        if (!row) continue;
        const { item, itemKey, snapshot, extracted, match } = row;
        const confidence = (source.trust / 5) * 0.55 + Math.min(4, extracted.evidence.length) * 0.1;
        const inserted = await tx`insert into candidates (item_key,source_id,url,title,snapshot_id,extracted,confidence,match_slug)
          values (${itemKey},${source.id},${item.url},${item.title},${snapshot.id},${tx.json(extracted)},${confidence},${match ?? null})
          on conflict do nothing returning id`;
        queued += inserted.length;
      }
      if (isList && prior.size && inventory.length >= prior.size * 0.65) {
        const keys = new Set(inventory);
        const gone = [...prior].filter((link) => !keys.has(link));
        for (const perk of gone.length ? await tx<Perk[]>`select * from perks where official_key in ${tx(gone)} for update` : []) {
          await propose(tx, perk, `source-removal:${source.id}:${perk.version}`, `${source.name} 已移除此链接，请核对官方条款`);
          if (!closedStatus(perk.status)) await tx`update perks set next_check_at=now() where slug=${perk.slug}`;
        }
      }
      const tracked = isList && prior.size
        ? inventory.filter((key) => prior.has(key) || observed.some((item) => item.key === key)) : inventory;
      await tx`update sources set last_ok_at=now(),fail_streak=0,last_error=null,inventory=${tx.json(tracked)},
        next_run_at=now()+interval_minutes*interval '1 minute',lease_until=null,lease_token=null where id=${source.id}`;
    });
    const skipped = Math.max(0, rows.length - queued - (rows.length - viable.length));
    await pipelineMetric(source.id, "source_discovery", "review_queue", queued ? "success" : skipped ? "skipped" : "no_change", queueStarted, queued);
  } catch (error) {
    await pipelineMetric(source.id, "source_discovery", "review_queue", "failure", queueStarted);
    throw error;
  }
}

async function processSourceItem(item: RawItem, source: Source) {
  const isList = source.type === "github_repo";
  const snapUrl = source.type === "html_watch" ? item.url : source.type === "ics" || source.type === "rss" || isList ? normalizeUrl(source.url) : item.url;
  const snapshotStarted = Date.now();
  let snapshot: Snapshot;
  try {
    snapshot = await saveSnapshot(snapUrl, item.text);
    await pipelineMetric(source.id, "source_discovery", "snapshot", "success", snapshotStarted, 1);
  } catch (error) {
    await pipelineMetric(source.id, "source_discovery", "snapshot", "failure", snapshotStarted);
    throw error;
  }
  if (item.proofs) item.proofs = item.proofs.map((proof) => ({ ...proof, url: snapUrl }));
  const itemKey = `source:${source.id}:${hash(item.key + (source.type === "html_watch" ? snapshot.hash : ""))}`;
  const dedupeStarted = Date.now();
  let existing: Perk | undefined;
  try {
    const [priorItem] = await sql`select id from candidates where item_key=${itemKey}`;
    [existing] = await sql<Perk[]>`select * from perks
      where official_key in (${item.url}, ${normalizeUrl(source.url)})
      order by (official_key=${item.url}) desc limit 1`;
    if (priorItem || existing && source.type === "html_watch") {
      await pipelineMetric(source.id, "source_discovery", "deduplicate", "skipped", dedupeStarted, 1);
      return null; // Freshness owns already published official pages.
    }
    existing ??= (await sql<Perk[]>`select * from perks where lower(data->>'title') = lower(${item.title}) limit 1`)[0];
    await pipelineMetric(source.id, "source_discovery", "deduplicate", "success", dedupeStarted, 1);
  } catch (error) {
    await pipelineMetric(source.id, "source_discovery", "deduplicate", "failure", dedupeStarted);
    throw error;
  }
  let extracted: Partial<PerkData> = {};
  const extractStarted = Date.now();
  if (source.type === "html_watch" && process.env.ANTHROPIC_API_KEY) {
    try {
      extracted = await extractFields(item.text, snapshot.url, snapshot.id);
      await pipelineMetric(source.id, "source_discovery", "extract", "success", extractStarted, 1);
    } catch (error) {
      await pipelineMetric(source.id, "source_discovery", "extract", "failure", extractStarted);
      console.warn(safeError(error));
    }
  } else await pipelineMetric(source.id, "source_discovery", "extract", "skipped", extractStarted, 1);
  const normalizeStarted = Date.now();
  try {
    const draft = draftItem(item, snapshot, source, extracted);
    await pipelineMetric(source.id, "source_discovery", "normalize", "success", normalizeStarted, 1);
    return { item, itemKey, snapshot, extracted: draft, match: existing?.slug };
  } catch (error) {
    await pipelineMetric(source.id, "source_discovery", "normalize", "failure", normalizeStarted);
    throw error;
  }
}

export async function syncSources() {
  const sources = await sql<Source[]>`select * from sources where enabled and next_run_at<=now()
    and coalesce(lease_until,'-infinity')<now() order by next_run_at limit 4`;
  for (const source of sources) {
    const [job] = await sql<Source[]>`update sources set lease_until=now()+interval '10 minutes', lease_token=gen_random_uuid(),last_run_at=now()
      where id=${source.id} and enabled and next_run_at<=now() and coalesce(lease_until,'-infinity')<now() returning *`;
    if (!job) continue;
    try { await discover(job); }
    catch (error) {
      const message = safeError(error);
      await sql`update sources set fail_streak=fail_streak+1,last_error=${message},
        next_run_at=now()+least(interval_minutes,power(2,least(fail_streak,8))*15)*interval '1 minute',
        lease_token=null,lease_until=null where id=${job.id} and lease_token=${job.lease_token}`;
      console.warn(`Source ${job.id}: ${message}`);
    }
  }
}

export async function prefillSubmissions() {
  const jobs = await sql<(Candidate & { prefill_attempts: number })[]>`
    with due as (select id from candidates where source_id is null and state='pending' and snapshot_id is null
      and prefill_attempts<3 and (prefill_at is null or prefill_at<now()-interval '2 hours')
      order by created_at limit 2 for update skip locked)
    update candidates c set prefill_at=now(),prefill_attempts=prefill_attempts+1 from due where c.id=due.id returning c.*
  `;
  for (const candidate of jobs) {
    try {
      const response = await crawl(candidate.url);
      const url = normalizeUrl(response.url);
      const page = readPage(response.body);
      if (page.text.length < 30) throw Error("投稿页面暂无可抽取的正文");
      const snapshot = await saveSnapshot(url, page.text);
      const item = { key: url, url, title: candidate.title ?? page.title, text: page.text };
      let fields: Partial<PerkData> = {};
      try { fields = await extractFields(page.text, url, snapshot.id); }
      catch (error) { console.warn(safeError(error)); }
      const draft = { officialUrl: url, applyUrl: url, ...draftItem(item, snapshot, undefined, fields) };
      const [match] = await sql<Perk[]>`select * from perks where official_key=${url} or lower(data->>'title')=lower(${item.title}) limit 1`;
      await sql`update candidates set title=${item.title || null},snapshot_id=${snapshot.id},
        extracted=${sql.json(draft)},match_slug=${match?.slug ?? null},prefill_error=null where id=${candidate.id} and state='pending'`;
    } catch (error) {
      await sql`update candidates set prefill_error=${safeError(error)},
        prefill_attempts=case when ${error instanceof CrawlError && error.kind === "blocked"} then 3 else prefill_attempts end where id=${candidate.id}`;
    }
  }
}

export async function applyTimeRules() {
  const rows = await sql<{ slug: string }[]>`select slug from perks where status not in ('expired','archived')
    or (status='expired' and updated_at < now()-interval '90 days')`;
  for (const { slug } of rows) {
    await sql.begin(async (tx) => {
      const [p] = await tx<Perk[]>`select * from perks where slug=${slug} for update`;
      const computed = effectiveStatus(p.data, p.status);
      const status = p.status === "expired" && Date.now() - p.updated_at.getTime() >= 90 * day ? "archived" : computed;
      if (status !== p.status) {
        const reason = status === "archived" ? "失效满 90 天，已归档" : status === "expired"
          ? "官方公布的截止时间已过" : status === "ending_soon" ? "距离截止不足 7 天" : "已到开放日期";
        await publishPerk(tx, { slug, data: p.data, status, reason, actor: "system", existing: p });
      }
      const deadline = p.data.deadline ?? p.data.endsAt;
      if (!deadline || !availableStatus(status)) return;
      const remaining = Date.parse(deadline) - Date.now();
      if (remaining <= 0 || remaining > 3 * day) return;
      const tier = remaining <= day ? 1 : 3;
      await tx`insert into notices (identity,slug,event_key,message)
        select identity,slug,${`deadline:${deadline}:${tier}`},${`${p.data.title} 将在 ${tier} 天内截止`}
        from bookmarks where slug=${slug} and not claimed and remind
        on conflict do nothing`;
    });
  }
}

async function failCheck(tx: Transaction, p: Perk, error: unknown) {
  const signal = error instanceof CrawlError ? error.kind : "transient";
  const elapsed = p.last_failure_at ? Date.now() - p.last_failure_at.getTime() : Infinity;
  const counted = signal === "broken" && elapsed >= day;
  const count = counted ? p.fail_streak + 1 : p.fail_streak;
  if (counted && count >= 3 && !closedStatus(p.status) && p.status !== "suspect") {
    await publishPerk(tx, { slug: p.slug, data: p.data, status: "suspect", reason: "官方链接多次失效，等待复核", actor: "system", existing: p });
    p = (await tx<Perk[]>`select * from perks where slug=${p.slug}`)[0];
    await propose(tx, p, `link:${p.version}`, "官方或领取链接连续 3 次不可达，请核对", { status: "suspect" });
  }
  await tx`insert into checks (slug,result,detail) values (${p.slug},${signal},${safeError(error)})`;
  const retry = counted ? day : signal === "blocked" ? Math.min(day * 3, checkInterval(p.data)) : 4 * 3600000;
  await tx`update perks set fail_streak=${count}, last_failure_at=${counted ? new Date() : p.last_failure_at},
    next_check_at=${new Date(Date.now()+retry)}, lease_token=null,lease_until=null where slug=${p.slug}`;
}

async function checkPerk(job: Perk & { lease_token: string }) {
  let snapshot: Snapshot | null = null;
  let error: unknown;
  let change: Awaited<ReturnType<typeof materialChange>> = null;
  let verified = false;
  const official = normalizeUrl(job.data.officialUrl);
  const apply = normalizeUrl(job.data.applyUrl);
  try {
    const page = await crawl(official);
    const source = new URL(official);
    const destination = new URL(page.url);
    const body = readPage(page.body);
    if ((source.pathname !== "/" && destination.pathname === "/") || /^(?:404\b|page not found|not found|页面不存在)/i.test(body.title)) {
      throw new CrawlError("官方页面可能下线或跳回首页","broken");
    }
    if (body.text.length < 30) throw new CrawlError("正文过短，无法核验");
    if (apply !== official) {
      const application = await crawl(apply);
      const finalUrl = new URL(application.url);
      if (new URL(apply).pathname !== "/" && finalUrl.pathname === "/") throw new CrawlError("申请页跳回首页","broken");
    }
    snapshot = await saveSnapshot(official, body.text);
    const [previous] = job.snapshot_id ? await sql<Snapshot[]>`select * from snapshots where id=${job.snapshot_id}` : [];
    if (previous && body.text.length < previous.body.length * 0.2) throw new CrawlError("官方页面正文长度显著下降","broken");
    if (!previous || snapshot.hash !== previous.hash) change = await materialChange(job, snapshot, previous);
    const relevant = job.data.evidence.filter((e) => normalizeUrl(e.url) === official);
    verified = relevant.length > 0 && relevant.every((e) => includesQuote(body.text,e.quote)) && !change;
  } catch (failure) { error = failure; }

  await sql.begin(async (tx) => {
    const [current] = await tx<Perk[]>`select * from perks where slug=${job.slug} and lease_token=${job.lease_token} for update`;
    if (!current) return;
    if (current.version !== job.version || closedStatus(effectiveStatus(current.data, current.status))) {
      await tx`update perks set lease_token=null,lease_until=null where slug=${job.slug}`;
      return;
    }
    if (error || !snapshot) return failCheck(tx, current, error ?? Error("没有新快照"));
    if (change) await propose(tx, current, `content:${current.version}:${snapshot.hash}`, change.reason, {
      status: change.status, patch: change.patch, snapshot: snapshot.id, confidence: change.confidence,
    });
    const [pending] = await tx`select id from proposals where slug=${job.slug} and state='pending' and base_version=${current.version} limit 1`;
    const stable = !change && current.snapshot_id === snapshot.id ? current.stable_count + 1 : 0;
    const refresh = verified && !pending && current.status !== "suspect";
    await tx`insert into checks (slug,result,detail,snapshot_id)
      values (${job.slug},${change ? "changed" : "ok"},${change?.reason ?? null},${snapshot.id})`;
    const next = new Date(Date.now()+checkInterval(current.data,stable,current.confirms+current.reports));
    await tx`update perks set snapshot_id=${snapshot.id},stable_count=${stable},fail_streak=0,last_failure_at=null,
      next_check_at=${next},lease_token=null,lease_until=null,
      verified_at=case when ${refresh} then now() else verified_at end,
      verified_by=case when ${refresh} then 'auto' else verified_by end where slug=${job.slug}`;
  });
}

export async function freshnessChecks() {
  const queue = await sql<{ slug: string }[]>`select slug from perks where next_check_at<=now()
    and status not in ('expired','archived') and coalesce(lease_until,'-infinity')<now()
    order by (status='suspect') desc,
      (coalesce((data->>'deadline')::timestamptz, 'infinity') < now()+interval '7 days') desc,
      (data->>'kind'='promo') desc, confirms+reports desc, next_check_at limit 8`;
  for (const { slug } of queue) {
    const [job] = await sql<(Perk & { lease_token: string })[]>`update perks
      set lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
      where slug=${slug} and next_check_at<=now() and coalesce(lease_until,'-infinity')<now()
        and status not in ('expired','archived') returning *`;
    if (job) await checkPerk(job);
  }
}

export async function weeklyDigests() {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || (process.env.AUTH_SECRET?.length ?? 0) < 32) return;
  const rows = await sql<{ id: string; email: string; filters: Record<string,string>; last_sent_at: Date | null }[]>`
    select id,email,filters,last_sent_at from subscriptions where confirmed_at<now()-interval '1 day'
    and (last_sent_at is null or last_sent_at<now()-interval '7 days') order by last_sent_at nulls first limit 25
  `;
  for (const row of rows) {
    await sql.begin(async (tx) => {
      const [current] = await tx`select id from subscriptions where id=${row.id}
        and confirmed_at is not null and (last_sent_at is null or last_sent_at<now()-interval '7 days') for update skip locked`;
      if (!current) return;
      const items = digestPerks(await listPerks(readFilters(row.filters)), row.last_sent_at);
      if (items.length) {
        const unsubscribe = `${siteUrl()}/api/subscriptions?id=${row.id}&action=unsubscribe&token=${signedToken(row.id,"unsubscribe")}`;
        const summary = items.map((p) => `${p.data.title}\n${siteUrl()}/p/${encodeURIComponent(p.slug)}`).join("\n\n");
        await sendMail(row.email,"xFounder 开发者福利周报",`${summary}\n\n退订：${unsubscribe}`,`weekly-${row.id}-${row.last_sent_at?.getTime() ?? "first"}`);
      }
      await tx`update subscriptions set last_sent_at=now() where id=${row.id}`;
    }).catch((error) => console.warn(safeError(error)));
  }
}

export async function cleanupFrontendErrors() {
  if (process.env.ERROR_MONITORING_ENABLED !== "true") return;
  await sql`with expired as (
    select ctid from frontend_errors where created_at < now()-interval '30 days' limit 1000
  ) delete from frontend_errors where ctid in (select ctid from expired)`;
}

export async function syncSearchIndex() {
  if (process.env.SEARCH_PROVIDER !== "meilisearch" || !process.env.MEILI_URL) return;
  const { syncSearchDocument } = await import("../src/lib/search");
  await sql.begin(async (tx) => {
    // Serialize index writes so an older task cannot overwrite a newer published document.
    const [lock] = await tx<{ locked: boolean }[]>`select pg_try_advisory_xact_lock(978316) as locked`;
    if (!lock.locked) return;
    const jobs = await tx<{ id: number; slug: string; attempts: number }[]>`select id,slug,attempts from search_outbox
      where processed_at is null and next_attempt_at<=now() order by id limit 20 for update skip locked`;
    for (const job of jobs) {
      try {
        const [perk] = await tx<Perk[]>`select * from perks where slug=${job.slug}`;
        if (!perk) throw Error("Search document source missing");
        await syncSearchDocument(perk);
        await tx`update search_outbox set processed_at=now(),last_error=null where id=${job.id}`;
      } catch {
        const delay = Math.min(3600, 30 * 2 ** Math.min(job.attempts, 7));
        await tx`update search_outbox set attempts=attempts+1,last_error='search_sync_failed',
          next_attempt_at=now()+${delay}*interval '1 second' where id=${job.id}`;
      }
    }
  });
}

export async function deliverChannelNotifications(fetcher: typeof fetch = fetch) {
  const claimed = await sql.begin(async (tx) => {
    const rows = await tx<{ id: number }[]>`select id from channel_deliveries
      where state='pending' and next_attempt_at<=now() and (lease_until is null or lease_until<=now())
      order by id limit 20 for update skip locked`;
    const ids = rows.map((row) => row.id);
    if (ids.length) await tx`update channel_deliveries set lease_until=now()+interval '2 minutes' where id in ${tx(ids)}`;
    return ids;
  });
  for (const id of claimed) {
    const [delivery] = await sql<{ id: number; attempts: number; slug: string; version: number; data: PerkData;
      status: Perk["status"]; subscription_id: string; provider: ChannelProvider; filters: Record<string, string>;
      secret_ciphertext: string }[]>`select d.id,d.attempts,d.slug,d.version,p.data,p.status,s.id as subscription_id,
        s.provider,s.filters,s.secret_ciphertext from channel_deliveries d
        join perks p on p.slug=d.slug join channel_subscriptions s on s.id=d.subscription_id
        where d.id=${id} and s.enabled`;
    if (!delivery) {
      await sql`update channel_deliveries set state='skipped',lease_until=null where id=${id}`;
      continue;
    }
    try {
      const perk: Perk = { ...({} as Perk), slug: delivery.slug, version: delivery.version, data: delivery.data, status: delivery.status };
      if (closedStatus(effectiveStatus(perk.data, perk.status)) || !matchesFilters(perk, readFilters(delivery.filters))) {
        await sql`update channel_deliveries set state='skipped',lease_until=null where id=${id}`;
        continue;
      }
      const secret = decryptChannelSecret(delivery.secret_ciphertext);
      await sendChannelMessage(delivery.provider, secret, { title: delivery.data.title,
        deadline: delivery.data.deadline ?? delivery.data.endsAt ?? null,
        verifiedAt: (await sql<{ verified_at: Date | null }[]>`select verified_at from perks where slug=${delivery.slug}`)[0]?.verified_at?.toISOString().slice(0, 10) ?? null,
        url: `${siteUrl()}/p/${encodeURIComponent(delivery.slug)}` }, fetcher);
      await sql`update channel_deliveries set state='sent',sent_at=now(),lease_until=null,last_error=null where id=${id}`;
    } catch (error) {
      const attempts = delivery.attempts + 1;
      const code = deliveryError(error);
      if (attempts >= 8) await sql`update channel_deliveries set state='failed',attempts=${attempts},last_error=${code},lease_until=null where id=${id}`;
      else {
        const delay = Math.min(21600, 60 * 2 ** Math.min(attempts - 1, 8));
        await sql`update channel_deliveries set attempts=${attempts},last_error=${code},lease_until=null,
          next_attempt_at=now()+${delay}*interval '1 second' where id=${id}`;
      }
    }
  }
}
