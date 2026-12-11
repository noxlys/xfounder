import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.TEST_DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw Error("Regression database must be local");
process.env.AUTH_SECRET = process.env.AUTH_SECRET?.length && process.env.AUTH_SECRET.length >= 32
  ? process.env.AUTH_SECRET : "channel-regression-secret-only-000000000000000000000000000000";
const schema = `xfounder_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(url, { onnotice: () => {} });
const scoped = postgres(url, { connection: { search_path: `${schema},public` }, onnotice: () => {} });
(globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> }).xfounderSql = scoped;

try {
  const channels = await import("../src/lib/channels");
  const encrypted = channels.encryptChannelSecret("https://discord.com/api/webhooks/123456789/secret_token");
  assert.notEqual(encrypted, "https://discord.com/api/webhooks/123456789/secret_token");
  assert.equal(channels.decryptChannelSecret(encrypted), "https://discord.com/api/webhooks/123456789/secret_token");
  const tampered = encrypted.split(":");
  tampered[3] = `${tampered[3]?.[0] === "0" ? "1" : "0"}${tampered[3]?.slice(1)}`;
  assert.throws(() => channels.decryptChannelSecret(tampered.join(":")));
  const discord = channels.validateChannelSecret("discord", "https://discord.com/api/webhooks/123456789/secret_token");
  const feishu = channels.validateChannelSecret("feishu", "https://open.feishu.cn/open-apis/bot/v2/hook/12345678-1234-1234-1234-123456789abc");
  const telegram = channels.validateChannelSecret("telegram", "123456:abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO -1001234567890");
  assert.ok(discord.includes("discord.com"));
  assert.ok(feishu.includes("feishu.cn"));
  assert.ok(telegram.includes("\n-1001234567890"));
  for (const invalid of [
    ["discord", "https://attacker.example/api/webhooks/123456789/secret"],
    ["discord", "http://discord.com/api/webhooks/123456789/secret"],
    ["feishu", "https://attacker.example/open-apis/bot/v2/hook/12345678-1234-1234-1234-123456789abc"],
    ["telegram", "123456:abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO https://attacker.example"],
  ] as const) assert.throws(() => invalid[0] === "telegram"
    ? channels.validateChannelSecret("telegram", invalid[1])
    : channels.validateChannelSecret(invalid[0], invalid[1]));

  const message = { title: "Fixture benefit", deadline: "2027-01-01", verifiedAt: "2026-12-11", url: "https://example.org/p/fixture" };
  const requests: Array<{ url: string; body: Record<string, unknown>; redirect: RequestRedirect | undefined }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push({ url: String(input), body: JSON.parse(String(init?.body)), redirect: init?.redirect });
    return new Response("ok", { status: 200 });
  };
  await channels.sendChannelMessage("discord", discord, message, fetcher);
  await channels.sendChannelMessage("feishu", feishu, message, fetcher);
  await channels.sendChannelMessage("telegram", telegram, message, fetcher);
  assert.equal(requests.length, 3);
  assert.equal(requests[0]?.redirect, "error");
  assert.deepEqual(requests[0]?.body.allowed_mentions, { parse: [] });
  assert.equal(requests[1]?.body.msg_type, "text");
  assert.ok(requests[2]?.url.includes("api.telegram.org/bot123456:"));
  for (const request of requests) {
    const bodyText = JSON.stringify(request.body);
    assert.match(bodyText, /Fixture benefit/);
    assert.match(bodyText, /2027-01-01/);
    assert.match(bodyText, /2026-12-11/);
    assert.match(bodyText, /https:\/\/example\.org\/p\/fixture/);
  }
  assert.equal(channels.deliveryError(Error("private webhook token leaked")), "provider_unavailable");
  assert.equal(channels.deliveryError(Error("provider_http_429")), "provider_http_429");

  await admin.unsafe(`create schema ${schema}`);
  await scoped.unsafe(await readFile("data/schema.sql", "utf8"));
  const { seedData, seeds } = await import("../data/seed");
  const { publishPerk } = await import("../src/lib/catalog");
  const original = seedData(seeds[0]!);
  const data = { ...original, tags: [...new Set([...original.tags, "ai"])] };
  const ciphertext = channels.encryptChannelSecret(discord);
  const [matchingSubscription] = await scoped<{ id: string }[]>`insert into channel_subscriptions(identity,provider,filters,secret_ciphertext)
    values ('github:fixture','discord','{"tag":"ai"}',${ciphertext}) returning id`;
  const [nonmatchingSubscription] = await scoped<{ id: string }[]>`insert into channel_subscriptions(identity,provider,filters,secret_ciphertext)
    values ('github:other','discord','{"tag":"no-match"}',${ciphertext}) returning id`;
  assert.notEqual(matchingSubscription.id, nonmatchingSubscription.id);
  await scoped.begin(async (tx) => {
    await publishPerk(tx, { slug: "fixture-channel", data, status: "active", actor: "system", reason: "Channel regression" });
  });
  assert.equal((await scoped`select * from channel_deliveries where slug='fixture-channel'`).length, 2);
  await scoped.begin(async (tx) => {
    const [existing] = await tx<import("../src/lib/model").Perk[]>`select * from perks where slug='fixture-channel'`;
    await publishPerk(tx, { slug: "fixture-channel", data: { ...data, title: "Updated fixture" }, status: "active", actor: "system", reason: "Update regression", existing });
  });
  assert.equal((await scoped`select * from channel_deliveries where slug='fixture-channel'`).length, 4);
  process.env.SITE_URL = "https://xfounder.example";
  const { deliverChannelNotifications } = await import("../scripts/jobs");
  let posts = 0;
  const successfulFetch: typeof fetch = async () => { posts++; return new Response("ok", { status: 200 }); };
  await deliverChannelNotifications(successfulFetch);
  assert.equal(posts, 2);
  assert.equal((await scoped`select count(*)::int as count from channel_deliveries where state='sent'`)[0].count, 2);
  assert.equal((await scoped`select count(*)::int as count from channel_deliveries where state='skipped'`)[0].count, 2);
  await deliverChannelNotifications(successfulFetch);
  assert.equal(posts, 2, "sent delivery is never repeated");
  await scoped`update channel_deliveries set state='pending',next_attempt_at=now(),attempts=0
    where slug='fixture-channel' and version=1 and subscription_id=${matchingSubscription.id}`;
  await deliverChannelNotifications(async () => { throw Error("webhook credential hidden"); });
  const [failedAttempt] = await scoped`select * from channel_deliveries where slug='fixture-channel' and version=1 and subscription_id=${matchingSubscription.id}`;
  assert.equal(failedAttempt.attempts, 1);
  assert.equal(failedAttempt.last_error, "provider_unavailable");
  assert.ok(failedAttempt.next_attempt_at > new Date());
  await scoped`update channel_deliveries set next_attempt_at=now() where id=${failedAttempt.id}`;
  await deliverChannelNotifications(successfulFetch);
  const [retried] = await scoped`select * from channel_deliveries where slug='fixture-channel' and version=1 and subscription_id=${matchingSubscription.id}`;
  assert.equal(retried.state, "sent");
  await scoped`update channel_deliveries set state='pending',next_attempt_at=now(),attempts=7
    where slug='fixture-channel' and version=2 and subscription_id=${matchingSubscription.id}`;
  await deliverChannelNotifications(async () => new Response("limited", { status: 429 }));
  const [exhausted] = await scoped`select * from channel_deliveries where slug='fixture-channel' and version=2 and subscription_id=${matchingSubscription.id}`;
  assert.equal(exhausted.state, "failed");
  assert.equal(exhausted.attempts, 8);
  assert.equal(exhausted.last_error, "provider_http_429");
  console.log("PASS channel notifications: encrypted credentials, provider payloads, redirect blocking, transactional queue, per-version de-duplication, filtering, retries and retry exhaustion");
} finally {
  await scoped.end();
  await admin.unsafe(`drop schema if exists ${schema} cascade`);
  await admin.end();
}
