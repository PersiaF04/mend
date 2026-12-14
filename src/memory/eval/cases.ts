/**
 * The fix-memory eval set: 30 labelled failure → fix pairs drawn from lane 0's fixtures
 * and the vendor change records in src/vendors/records, plus near-miss distractors.
 * Each pair has two texts written differently on purpose: `past` is how the earlier
 * break was worded when its fix was stored, `now` is the new failure we search with.
 * About a third carry no field path, as when the error names no field (410s, 401s).
 */
import type { Failure, Fix } from "../../core/types.ts";

export interface EvalCase {
  id: string;
  vendor: string;
  from: string;
  to: string;
  /** The stored fix's error text (goes into its searchText). */
  past: string;
  /** The new failure's message (the query). */
  now: string;
  /** False when the failure names no field path, so only the message is searched. */
  path: boolean;
}

type Row = [id: string, vendor: string, from: string, to: string, past: string, now: string, path?: boolean];

const rows: Row[] = [
  ["stripe-invoice-subscription", "stripe", "invoice.subscription", "invoice.parent.subscription_details.subscription", "Renewal deal has no subscription id, invoice.subscription undefined", "Cannot read subscription from invoice.paid event on API version 2025-03-31.basil"],
  ["stripe-period-end", "stripe", "subscription.current_period_end", "items.data[].current_period_end", "renewal date is empty, subscription.current_period_end missing", "Next billing date is NaN after the account moved to 2025-03-31.basil"],
  ["slack-channels-history", "slack", "channels.history", "conversations.history", "method_deprecated calling channels.history", "Slack responded method_deprecated: channels.history is retired, read the channel another way"],
  ["slack-im-open", "slack", "im.open", "conversations.open", "im.open returns method_deprecated", "could not open a direct message: method_deprecated"],
  ["slack-groups-list", "slack", "groups.list", "conversations.list", "private channel list fails on groups.list", "listing private channels failed with method_deprecated"],
  ["notion-parent-db", "notion", "parent.database_id", "parent.data_source_id", "create page rejected: parent.database_id not accepted", "validation_error creating a page: parent must name a data source"],
  ["notion-db-query", "notion", "POST /v1/databases/:database_id/query", "POST /v1/data_sources/:data_source_id/query", "database query fails, multiple data sources", "Notion query step returns 400 because the database now has several data sources", false],
  ["notion-relation", "notion", "relation.database_id", "relation.data_source_id", "relation property database_id is undefined", "relation column lost its target database id after the Notion API upgrade"],
  ["openai-runs", "openai", "beta.threads.runs", "responses", "Assistants runs endpoint deprecated", "creating a run on a thread returns 404 now that the Assistants API is shut down", false],
  ["openai-thread-id", "openai", "run.thread_id", "response.conversation", "thread_id missing from run", "conversation id is empty when mapping the AI reply"],
  ["openai-beta-header", "openai", "headers.OpenAI-Beta", "null", "OpenAI-Beta assistants=v2 header rejected", "request rejected: unknown beta header assistants=v2"],
  ["sendgrid-v2-send", "sendgrid", "POST /api/mail.send.json", "POST /v3/mail/send", "v2 mail.send.json endpoint retired", "SendGrid legacy mail endpoint returns 410 Gone, email not sent", false],
  ["sendgrid-to", "sendgrid", "to", "personalizations[].to[].email", "to must be inside personalizations", "The personalizations field is required and must have at least one recipient", false],
  ["sendgrid-html", "sendgrid", "html", "content[].value", "html body moved to content array", "email body empty: content value of type text/html is required", false],
  ["shopify-body-html", "shopify", "product.body_html", "product.descriptionHtml", "product.body_html undefined in GraphQL product", "product description blank after the store switched to the GraphQL Admin API"],
  ["shopify-images", "shopify", "product.images", "product.media", "product.images missing, use media", "image gallery empty on synced products"],
  ["shopify-rest-products", "shopify", "GET /admin/api/{version}/products.json", "POST /admin/api/{version}/graphql.json (products)", "REST products.json deprecated", "404 on /admin/api/2025-01/products.json, product list sync stopped", false],
  ["hubspot-pipeline-id", "hubspot", "pipeline.pipelineId", "pipeline.id", "pipeline.pipelineId undefined on v3 pipeline", "deal pipeline id is undefined after moving to CRM v3 pipelines"],
  ["hubspot-stage-id", "hubspot", "stage.stageId", "stage.id", "stage.stageId undefined", "deal stage id empty, stage lookup returned nothing"],
  ["hubspot-pipelines-v1", "hubspot", "/crm-pipelines/v1/pipelines/{objectType}", "/crm/v3/pipelines/{objectType}", "crm-pipelines v1 endpoint sunset", "HubSpot pipelines request 404s on the old v1 endpoint", false],
  ["graph-tenant-id", "microsoft-graph", "alert.azureTenantId", "alert.tenantId", "alert.azureTenantId missing on alerts_v2", "security alert has no tenant id after migrating"],
  ["graph-closed", "microsoft-graph", "alert.closedDateTime", "alert.resolvedDateTime", "alert.closedDateTime undefined", "closed date blank on resolved security alerts"],
  ["graph-alerts-v1", "microsoft-graph", "/v1.0/security/alerts", "/v1.0/security/alerts_v2", "legacy security alerts API retired", "GET security alerts returns 410: the legacy alerts API has been retired", false],
  ["airtable-api-key", "airtable", "query.api_key", "headers.Authorization", "api_key query parameter no longer supported", "Airtable 401 AUTHENTICATION_REQUIRED: API keys are no longer accepted, use a personal access token", false],
  ["twilio-whatsapp-body", "twilio", "Messages.Body", "Messages.ContentSid", "freeform WhatsApp Body rejected outside session, use template ContentSid", "error 63016: failed to send freeform message outside the allowed window"],
  ["sheets-v3-list", "google-sheets", "feeds.list.entry", "spreadsheets.values.get", "Sheets v3 list feed shut down", "spreadsheet rows request returns 410 Gone from the old feeds URL", false],
  ["xero-transactions", "xero", "accounting.transactions", "accounting.invoices accounting.payments accounting.banktransactions", "broad accounting.transactions scope deprecated", "invalid_scope when connecting Xero for invoices"],
  ["meta-graph-v18", "meta", "https://graph.facebook.com/v18.0", "https://graph.facebook.com/v27.0", "Graph API v18.0 is deprecated", "(#2635) You are calling a deprecated version of the Graph API, please update", false],
  ["salesforce-v21", "salesforce", "/services/data/v21.0", "/services/data/v41.0", "API version 21.0 retired", "UNSUPPORTED_API_VERSION: the requested Salesforce REST version is no longer supported"],
  ["graph-incident-ids", "microsoft-graph", "alert.incidentIds", "alert.incidentId", "alert.incidentIds array gone, single incidentId", "incident ids list missing on the new alerts resource"],
];

