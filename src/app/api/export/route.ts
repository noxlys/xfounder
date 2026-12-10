import { listPerks } from "@/lib/catalog";
import { siteUrl } from "@/lib/identity";
import { closedStatus, type Perk } from "@/lib/model";

export const dynamic = "force-dynamic";

const FORMAT_VERSION = 1;

function exportItem(perk: Perk) {
  const { evidence, ...data } = perk.data;
  return {
    ...data,
    status: perk.status,
    reason: perk.reason,
    verifiedAt: perk.verified_at?.toISOString() ?? null,
    source: {
      officialUrl: perk.data.officialUrl,
      evidence: evidence.map(({ field, url, quote }) => ({ field, url, quote })),
    },
  };
}

function csvCell(value: unknown) {
  const text = Array.isArray(value) ? value.join("|") : value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const format = new URL(request.url).searchParams.get("format")?.toLowerCase() ?? "json";
  if (format !== "json" && format !== "csv") {
    return Response.json({ error: "format must be json or csv" }, { status: 400 });
  }

  const perks = await listPerks({ status: "all" });
  const items = perks.map(exportItem);
  const generatedAt = new Date().toISOString();
  if (format === "csv") {
    const columns = ["slug", "title", "vendor", "kind", "status", "reason", "value", "valueUsd", "audiences",
      "eligibility", "region", "card", "deadline", "officialUrl", "applyUrl", "tags", "verifiedAt", "sourceUrls"];
    const rows = items.map((item, index) => {
      const perk = perks[index]!;
      const values: Record<string, unknown> = {
        ...item,
        slug: perk.slug,
        sourceUrls: [...new Set(perk.data.evidence.map((proof) => proof.url))].join("|"),
      };
      return columns.map((column) => csvCell(values[column])).join(",");
    });
    const body = [columns.join(","), ...rows].join("\r\n");
    return new Response(`\uFEFF${body}\r\n`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="xfounder-perks-v1.csv"',
        "cache-control": "public, max-age=300",
      },
    });
  }

  const base = siteUrl();
  const body = {
    formatVersion: FORMAT_VERSION,
    generatedAt,
    source: `${base}/api/export`,
    items: items.map((item, index) => ({ slug: perks[index]!.slug, ...item,
      status: closedStatus(perks[index]!.status) ? "expired" : item.status })),
  };
  return Response.json(body, {
    headers: {
      "content-disposition": 'attachment; filename="xfounder-perks-v1.json"',
      "cache-control": "public, max-age=300",
    },
  });
}
