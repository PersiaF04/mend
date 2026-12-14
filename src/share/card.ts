/**
 * The "fix proven" share card (#385): a 1200x630 SVG made on the server with satori, for
 * og:image and for pasting into a client chat. Fonts go in as TrueType ArrayBuffers
 * (never WOFF2, which satori can't read). Colours are design/mend.css tokens as hex.
 */
import satori from "satori";
import { ONEST_400_TTF, ONEST_800_TTF } from "./fonts/onest.ts";

export interface ProvenCard {
  client: string;
  workflow: string;
  summary: string;
  replayed: number;
  passed: number;
  approvedBy: string;
  approvedAt: Date;
}

const T = { ground: "#172a4e", surface: "#23375d", ink: "#f0f6fc", ink2: "#c1cfe2", rule: "#485b7d", thread: "#fec348", held: "#7be19a", torn: "#fb817a" };
export const CARD = { width: 1200, height: 630 } as const;

const toArrayBuffer = (b64: string): ArrayBuffer => {
  const buf = Buffer.from(b64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
};
let fonts: { name: string; data: ArrayBuffer; weight: 400 | 800; style: "normal" }[] | undefined;
const loadFonts = () =>
  (fonts ??= [
    { name: "Onest", data: toArrayBuffer(ONEST_400_TTF), weight: 400, style: "normal" },
    { name: "Onest", data: toArrayBuffer(ONEST_800_TTF), weight: 800, style: "normal" },
  ]);

type Node = { type: string; props: { style?: Record<string, unknown>; children?: unknown } };
const el = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node => ({
  type,
  props: { style: { display: "flex", ...style }, children: children.length === 1 ? children[0] : children },
});
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function cardTree(c: ProvenCard): Node {
  const allPassed = c.passed === c.replayed && c.replayed > 0;
  return el(
    "div",
    { width: "100%", height: "100%", flexDirection: "column", justifyContent: "space-between", padding: 64, background: T.ground, color: T.ink, fontFamily: "Onest", borderBottom: `12px solid ${T.thread}` },
    el(
      "div",
      { alignItems: "center", justifyContent: "space-between", fontSize: 28, color: T.ink2 },
      el("div", { fontWeight: 800, color: T.ink }, "mend"),
      el("div", {}, clip(c.client, 40)),
    ),
    el(
      "div",
      { flexDirection: "column", gap: 20 },
      el("div", { fontSize: 30, fontWeight: 800, color: allPassed ? T.held : T.torn, letterSpacing: 2 }, allPassed ? "FIX PROVEN" : "FIX NOT PROVEN"),
      el("div", { fontSize: 64, fontWeight: 800, lineHeight: 1.1 }, clip(c.workflow, 48)),
      el("div", { fontSize: 32, color: T.ink2, lineHeight: 1.3 }, clip(c.summary, 110)),
    ),
    el(
      "div",
      { alignItems: "center", gap: 24, fontSize: 28 },
      el("div", { padding: "12px 24px", borderRadius: 999, background: T.surface, border: `2px solid ${T.rule}` }, `${c.passed}/${c.replayed} recorded runs passed`),
      el("div", { color: T.ink2 }, clip(`Approved by ${c.approvedBy}, ${day(c.approvedAt)}`, 56)),
    ),
  );
}

/** The card as an SVG string; text is drawn as paths, so it needs no fonts to view. */
export function renderCardSvg(c: ProvenCard): Promise<string> {
  return satori(cardTree(c) as unknown as Parameters<typeof satori>[0], { ...CARD, fonts: loadFonts() });
}
