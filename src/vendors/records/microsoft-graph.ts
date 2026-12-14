import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

const replacements: FieldReplacement[] = [
  {
    from: "/v1.0/security/alerts",
    to: "/v1.0/security/alerts_v2",
    kind: "move",
    guard: "Replace SecurityEvents.Read.All with SecurityAlert.Read.All",
  },
  {
    from: "/v1.0/security/alerts/{id}",
    to: "/v1.0/security/alerts_v2/{id}",
    kind: "move",
    guard: "Replace SecurityEvents.ReadWrite.All with SecurityAlert.ReadWrite.All for PATCH",
  },
  {
    from: "alert.azureTenantId",
    to: "alert.tenantId",
    kind: "rename",
  },
  {
    from: "alert.lastModifiedDateTime",
    to: "alert.lastUpdateDateTime",
    kind: "rename",
  },
  {
    from: "alert.closedDateTime",
    to: "alert.resolvedDateTime",
    kind: "rename",
  },
  {
    from: "alert.activityGroupName",
    to: "alert.actorDisplayName",
    kind: "rename",
  },
  {
    from: "alert.incidentIds",
    to: "alert.incidentId",
    kind: "type-change",
    guard: "Legacy incidentIds[] array becomes a single scalar incidentId string",
  },
  {
    from: "alert.userStates",
    to: "alert.evidence",
    kind: "move",
    guard: "Filter evidence by @odata.type === '#microsoft.graph.security.userEvidence'",
  },
  {
    from: "alert.hostStates",
    to: "alert.evidence",
    kind: "move",
    guard: "Filter evidence by @odata.type === '#microsoft.graph.security.deviceEvidence'",
  },
  {
    from: "alert.confidence",
    to: null,
    kind: "remove",
    guard: "Use evidence-level verdict values such as suspicious or malicious",
  },
];

/** Microsoft Graph legacy security alerts v1 retirement (announced 2024-04-16, retired 2026-10-15). */
export const microsoftGraphSecurityAlertsV1: VendorChangeRecord = {
  id: "microsoft-graph-security-alerts-v1-retirement",
  vendor: "Microsoft Graph",
  title: "Microsoft Graph retires legacy /security/alerts v1 API (migrate to /security/alerts_v2)",
  announcedAt: "2024-04-16",
  effectiveAt: "2026-10-15",
  changelogUrl: "https://learn.microsoft.com/en-us/graph/alertsv1-alertsv2-migration",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(microsoftGraphSecurityAlertsV1);
