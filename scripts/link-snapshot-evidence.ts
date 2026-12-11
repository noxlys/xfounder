import nextEnv from "@next/env";
import type { Perk } from "../src/lib/model";
import { linkSnapshotEvidence } from "../src/lib/evidence-linking";
import type { Snapshot } from "../src/lib/workflow";

nextEnv.loadEnvConfig(process.cwd());
const { sql } = await import("../src/lib/db");

try {
  await sql.begin(async (tx) => {
    const perks = await tx<Perk[]>`select * from perks order by slug for update`;
    const snapshots = await tx<Snapshot[]>`select * from snapshots order by created_at desc, id desc`;
    let linkedFields = 0;
    let linkedPerks = 0;
    for (const perk of perks) {
      const linked = linkSnapshotEvidence(perk.data, snapshots);
      const officialSnapshot = linked.data.evidence.find((item) => item.field === "official")?.snapshot ?? perk.snapshot_id;
      if (!linked.linkedFields && officialSnapshot === perk.snapshot_id) continue;
      linkedPerks++;
      linkedFields += linked.linkedFields;
      await tx`update perks set data=${tx.json(linked.data)},snapshot_id=${officialSnapshot ?? null}
        where slug=${perk.slug}`;
      await tx`insert into audit_log(actor,action,object_type,object_id,summary)
        values ('system','evidence.link','perk',${perk.slug},${tx.json({ linkedFields: linked.linkedFields,
          previousEvidence: perk.data.evidence, evidence: linked.data.evidence })})`;
    }
    console.log(`Linked ${linkedFields} verified evidence fields across ${linkedPerks} perks using exact quotes in official-host snapshots.`);
  });
} finally {
  await sql.end();
}
