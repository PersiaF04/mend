import { registerChange } from "../registry.ts";
import type { VendorChangeRecord } from "../types.ts";

/**
 * Google Sheets API v4 behavioral quirks vs v3 that break automations.
 * v4 launched 2016-05-18 (Google I/O 2016) and became mandatory when v3
 * turned down on 2021-08-02.
 */
export const googleSheetsV4Quirks: VendorChangeRecord = {
  id: "google-sheets-v4-quirks",
  vendor: "google-sheets",
  title: "Google Sheets API v4 quirks (grid data, date serials, A1 ranges, value writes)",
  announcedAt: "2016-05-18",
  effectiveAt: "2021-08-02",
  changelogUrl: "https://developers.google.com/workspace/sheets/api/guides/values",
  replacements: [
    {
      from: "spreadsheets.get.sheets[].data",
      to: "spreadsheets.get?includeGridData=true",
      kind: "move",
      guard: "omitted by default in v4; set includeGridData=true (ignored when a fields mask is set)",
    },
    {
      from: "values.dateString",
      to: "values.dateSerialNumber",
      kind: "type-change",
      guard: "with valueRenderOption=UNFORMATTED_VALUE, dateTimeRenderOption defaults to SERIAL_NUMBER (days since 1899-12-30); pass FORMATTED_STRING or convert serial",
    },
    {
      from: "cells.R1C1",
      to: "values.range(A1)",
      kind: "rename",
      guard: "values endpoints require A1 notation (single-quote sheet titles with spaces/special chars); omitting sheet name targets the first visible sheet",
    },
    {
      from: "list.entry.gsx:*",
      to: "ValueRange.values[row][col]",
      kind: "type-change",
      guard: "v4 returns positional 2D arrays with trailing empty rows and cells omitted; map header row 0 and guard missing trailing indices",
    },
    {
      from: "feeds.list.sq",
      to: null,
      kind: "remove",
      guard: "v4 values.get has no server-side sq filter, orderby, or reverse params; filter and sort rows client-side",
    },
    {
      from: "cells.inputValue",
      to: "spreadsheets.values.update?valueInputOption=USER_ENTERED",
      kind: "type-change",
      guard: "valueInputOption is required in v4; RAW stores '=1+2' and dates as literal strings instead of evaluating formulas or parsing dates",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(googleSheetsV4Quirks);
