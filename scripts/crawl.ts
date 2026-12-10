import { lookup } from "node:dns/promises";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";
import ipaddr from "ipaddr.js";
import { Agent, fetch } from "undici";
import robotsParser from "robots-parser";
import { publicUrl } from "../src/lib/model";

const userAgent = `xFounderBot/0.1 (+${process.env.CRAWLER_INFO_URL ?? (process.env.SITE_URL ?? "http://localhost:3000") + "/privacy"})`;
const robots = new Map<string, { parser: ReturnType<typeof robotsParser>; until: number }>();
const domainSlots = new Map<string, { at: number; delay: number }>();
const maxBytes = 2_000_000;

export class CrawlError extends Error {
  constructor(message: string, readonly kind: "blocked" | "broken" | "transient" = "transient") { super(message); }
}

export function parseRobots(origin: string, status: number, body: string) {
  if (status !== 200 && status !== 404 && status !== 410) {
    throw new CrawlError(`robots.txt 暂无法核验（HTTP ${status}）`, "blocked");
  }
  return robotsParser(new URL("/robots.txt", origin).href, status === 200 ? body : "");
}

export function crawlPolicy(parser: ReturnType<typeof robotsParser>, href: string) {
  const allowed = parser.isAllowed(href, "xFounderBot") !== false;
  const delayMs = Math.max(5000, (parser.getCrawlDelay("xFounderBot") ?? 0) * 1000);
  return { allowed, delayMs, blocked: !allowed || delayMs > 60_000 };
}

export function reserveDomainSlot(host: string, delayMs: number, now = Date.now()) {
  const domain = host.toLowerCase().replace(/^www\./, "");
  const previous = domainSlots.get(domain);
  const slot = Math.max(now, previous ? previous.at + Math.max(previous.delay, delayMs) : now);
  domainSlots.set(domain, { at: slot, delay: delayMs });
  return slot - now;
}

async function request(url: URL, delay = 5000) {
  const host = url.hostname.toLowerCase();
  if (host.endsWith(".local") || /^\d+(?:\.\d+){3}$/.test(host) || host.includes(":")) throw new CrawlError("域名不允许抓取", "blocked");
  const resolved = await lookup(host, { all: true });
  if (!resolved.length || resolved.some(({ address }) => ipaddr.process(address).range() !== "unicast")) {
    throw new CrawlError("域名包含非公网地址", "blocked");
  }
  await wait(reserveDomainSlot(host, delay));
  // Reuse the validated DNS result for the connection to prevent address changes after validation.
  const agent = new Agent({
    connect: {
      lookup(_host, options, callback) {
        const addresses = options.family ? resolved.filter((item) => item.family === options.family) : resolved;
        if (!addresses.length) {
          callback(new Error("No matching public address"), "", 0);
        } else if (options.all) {
          callback(null, addresses);
        } else {
          callback(null, addresses[0].address, addresses[0].family);
        }
      },
    },
  });
  try {
    const result = await fetch(url, {
      dispatcher: agent, redirect: "manual", signal: AbortSignal.timeout(12000),
      headers: { "User-Agent": userAgent, "Accept": "text/html, application/xml, text/plain, text/calendar, */*;q=0.1" },
    });
    if (!result.ok) {
      await result.body?.cancel();
      return { status: result.status, location: result.headers.get("location"), body: "", type: "" };
    }
    const type = result.headers.get("content-type") ?? "";
    if (!/text\/|\b(?:xml|json|xhtml\+xml|octet-stream)\b/i.test(type)) {
      await result.body?.cancel();
      throw new CrawlError("响应内容类型不支持", "blocked");
    }
    const buffers: Uint8Array[] = [];
    let bytes = 0;
    if (result.body) {
      const reader = result.body.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxBytes) {
            await reader.cancel();
            throw new CrawlError("抓取正文超出大小限制");
          }
          buffers.push(value);
        }
      } finally { reader.releaseLock(); }
    }
    const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
    let decoder: TextDecoder;
    try { decoder = new TextDecoder(charset); } catch { decoder = new TextDecoder(); }
    return { status: result.status, location: null, body: decoder.decode(Buffer.concat(buffers)), type };
  } finally { await agent.destroy(); }
}

async function rules(url: URL) {
  const cached = robots.get(url.origin);
  if (cached && cached.until > Date.now()) return cached.parser;
  const target = new URL("/robots.txt", url.origin);
  let result = await request(target);
  if (result.location && result.status >= 300 && result.status < 400) {
    const next = new URL(result.location, target);
    if (next.origin === url.origin) result = await request(next);
  }
  const parser = parseRobots(url.origin, result.status, result.body);
  robots.set(url.origin, { parser, until: Date.now() + 3600000 });
  return parser;
}

export async function crawl(rawUrl: string) {
  let url = new URL(publicUrl.parse(rawUrl));
  for (let hop = 0; hop < 5; hop++) {
    const parser = await rules(url);
    const policy = crawlPolicy(parser, url.href);
    if (!policy.allowed) throw new CrawlError("robots.txt 禁止抓取", "blocked");
    if (policy.delayMs > 60_000) throw new CrawlError("来源要求更长抓取间隔，待人工复核", "blocked");
    const result = await request(url, policy.delayMs);
    if (result.status >= 300 && result.status < 400 && result.location) {
      const next = new URL(result.location, url);
      url = new URL(publicUrl.parse(next.href));
      continue;
    }
    if (result.status < 200 || result.status >= 300) {
      throw new CrawlError(`HTTP ${result.status}`, [404, 410].includes(result.status) ? "broken"
        : [401, 403, 429, 451].includes(result.status) ? "blocked" : "transient");
    }
    return { ...result, url: url.href };
  }
  throw new CrawlError("重定向过多");
}

export function readPage(html: string) {
  const $ = load(html);
  $("script,style,noscript,nav,footer,header,aside,svg,iframe,template").remove();
  const article = $("main").first();
  const body = article.length ? article : $("body");
  const title = ($("h1").first().text() || $("title").text()).trim().slice(0, 150);
  const blocks = body.find("h1,h2,h3,h4,p,li,tr,dt,dd").toArray().map((node) => $(node).text().replace(/\s+/g," ").trim()).filter(Boolean);
  return { title, text: (blocks.length ? blocks.join("\n") : body.text().replace(/\s+/g, " ")).trim().slice(0, 180000) };
}
