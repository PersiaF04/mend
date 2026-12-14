import { registerChange } from "../registry.ts";
import type { VendorChangeRecord } from "../types.ts";

/**
 * Google Sheets API v3 (GData XML/Atom feeds) shutdown and migration to v4 JSON API.
 * Announced 2019-09-19 on Google Workspace Updates; all v3 endpoints turned down 2021-08-02.
 */
export const googleSheetsV3: VendorChangeRecord = {
  id: "google-sheets-v3-shutdown",
  vendor: "google-sheets",
  title: "Google Sheets API v3 shutdown (migrate to v4 JSON API)",
  announcedAt: "2019-09-19",
  effectiveAt: "2021-08-02",
  changelogUrl: "https://developers.google.com/workspace/sheets/api/guides/migration",
  replacements: [
    {
      from: "feeds.worksheets.entry",
      to: "spreadsheets.sheets",
      kind: "move",
      guard: "GET /v4/spreadsheets/{spreadsheetId}?includeGridData=false for sheet metadata",
    },
    {
      from: "feeds.list.entry",
      to: "spreadsheets.values.get",
      kind: "move",
      guard: "address rows by A1 notation range instead of v3 list feed rowId",
    },
    {
      from: "feeds.cells.entry",
      to: "spreadsheets.values.batchGet",
      kind: "move",
      guard: "address cells by A1 notation ranges instead of v3 R1C1 cell feed",
    },
    {
      from: "feeds.spreadsheets.entry",
      to: "drive.v3.files.list",
      kind: "move",
      guard: "q=mimeType='application/vnd.google-apps.spreadsheet' (or use Google Picker with drive.file)",
    },
    {
      from: "worksheet.gs:rowCount",
      to: "sheet.properties.gridProperties.rowCount",
      kind: "move",
    },
    {
      from: "worksheet.gs:colCount",
      to: "sheet.properties.gridProperties.columnCount",
      kind: "move",
    },
    {
      from: "feed.visibility",
      to: null,
      kind: "remove",
      guard: "v4 removes public/private path segments; access is enforced via OAuth scopes and sharing",
    },
    {
      from: "feed.projection",
      to: "fields",
      kind: "rename",
      guard: "replace basic/full projection with the v4 partial-response fields query parameter",
    },
    {
      from: "scope.spreadsheets.google.com/feeds",
      to: "https://www.googleapis.com/auth/spreadsheets",
      kind: "rename",
      guard: "prefer spreadsheets.readonly when workflows only read sheet data",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(googleSheetsV3);
