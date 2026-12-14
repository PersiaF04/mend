import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { microsoftGraphSecurityAlertsV1 } from "../../src/vendors/records/microsoft-graph.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);

test("registers microsoft-graph-security-alerts-v1-retirement on import", () => {
  const registered = changeFor("microsoft-graph-security-alerts-v1-retirement");
  assert.equal(registered, microsoftGraphSecurityAlertsV1);
  assert.ok(allChanges().includes(microsoftGraphSecurityAlertsV1));
});

test("records verified Microsoft Graph deprecation and retirement dates", () => {
  assert.equal(microsoftGraphSecurityAlertsV1.vendor, "Microsoft Graph");
  assert.equal(microsoftGraphSecurityAlertsV1.announcedAt, "2024-04-16");
  assert.equal(microsoftGraphSecurityAlertsV1.effectiveAt, "2026-10-15");
  assert.match(microsoftGraphSecurityAlertsV1.announcedAt, ISO_DATE);
  assert.match(microsoftGraphSecurityAlertsV1.effectiveAt, ISO_DATE);
  assert.ok(microsoftGraphSecurityAlertsV1.announcedAt < microsoftGraphSecurityAlertsV1.effectiveAt);

  const url = new URL(microsoftGraphSecurityAlertsV1.changelogUrl);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "learn.microsoft.com");
  assert.equal(url.pathname, "/en-us/graph/alertsv1-alertsv2-migration");
});

test("maps legacy /security/alerts endpoints and fields to alerts_v2", () => {
  const byFrom = new Map(microsoftGraphSecurityAlertsV1.replacements.map((r) => [r.from, r]));

  assert.equal(byFrom.get("/v1.0/security/alerts")?.to, "/v1.0/security/alerts_v2");
  assert.equal(byFrom.get("/v1.0/security/alerts/{id}")?.to, "/v1.0/security/alerts_v2/{id}");
  assert.equal(byFrom.get("alert.azureTenantId")?.to, "alert.tenantId");
  assert.equal(byFrom.get("alert.lastModifiedDateTime")?.to, "alert.lastUpdateDateTime");
  assert.equal(byFrom.get("alert.closedDateTime")?.to, "alert.resolvedDateTime");
  assert.equal(byFrom.get("alert.incidentIds")?.kind, "type-change");
  assert.equal(byFrom.get("alert.userStates")?.to, "alert.evidence");
  assert.equal(byFrom.get("alert.confidence")?.to, null);
  assert.equal(byFrom.get("alert.confidence")?.kind, "remove");

  for (const replacement of microsoftGraphSecurityAlertsV1.replacements) {
    assert.ok(replacement.from.length > 0);
    assert.ok(VALID_KINDS.has(replacement.kind));
  }
});

test("covers all three automation platforms", () => {
  assert.deepEqual(microsoftGraphSecurityAlertsV1.platforms, ["n8n", "make", "zapier"]);
});
