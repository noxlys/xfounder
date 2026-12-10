import postgres from "postgres";

const connection = globalThis as typeof globalThis & { xfounderSql?: ReturnType<typeof postgres> };
export const sql = connection.xfounderSql ??= postgres(
  process.env.DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder",
  { max: 8, idle_timeout: 20, connect_timeout: 5, onnotice: () => {}, transform: { undefined: null } },
);
export type Transaction = postgres.TransactionSql;

export async function rateLimit(key: string, limit: number, seconds: number) {
  const [row] = await sql<{ hits: number }[]>`
    insert into request_limits (key, hits, renew_at) values (${key}, 1, now() + ${seconds} * interval '1 second')
    on conflict (key) do update set
      hits = case when request_limits.renew_at <= now() then 1 else request_limits.hits + 1 end,
      renew_at = case when request_limits.renew_at <= now() then excluded.renew_at else request_limits.renew_at end
    returning hits
  `;
  return row.hits <= limit;
}

export async function clientRequestKey(scope: string, request: Request) {
  const ingress = process.env.TRUSTED_CLIENT_IP_HEADER;
  const address = ingress ? request.headers.get(ingress)?.split(",")[0]?.trim() : null;
  const { createHash } = await import("node:crypto");
  return `${scope}:${createHash("sha256").update(address || "shared").digest("hex")}`;
}
