// @vitest-environment node
// #687: the audience is an agency owner, not an engineer. These words may never appear
// in user-visible copy on the main views — technical proof lives behind Show details.
// Scans JSX text and string literals (comments and code identifiers are ignored).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const BANNED: [RegExp, string][] = [
  [/\$vectorSearch/i, "$vectorSearch"],
  [/\bHMAC\b/i, "HMAC"],
  [/\breplay/i, "replay"],
  [/\bchange\s+stream\b/i, "change stream"],
  [/\bpayload/i, "payload"],
  [/\bfield\s+path\b/i, "field path"],
  [/\bincident\s+id\b/i, "incident ID"],
  [/\bJSON\b/, "JSON"],
];

// Main views this lane owns; other lanes' screens are covered by notes on their issues.
const VIEWS = [
  "../App.tsx",
  "../components/shell/Shell.tsx",
  "../components/product/EmptyState.tsx",
  "../components/product/ErrorState.tsx",
  "../components/product/LoadingState.tsx",
  "../components/product/NewWorkspaceEmpty.tsx",
  "../components/product/RoleGate.tsx",
  "../components/ui/Button.tsx",
  "../components/ui/Dialog.tsx",
  "../components/ui/Drawer.tsx",
  "../components/ui/EmptyState.tsx",
  "../components/ui/Field.tsx",
  "../components/ui/Skeleton.tsx",
  "../components/ui/Table.tsx",
  "../components/ui/Toast.tsx",
  "../routes/product/clients.tsx",
  "../routes/product/client-detail.tsx",
  "../routes/product/workflows.tsx",
  "../routes/product/activity.tsx",
  "../routes/product/connections.tsx",
  "../routes/product/connections/detail.tsx",
  "../routes/product/NotFound.tsx",
  "../routes/product/sign-in.tsx",
  "../routes/product/InviteAccept.tsx",
  "../routes/product/Profile.tsx",
  "../routes/product/onboarding/client.tsx",
  "../routes/product/onboarding/connect.tsx",
  "../routes/product/onboarding/scan.tsx",
  "../routes/product/onboarding/workspace.tsx",
  "../routes/product/onboarding/ResumeBanner.tsx",
  "../routes/product/settings/danger.tsx",
  "../routes/product/settings/invite.tsx",
  "../routes/product/settings/members.tsx",
  "../routes/product/settings/nav.tsx",
  "../routes/product/settings/notifications.tsx",
  "../routes/product/settings/policy.tsx",
  "../routes/demo/Map.tsx",
  "../routes/demo/StageBreak.tsx",
  "../routes/demo/StageQr.tsx",
  "../routes/demo/Ship.tsx",
  "../routes/demo/Approve.tsx",
  "../routes/demo/Approvals.tsx",
];

/** Text a user can read: JSX text nodes plus the inside of string literals. */
function visibleText(src: string): string[] {
  const noComments = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/[^\n"]*/gm, "$1");
  const inStrings = [...noComments.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]);
  const inJsx = [...noComments.matchAll(/>\s*([^<>{]+?)\s*</g)].map((m) => m[1]);
  return inStrings.concat(inJsx);
}

describe("plain words (#687)", () => {
  for (const file of VIEWS) {
    it(file.replace("../", ""), () => {
      const src = readFileSync(new URL(file, import.meta.url), "utf8");
      for (const text of visibleText(src)) {
        for (const [re, word] of BANNED) {
          expect(text, `${file}: "${word}" stays behind Show details`).not.toMatch(re);
        }
      }
    });
  }
});
