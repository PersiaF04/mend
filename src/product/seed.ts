/**
 * Seeds the Northlight Automation demo workspace (#149) with the fixture clients
 * (Acme Gym, Bloom Dental, Kite SaaS), one connection per platform each, and tags
 * the fixture workflows with its workspaceId. Idempotent; demo sign-in runs it, so
 * the demo path works signed in as the demo user without a separate seed step.
 */
import type { Db } from "mongodb";
import { CLIENTS } from "../core/fixtures.ts";
import { collections } from "../core/db.ts";
import type { Client, Connection, Platform, Workspace } from "../core/types.ts";
import { keyringFromEnv, seal, type Keyring } from "../crypto/envelope.ts";
import { seedHistory } from "../history/seed.ts";
import { productCollections } from "./db.ts";
import { DEMO_WORKSPACE_ID, ensureDemoWorkspace } from "./demo.ts";

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const BASE: Record<Platform, (s: string) => string> = {
  n8n: (s) => `https://${s}.app.n8n.cloud`,
  make: () => "https://eu1.make.com",
  zapier: () => "https://zapier.com",
};

export function demoClients(now: Date): Client[] {
  return CLIENTS.map((name) => ({ _id: `cl-${slug(name)}`, workspaceId: DEMO_WORKSPACE_ID, name, reportEmail: `ops@${slug(name)}.example`, createdAt: now }));
}

export async function seedDemoProduct(db: Db, env: NodeJS.ProcessEnv = process.env, now = new Date()): Promise<Workspace> {
  const ws = await ensureDemoWorkspace(db, now);
  const { clients, connections } = productCollections(db);
  const list = demoClients(now);
  await clients.bulkWrite(list.map((c) => ({ updateOne: { filter: { _id: c._id, workspaceId: ws._id }, update: { $setOnInsert: c }, upsert: true } })));

  // Connections need a sealed secret, so they're seeded only when MEND_ENCRYPTION_KEY is valid.
  let ring: Keyring | null = null;
  try {
    ring = keyringFromEnv(env);
  } catch {
    // no (or a bad) key: skip connections rather than break demo sign-in
  }
  if (ring) {
    const rows: Connection[] = list.flatMap((c) =>
      (["n8n", "make", "zapier"] as const).map((platform) => {
        const _id = `conn-${slug(c.name)}-${platform}`;
        return {
          _id, workspaceId: ws._id, clientId: c._id, platform, baseUrl: BASE[platform](slug(c.name)),
          status: "connected" as const, statusDetail: "Sample data: recorded runs, not a live account",
          secret: seal(`sample-${platform}-key-demo`, ring, _id), secretLast4: "demo", createdAt: now,
        };
      }),
    );
    await connections.bulkWrite(rows.map((r) => ({ updateOne: { filter: { _id: r._id, workspaceId: ws._id }, update: { $setOnInsert: r }, upsert: true } })));
  }

  await collections(db).workflows.updateMany({ client: { $in: [...CLIENTS] }, workspaceId: { $exists: false } }, { $set: { workspaceId: ws._id } });
  // 90 days of history for the dashboards; a failure here must never block demo sign-in.
  await seedHistory(db, ws._id, now).catch((err) => console.error(JSON.stringify({ level: "warn", msg: "history seed failed", error: (err as Error).message })));
  return ws;
}
