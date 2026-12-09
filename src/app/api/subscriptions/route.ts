import { sql } from "@/lib/db";
import { safeEqual, signedToken, siteUrl } from "@/lib/identity";
import { z } from "zod";

function valid(params: URLSearchParams) {
  const id = params.get("id") ?? "";
  const action = params.get("action") ?? "";
  const token = params.get("token") ?? "";
  if (!z.uuid().safeParse(id).success || !["confirm", "unsubscribe"].includes(action)
    || (process.env.AUTH_SECRET?.length ?? 0) < 32 || !safeEqual(token, signedToken(id, action))) return null;
  return { id, action, token };
}
export async function GET(request: Request) {
  const params = valid(new URL(request.url).searchParams);
  if (!params) return new Response("链接无效", { status: 400 });
  const { id, action, token } = params;
  const label = action === "confirm" ? "确认订阅" : "确认退订";
  return new Response(`<!doctype html><html lang="zh"><meta charset="utf-8"><title>${label}</title><form method="post">
  <input type="hidden" name="id" value="${id}"><input type="hidden" name="action" value="${action}">
  <input type="hidden" name="token" value="${token}"><button>${label}</button></form></html>`,
  { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
export async function POST(request: Request) {
  const form = await request.formData();
  const params = valid(new URLSearchParams([...form].filter((pair): pair is [string, string] => typeof pair[1] === "string")));
  if (!params) return new Response("链接无效", { status: 400 });
  if (params.action === "confirm") await sql`update subscriptions set confirmed_at=coalesce(confirmed_at,now()) where id=${params.id}`;
  else await sql`delete from subscriptions where id=${params.id}`;
  return Response.redirect(`${siteUrl()}/feeds?result=${params.action === "confirm" ? "confirmed" : "removed"}`, 303);
}
