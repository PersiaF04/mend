import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

const replacements: FieldReplacement[] = [
  {
    from: "accounting.transactions",
    to: "accounting.invoices accounting.payments accounting.banktransactions accounting.manualjournals",
    kind: "move",
    guard: "Re-consent OAuth 2.0 connections with only the granular scopes required; apps created on or after 2026-03-02 already use granular scopes",
  },
  {
    from: "accounting.transactions.read",
    to: "accounting.invoices.read accounting.payments.read accounting.banktransactions.read accounting.manualjournals.read",
    kind: "move",
    guard: "Request only the read-only granular scopes needed for GET endpoints before 2027-09-13",
  },
  {
    from: "accounting.reports.read",
    to: "accounting.reports.aged.read accounting.reports.balancesheet.read accounting.reports.banksummary.read accounting.reports.budgetsummary.read accounting.reports.executivesummary.read accounting.reports.profitandloss.read accounting.reports.trialbalance.read accounting.reports.taxreports.read",
    kind: "move",
    guard: "Replace broad report access with the individual report scopes matching the reports the workflow reads",
  },
];

/**
 * Xero Accounting API broad OAuth 2.0 scopes deprecation (announced 2026-08-06,
 * deadline 2027-09-13). Broad transaction and report scopes are replaced by
 * granular scopes; settings, contacts, attachments, and budgets are unchanged.
 */
export const xeroAccountingBroadScopes: VendorChangeRecord = {
  id: "xero-accounting-broad-scopes-deprecation",
  vendor: "Xero",
  title: "Xero Accounting API replaces broad OAuth 2.0 scopes with granular scopes",
  announcedAt: "2026-08-06",
  effectiveAt: "2027-09-13",
  changelogUrl: "https://developer.xero.com/changelog",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(xeroAccountingBroadScopes);
