"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { githubEnabled, signIn, signOut } from "@/auth";
import { sql, rateLimit } from "@/lib/db";
import { clientRateKey, getIdentity, hash, signedToken, siteUrl } from "@/lib/identity";
import { normalizeUrl, publicUrl } from "@/lib/model";
import { recordSignal } from "@/lib/workflow";
import { queryString, readFilters } from "@/lib/catalog";
import { benefitHref } from "@/lib/benefit-navigation";
import { sendMail } from "@/lib/mail";
import { channelProviders, decryptChannelSecret, encryptChannelSecret, sendChannelMessage, validateChannelSecret,
  type ChannelProvider } from "@/lib/channels";

export async function login() {
  if (githubEnabled) await signIn("github", { redirectTo: "/me" });
}
export async function logout() {
  if (githubEnabled) await signOut({ redirectTo: "/" });
}

export async function submitPerk(form: FormData) {
  const url = publicUrl.safeParse(String(form.get("url") ?? "").trim());
  const title = String(form.get("title") ?? "").trim().slice(0, 150);
  const notes = String(form.get("notes") ?? "").trim().slice(0, 2000);
  if (!url.success || form.get("address")) redirect("/submit?error=invalid");
  const viewer = (await getIdentity(true))!;
  if (!await rateLimit(await clientRateKey("submit", viewer.key), 8, 3600)) redirect("/submit?error=limited");
  const key = normalizeUrl(url.data);
  const [entry] = await sql<{ id: string }[]>`
    insert into candidates (item_key,url,title,notes)
    values (${`submission:${key}`},${key},${title || null},${notes || null})
    on conflict (item_key) do nothing returning id
  `;
  if (!entry) redirect("/submit?error=duplicate");
  revalidatePath("/admin");
  redirect(`/submit?id=${entry.id}`);
}

export async function feedback(slug: string, from: string | undefined, form: FormData) {
  const type = String(form.get("type") ?? "");
  const reason = String(form.get("reason") ?? "");
  const resultUrl = (feedback: string) => benefitHref(slug, from, { feedback }) + "#feedback";
  const reasons = ["closed", "terms", "region", "link", "other"];
  if (!["works", "broken", "changed"].includes(type) || (type !== "works" && !reasons.includes(reason))) {
    redirect(resultUrl("reason"));
  }
  const identity = (await getIdentity(true))!;
  const rateKey = await clientRateKey("feedback", identity.key);
  if (!await rateLimit(rateKey, 12, 3600)) redirect(resultUrl("limited"));
  const feedbackIdentity = identity.signedIn ? identity.key : rateKey;
  const result = await recordSignal(slug, feedbackIdentity, type, type === "works" ? null : reason, identity.signedIn);
  revalidatePath(benefitHref(slug));
  redirect(resultUrl(result));
}

export async function correctPerk(slug: string, from: string | undefined, form: FormData) {
  const resultUrl = (correction: string) => benefitHref(slug, from, { correction }) + "#correction";
  const field = String(form.get("field") ?? "");
  const value = String(form.get("value") ?? "").trim().slice(0, 1000);
  const source = publicUrl.safeParse(String(form.get("source") ?? "").trim());
  if (!/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(field) || !value || !source.success || form.get("address")) {
    redirect(resultUrl("invalid"));
  }
  const viewer = (await getIdentity(true))!;
  if (!await rateLimit(await clientRateKey("correction", viewer.key), 5, 3600)) {
    redirect(resultUrl("limited"));
  }
  const [perk] = await sql<{ data: { title: string; officialUrl: string } }[]>`select data from perks where slug=${slug}`;
  if (!perk) redirect("/perks");
  const key = `correction:${slug}:${randomUUID()}`;
  await sql`insert into candidates (item_key,url,title,notes,match_slug)
    values (${key},${source.data},${perk.data.title},${`字段更正建议：${field} → ${value}`},${slug})`;
  revalidatePath("/admin");
  redirect(resultUrl("sent"));
}

export async function bookmark(slug: string, mode: "toggle" | "claim" | "remind") {
  const viewer = (await getIdentity(true))!;
  await sql.begin(async (tx) => {
    const [perk] = await tx`select slug from perks where slug=${slug} for update`;
    if (!perk) return;
    const [current] = await tx<{ claimed: boolean }[]>`select claimed from bookmarks where slug=${slug} and identity=${viewer.key}`;
    if (mode === "toggle" && current) {
      await tx`delete from bookmarks where slug=${slug} and identity=${viewer.key}`;
    } else if (mode === "remind") {
      await tx`insert into bookmarks (identity,slug,remind) values (${viewer.key},${slug},false)
        on conflict (identity,slug) do update set remind=not bookmarks.remind`;
    } else {
      await tx`insert into bookmarks (identity,slug,claimed) values (${viewer.key},${slug},${mode === "claim"})
        on conflict (identity,slug) do update set claimed=not bookmarks.claimed`;
    }
  });
  revalidatePath("/me");
  revalidatePath(`/p/${slug}`);
  if (mode === "toggle") {
    revalidatePath("/");
    revalidatePath("/perks");
  }
}

