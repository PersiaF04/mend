/**
 * Mongo collections and indexes. Atlas (or Atlas Local) is Mend's system of record.
 * Use `collections(db)` for typed handles; call `ensureIndexes(db)` once at startup (idempotent).
 */
import { MongoClient, type Db, type IndexDescription, type SearchIndexDescription } from "mongodb";
import { mongoClientOptions } from "./timeouts.ts";
import type { Approval, ApprovalReceipt, Failure, Fix, Impact, Investigation, Match, Proof, Run, VendorChange, Workflow } from "./types.ts";

export const COLLECTIONS = {
  workflows: "workflows",
  runs: "runs",
  vendorChanges: "vendor_changes",
  impacts: "impacts",
  failures: "failures",
  investigations: "investigations",
  fixes: "fixes",
  proofs: "proofs",
  approvals: "approvals",
  resumeClaims: "resume_claims",
  /** changeId → its incident thread and proof, so any instance finds a parked incident (#514). */
  incidents: "incidents",
  /** Fixes proposed over HTTP, kept until approved, so any instance can approve them (#292). */
  proposedFixes: "proposed_fixes",
  phoneLinkNonces: "phone_link_nonces",
  matches: "matches",
  approvalReceipts: "approval_receipts",
  /** Stage-only moments for /api/events (#706): each document's `kind` names its SSE event, e.g. `break`. */
  stageEvents: "stage_events",
  /** The auto-fix path's live steps (#658): matched, proving, auto-applied, needs-person, undone. */
  autofixEvents: "autofix_events",
} as const;

export function collections(db: Db) {
  const c = COLLECTIONS;
  return {
    workflows: db.collection<Workflow>(c.workflows),
    runs: db.collection<Run>(c.runs),
    vendorChanges: db.collection<VendorChange>(c.vendorChanges),
    impacts: db.collection<Impact>(c.impacts),
    failures: db.collection<Failure>(c.failures),
    investigations: db.collection<Investigation>(c.investigations),
    fixes: db.collection<Fix>(c.fixes),
    proposedFixes: db.collection<Fix>(c.proposedFixes),
    proofs: db.collection<Proof>(c.proofs),
    approvals: db.collection<Approval>(c.approvals),
    matches: db.collection<Match>(c.matches),
    approvalReceipts: db.collection<ApprovalReceipt>(c.approvalReceipts),
    autofixEvents: db.collection<{ _id: string } & Record<string, unknown>>(c.autofixEvents),
  };
}

/** `runs` is a time-series collection. Note: time-series collections don't enforce unique `_id`. */
export const RUNS_TIMESERIES = { timeField: "startedAt", metaField: "workflowId", granularity: "minutes" } as const;

/**
 * Every query in src/ has an index here (see docs/PERFORMANCE.md). Equality first, then the sort,
 * then the range. The workspaceId-first compounds serve the #149 workspace-scoped reads.
 */
export const INDEXES: Record<string, IndexDescription[]> = {
  [COLLECTIONS.phoneLinkNonces]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  [COLLECTIONS.workflows]: [
    { key: { fieldPaths: 1 } },
    { key: { client: 1, platform: 1 } },
    { key: { platform: 1, externalId: 1 } }, // ingest: n8n execution → workflow
    { key: { workspaceId: 1, client: 1, platform: 1 } },
  ],
  [COLLECTIONS.runs]: [{ key: { workflowId: 1, startedAt: -1 } }, { key: { workspaceId: 1, startedAt: -1 } }],
  [COLLECTIONS.vendorChanges]: [{ key: { vendor: 1, version: 1 }, unique: true }],
  [COLLECTIONS.impacts]: [
    { key: { changeId: 1, workflowId: 1 } },
    { key: { changeId: 1, detectedAt: 1, _id: 1 } }, // blast-radius map for one change
    { key: { detectedAt: 1, _id: 1 } }, // every impact, in order
    { key: { workspaceId: 1, changeId: 1, detectedAt: 1, _id: 1 } },
  ],
  [COLLECTIONS.failures]: [{ key: { workflowId: 1, occurredAt: -1 } }, { key: { workspaceId: 1, occurredAt: -1 } }],
  [COLLECTIONS.investigations]: [{ key: { failureId: 1 } }],
  [COLLECTIONS.incidents]: [{ key: { proofId: 1, at: -1 } }], // a proof's latest incident (stage status, #860)
  [COLLECTIONS.proposedFixes]: [{ key: { workflowId: 1, createdAt: -1 } }],
  [COLLECTIONS.fixes]: [{ key: { workflowId: 1 } }, { key: { changeId: 1 } }, { key: { workspaceId: 1, workflowId: 1 } }],
  [COLLECTIONS.proofs]: [{ key: { fixId: 1, createdAt: -1 } }, { key: { workspaceId: 1, createdAt: -1 } }],
  [COLLECTIONS.approvals]: [
    { key: { fixId: 1 } },
    { key: { proofId: 1, decidedAt: -1 } }, // latest decision on a proof
    { key: { decidedAt: -1 } }, // the approvals list
    { key: { workspaceId: 1, decidedAt: -1 } },
  ],
  [COLLECTIONS.resumeClaims]: [{ key: { at: -1 } }],
  [COLLECTIONS.matches]: [{ key: { failureId: 1, fused: 1 } }, { key: { changeId: 1, fused: 1 } }, { key: { fixId: 1 } }],
  [COLLECTIONS.approvalReceipts]: [{ key: { signedAt: -1 } }],
  [COLLECTIONS.stageEvents]: [{ key: { at: 1 }, expireAfterSeconds: 86_400 }], // a day of stage moments
  [COLLECTIONS.autofixEvents]: [{ key: { failureId: 1, at: 1 } }, { key: { step: 1, at: 1 } }], // the next auto-applied break (#860)
};