/** Near misses that share vendor, words or target with a real pair, but are the wrong fix. */
const distractors: Row[] = [
  ["stripe-period-start", "stripe", "subscription.current_period_start", "items.data[].current_period_start", "billing period start missing, subscription.current_period_start undefined", ""],
  ["stripe-invoice-naive", "stripe", "invoice.subscription", "invoice.parent.subscription_details.subscription (rename only, no parent.type check)", "naive rename of invoice subscription; fails on one-off invoices", ""],
  ["slack-channels-list", "slack", "channels.list", "conversations.list", "channels.list returns method_deprecated", ""],
  ["sendgrid-text", "sendgrid", "text", "content[].value", "text body moved to content array", ""],
  ["notion-db-props", "notion", "database.properties", "data_source.properties", "database.properties undefined, properties live on the data source", ""],
  ["openai-assistants", "openai", "beta.assistants", "responses.create", "assistants create deprecated", ""],
  ["graph-last-modified", "microsoft-graph", "alert.lastModifiedDateTime", "alert.lastUpdateDateTime", "alert.lastModifiedDateTime undefined", ""],
  ["hubspot-pipeline-active", "hubspot", "pipeline.active", "pipeline.archived", "pipeline.active missing, use archived", ""],
  ["sheets-v3-cells", "google-sheets", "feeds.cells.entry", "spreadsheets.values.batchGet", "Sheets v3 cells feed shut down", ""],
  ["salesforce-soap-21", "salesforce", "/services/Soap/u/21.0", "/services/Soap/u/41.0", "SOAP API version 21.0 retired", ""],
];

const toCase = ([id, vendor, from, to, past, now, path = true]: Row): EvalCase => ({ id, vendor, from, to, past, now, path });

export const EVAL_CASES: EvalCase[] = rows.map(toCase);

/** The fix memory under test: one stored fix per pair, plus the distractors. */
export const EVAL_FIXES: Pick<Fix, "_id" | "summary" | "searchText">[] = [...rows, ...distractors].map(toCase).map((c) => ({
  _id: `fix-${c.id}`,
  summary: `${c.vendor}: read ${c.to} instead of ${c.from}.`,
  searchText: `${c.vendor} ${c.from} ${c.past} -> ${c.to}`,
}));

/** The failure we search with: its message, plus the field path when the error names one. */
export function evalFailure(c: EvalCase): Pick<Failure, "message" | "fieldPath" | "vendor"> {
  return { message: c.now, vendor: c.vendor, ...(c.path && { fieldPath: c.from }) };
}