export async function subscribe(form: FormData) {
  const filterParams = new URLSearchParams(String(form.get("filters") ?? "").slice(0, 1500));
  const filters = readFilters(filterParams);
  const query = queryString(filters);
  const next = (result: string) => `/feeds${query || "?"}${query ? "&" : ""}result=${result}`;
  const email = z.email().max(250).safeParse(String(form.get("email") ?? "").trim().toLowerCase());
  if (!email.success) redirect(next("invalid"));
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || (process.env.AUTH_SECRET?.length ?? 0) < 32) redirect(next("disabled"));
  if (!await rateLimit(await clientRateKey("subscribe", email.data), 4, 3600)
    || !await rateLimit(`subscribe-email:${hash(email.data)}`, 2, 3600)) redirect(next("limited"));
  const [row] = await sql<{ id: string; confirmed_at: Date | null }[]>`
    insert into subscriptions (email,filters) values (${email.data},${sql.json(Object.fromEntries(Object.entries(filters).filter(([, value]) => Boolean(value))) as Record<string, string>)})
    on conflict (email,md5(filters::text)) do update set email=excluded.email
    returning id, confirmed_at
  `;
  if (!row.confirmed_at) {
    const token = signedToken(row.id, "confirm");
    const link = `${siteUrl()}/api/subscriptions?id=${row.id}&token=${token}&action=confirm`;
    try { await sendMail(email.data, "确认订阅 xFounder 周报", `点击并确认订阅：\n${link}`); }
    catch { redirect(next("failed")); }
  }
  redirect(next("sent"));
}

export async function saveChannelSubscription(form: FormData) {
  const identity = await getIdentity();
  if (!identity?.signedIn) redirect("/me?result=login-required");
  const provider = z.enum(channelProviders).safeParse(String(form.get("provider") ?? ""));
  const id = String(form.get("id") ?? "").trim();
  const rawSecret = String(form.get("secret") ?? "").trim().slice(0, 1000);
  if (!provider.success || (id && !z.uuid().safeParse(id).success)) redirect("/me/notifications?result=invalid");
  if (!await rateLimit(`channel-setup:${identity.key}`, 8, 3600)) redirect("/me/notifications?result=limited");
  const filters = Object.fromEntries(Object.entries(readFilters(new URLSearchParams([
    ["tag", String(form.get("tag") ?? "").trim()], ["aud", String(form.get("aud") ?? "").trim()],
    ["city", String(form.get("city") ?? "").trim()],
  ]))).filter(([, value]) => value));
  let secret = "";
  if (rawSecret) {
    try { secret = validateChannelSecret(provider.data, rawSecret); }
    catch { redirect("/me/notifications?result=invalid-secret"); }
  } else if (id) {
    const [current] = await sql<{ secret_ciphertext: string; provider: ChannelProvider }[]>`
      select secret_ciphertext,provider from channel_subscriptions where id=${id} and identity=${identity.key}`;
    if (!current || current.provider !== provider.data) redirect("/me/notifications?result=invalid");
    try { secret = decryptChannelSecret(current.secret_ciphertext); } catch { redirect("/me/notifications?result=invalid-secret"); }
  } else redirect("/me/notifications?result=invalid-secret");
  try {
    await sendChannelMessage(provider.data, secret, { title: "xFounder 通知订阅已验证", deadline: null,
      verifiedAt: new Date().toISOString().slice(0, 10), url: `${siteUrl()}/me/notifications` });
  } catch { redirect("/me/notifications?result=delivery-failed"); }
  await sql`insert into channel_subscriptions (identity,provider,filters,secret_ciphertext) values
    (${identity.key},${provider.data},${sql.json(filters)},${encryptChannelSecret(secret)})
    on conflict (identity,provider,filters) do update set secret_ciphertext=excluded.secret_ciphertext,
      enabled=true,updated_at=now()`;
  revalidatePath("/me/notifications");
  redirect("/me/notifications?result=saved");
}

export async function deleteChannelSubscription(id: string) {
  const identity = await getIdentity();
  if (!identity?.signedIn || !z.uuid().safeParse(id).success) redirect("/me/notifications?result=login-required");
  await sql`delete from channel_subscriptions where id=${id} and identity=${identity.key}`;
  revalidatePath("/me/notifications");
  redirect("/me/notifications?result=removed");
}
