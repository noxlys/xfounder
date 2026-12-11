import { createHash } from "node:crypto";
import { z } from "zod";
import { publicUrl } from "./model";
import type { Transaction } from "./db";

const entry = z.object({
  url: publicUrl, hash: z.string().regex(/^[a-f0-9]{64}$/), body: z.string().min(1).max(2_000_000),
  capturedAt: z.iso.datetime({ offset: true }),
}).strict();
export const snapshotArchiveSchema = z.object({ format: z.literal(1), snapshots: z.array(entry).max(1000) }).strict()
  .superRefine((archive, context) => {
    for (const [index, snapshot] of archive.snapshots.entries()) {
      if (createHash("sha256").update(snapshot.body).digest("hex") !== snapshot.hash) {
        context.addIssue({ code: "custom", path: ["snapshots", index, "hash"], message: "Snapshot checksum mismatch" });
      }
    }
  });

export async function restoreSnapshotArchive(tx: Transaction, archive: unknown) {
  const parsed = snapshotArchiveSchema.parse(archive);
  for (const snapshot of parsed.snapshots) {
    await tx`insert into snapshots(url,hash,body,created_at)
      values (${snapshot.url},${snapshot.hash},${snapshot.body},${snapshot.capturedAt}) on conflict(url,hash) do nothing`;
  }
  return parsed.snapshots.length;
}