/** Atlas Search (lexical) over the fix memory: exact error tokens like `invoice.subscription`. */
export const FIXES_SEARCH_INDEX: SearchIndexDescription = {
  name: "fixes_search",
  type: "search",
  definition: {
    mappings: {
      dynamic: false,
      fields: {
        searchText: { type: "string" },
        summary: { type: "string" },
        kind: { type: "token" },
        workflowId: { type: "token" },
        // The memory eligibility pre-filter (#707), the same one $vectorSearch applies.
        workspaceId: { type: "token" },
        vendor: { type: "token" },
        approved: { type: "boolean" },
        rolledBack: { type: "boolean" },
      },
    },
  },
};

/** Only an approved, not rolled back fix of the same workspace and vendor may be reused (#707): filter fields in both indexes. */
export const MEMORY_FILTER_PATHS = ["workspaceId", "vendor", "approved", "rolledBack"] as const;

/** Vector Search over the fix memory: voyage-3.5 embeddings, 1024 dims, cosine. */
export const VECTOR_DIMENSIONS = 1024;
export const FIXES_VECTOR_INDEX: SearchIndexDescription = {
  name: "fixes_vector",
  type: "vectorSearch",
  definition: {
    fields: [
      { type: "vector", path: "embedding", numDimensions: VECTOR_DIMENSIONS, similarity: "cosine" },
      { type: "filter", path: "kind" },
      { type: "filter", path: "workflowId" },
      ...MEMORY_FILTER_PATHS.map((path) => ({ type: "filter", path })),
    ],
  },
};

export async function connect(uri = process.env.MONGODB_URI, dbName = "mend") {
  if (!uri) throw new Error("MONGODB_URI is not set (see .env.example)");
  const client = await new MongoClient(uri, mongoClientOptions()).connect();
  return { client, db: client.db(dbName) };
}

/** Creates collections and indexes (core and product); `npm run seed` runs it. `search` is false when the server has no Atlas Search (plain mongod). */
export async function ensureIndexes(db: Db): Promise<{ search: boolean; reason?: string }> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const name of Object.values(COLLECTIONS)) {
    if (existing.has(name)) continue;
    await db.createCollection(name, name === COLLECTIONS.runs ? { timeseries: RUNS_TIMESERIES } : {});
  }
  for (const [name, specs] of Object.entries(INDEXES)) await db.collection(name).createIndexes(specs);
  await ensureProductIndexes(db); // workspaces, members, clients, audit…: ready before the first request
  try {
    const fixes = db.collection(COLLECTIONS.fixes);
    const have = new Map((await fixes.listSearchIndexes().toArray()).map((i) => [i.name as string, i]));
    const missing = [FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX].filter((i) => !have.has(i.name!));
    if (missing.length) await fixes.createSearchIndexes(missing);
    // An index from before the eligibility filter (#707) is rebuilt in place; Atlas serves the old one meanwhile.
    for (const i of [FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX]) {
      const def = (have.get(i.name!) as { latestDefinition?: unknown } | undefined)?.latestDefinition;
      if (def && !JSON.stringify(def).includes('"rolledBack"')) await fixes.updateSearchIndex(i.name!, i.definition);
    }
    return { search: true };
  } catch (err) {
    return { search: false, reason: (err as Error).message };
  }
}

/** Search indexes build asynchronously; wait until both are queryable before searching. */
export async function waitForSearchIndexes(db: Db, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const want = [FIXES_SEARCH_INDEX.name, FIXES_VECTOR_INDEX.name];
  while (Date.now() < deadline) {
    const idx = await db.collection(COLLECTIONS.fixes).listSearchIndexes().toArray();
    if (want.every((n) => idx.some((i) => i.name === n && (i as { queryable?: boolean }).queryable))) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`search indexes not queryable after ${timeoutMs} ms`);
}

/** The product layer's collections (#149), named here so every collection lives in the db module (#294). */
export const PRODUCT = {
  workspaces: "workspaces",
  members: "members",
  invites: "invites",
  clients: "clients",
  connections: "connections",
  audit: "audit_events",
  rateLimits: "rate_limits",
} as const;

export const PRODUCT_INDEXES: Record<string, IndexDescription[]> = {
  [PRODUCT.workspaces]: [{ key: { slug: 1 }, unique: true }],
  [PRODUCT.members]: [{ key: { workspaceId: 1, userId: 1 }, unique: true }, { key: { userId: 1 } }],
  [PRODUCT.invites]: [{ key: { workspaceId: 1 } }, { key: { workspaceId: 1, expiresAt: -1 } }],
  [PRODUCT.clients]: [{ key: { workspaceId: 1, name: 1 } }],
  [PRODUCT.connections]: [{ key: { workspaceId: 1, clientId: 1 } }],
  [PRODUCT.audit]: [{ key: { workspaceId: 1, at: -1, _id: -1 } }, { key: { workspaceId: 1, action: 1, at: -1, _id: -1 } }],
  [PRODUCT.rateLimits]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
};

const productReady = new WeakMap<Db, Promise<void>>();
/** Creates the product indexes once per instance (idempotent; safe on every cold start). */
export function ensureProductIndexes(db: Db): Promise<void> {
  let p = productReady.get(db);
  if (!p) {
    p = Promise.all(Object.entries(PRODUCT_INDEXES).map(([name, specs]) => db.collection(name).createIndexes(specs))).then(() => {});
    productReady.set(db, p);
  }
  return p;
}
