import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

const replacements: FieldReplacement[] = [
  {
    from: "POST /v1/databases/:database_id/query",
    to: "POST /v1/data_sources/:data_source_id/query",
    kind: "move",
    guard: "Discover data_source_id via GET /v1/databases/:database_id (data_sources[]) and send Notion-Version: 2025-09-03",
  },
  {
    from: "GET /v1/databases/:database_id",
    to: "GET /v1/data_sources/:data_source_id",
    kind: "move",
    guard: "GET /v1/databases/:database_id returns the container and data_sources[]; fetch schema properties from /v1/data_sources/:data_source_id",
  },
  {
    from: "PATCH /v1/databases/:database_id",
    to: "PATCH /v1/data_sources/:data_source_id",
    kind: "move",
    guard: "Update data source schema properties via /v1/data_sources/:data_source_id using data_source_id",
  },
  {
    from: "parent.database_id",
    to: "parent.data_source_id",
    kind: "rename",
    guard: "parent.type === 'data_source_id'",
  },
  {
    from: "relation.database_id",
    to: "relation.data_source_id",
    kind: "rename",
    guard: "Send only data_source_id in relation property write requests on Notion-Version 2025-09-03+",
  },
  {
    from: "database.properties",
    to: "data_source.properties",
    kind: "move",
    guard: "data_source.object === 'data_source'",
  },
];

/**
 * Notion API version 2025-09-03 (announced 2025-08-26) introduces multi-source
 * databases, splitting /v1/databases containers from /v1/data_sources tables
 * and requiring data_source_id for page creation, queries, and relations.
 */
export const notionApi20250903: VendorChangeRecord = {
  id: "notion-api-2025-09-03-data-sources",
  vendor: "Notion",
  title: "Notion API 2025-09-03 moves database operations to data_sources",
  announcedAt: "2025-08-26",
  effectiveAt: "2025-09-03",
  changelogUrl: "https://developers.notion.com/guides/get-started/upgrade-guide-2025-09-03",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(notionApi20250903);
