import { NextResponse } from "next/server";
import { clientRequestKey, rateLimit, sql } from "@/lib/db";
import { safeErrorEvent } from "@/lib/error-events";

export async function POST(request: Request) {
  const enabled = process.env.ERROR_MONITORING_ENABLED === "true"
    || (process.env.NODE_ENV !== "production" && process.env.ERROR_MONITORING_DEV === "true");
  if (!enabled) return new Response(null, { status: 404 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return new Response(null, { status: 415 });
  const key = await clientRequestKey("frontend-error", request);
  if (!await rateLimit(key, 20, 3600)) return new Response(null, { status: 429 });
  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > 2048) return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return new Response(null, { status: 400 });
  const event = safeErrorEvent(body as Record<string, unknown>);
  if (!event) return new Response(null, { status: 400 });
  await sql`insert into frontend_errors (request_id,app_version,category,fingerprint)
    values (${event.requestId},${event.appVersion},${event.category},${event.fingerprint})`;
  return NextResponse.json({ ok: true }, { status: 202 });
}
