import { getPerk, listPerks, readFilters } from "@/lib/catalog";
import { eventKind } from "@/lib/model";
import { siteUrl } from "@/lib/identity";
export const dynamic = "force-dynamic";

const escape = (value: string) => value.replaceAll("\\", "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");
const icsDate = (value: Date | string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

function fold(line: string) {
  let result = "", bytes = 0;
  for (const char of line) {
    const length = Buffer.byteLength(char);
    if (bytes + length > 75) { result += "\r\n "; bytes = 1; }
    result += char;
    bytes += length;
  }
  return result;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const slug = params.get("slug");
  const item = slug ? await getPerk(slug) : null;
  if (slug && (!item || !eventKind(item.data.kind))) return new Response("活动不存在", { status: 404 });
  const events = item ? [item] : await listPerks(readFilters(params), true);
  const base = siteUrl();
  const payload = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//xFounder//Developer Events//ZH", "CALSCALE:GREGORIAN"];
  for (const { slug: key, data, updated_at } of events) {
    if (!data.startsAt) continue;
    payload.push("BEGIN:VEVENT", `UID:${encodeURIComponent(key)}@${new URL(base).hostname}`, `DTSTAMP:${icsDate(updated_at)}`,
      `DTSTART:${icsDate(data.startsAt)}`);
    if (data.endsAt) payload.push(`DTEND:${icsDate(data.endsAt)}`);
    payload.push(`SUMMARY:${escape(data.title)}`, `DESCRIPTION:${escape(data.summary)}`,
      `LOCATION:${escape(data.city ?? "线上")}`, `URL:${base}/p/${encodeURIComponent(key)}`, "END:VEVENT");
  }
  return new Response([...payload, "END:VCALENDAR", ""].map(fold).join("\r\n"), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="xfounder-events.ics"' },
  });
}
