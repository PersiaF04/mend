/** Renders docs/architecture/overview.excalidraw: the model as hand-drawn bands (Virgil, rough strokes). */
import { createHash } from "node:crypto";
import { elements, type Model } from "./model.ts";

const SLOT = 230, BOX_W = 190, BOX_H = 110, BAND_H = 190, BAND_GAP = 110, LEFT = 170, TOP = 90;
/** Twin arrows sit this far apart, wider than a wrapped 16-character label, so their labels don't overlap. */
const TWIN = 130;
const FILL: Record<string, string> = { person: "#ffec99", external: "#e9ecef", container: "#a5d8ff", store: "#b2f2bb" };
const BAND_FILL = ["#fff9db", "#f8f9fa", "#e7f5ff", "#ebfbee"];

const seed = (s: string) => createHash("sha1").update(s).digest().readUInt32BE(0) % 2 ** 31;
const base = (id: string, type: string, x: number, y: number, w: number, h: number) => ({
  id, type, x, y, width: w, height: h, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent",
  fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [] as string[],
  frameId: null, roundness: null as null | { type: number }, seed: seed(id), version: 1, versionNonce: seed(id + "v"),
  isDeleted: false, boundElements: [] as { type: string; id: string }[], updated: 1, link: null, locked: false,
});

/** Virgil is about 0.55em per character; Excalidraw re-measures on edit. */
function text(id: string, s: string, cx: number, cy: number, size: number, containerId: string | null = null, align = "center") {
  const lines = s.split("\n");
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.55, h = lines.length * size * 1.25;
  return { ...base(id, "text", align === "left" ? cx : cx - w / 2, cy - h / 2, w, h), text: s, originalText: s, fontSize: size,
    fontFamily: 1, textAlign: align, verticalAlign: "middle", containerId, autoResize: true, lineHeight: 1.25 };
}

function wrap(s: string, width: number): string {
  const out: string[] = [];
  for (const word of s.split(" ")) {
    const last = out.length - 1;
    if (last >= 0 && (out[last] + " " + word).length <= width) out[last] += " " + word;
    else out.push(word);
  }
  return out.join("\n");
}

/** Where the segment from a box's centre towards (tx, ty) leaves the box, plus a small gap. */
function edge(b: { x: number; y: number }, tx: number, ty: number, ox = 0, oy = 0) {
  const cx = b.x + BOX_W / 2 + ox, cy = b.y + BOX_H / 2 + oy, dx = tx - cx, dy = ty - cy;
  const t = Math.min(Math.abs((BOX_W / 2 + 6) / (dx || 1e-9)), Math.abs((BOX_H / 2 + 6) / (dy || 1e-9)));
  return [cx + dx * t, cy + dy * t];
}

export function renderOverview(m: Model): string {
  const all = elements(m), out: object[] = [], boxes: object[] = [], labels: object[] = [];
  const pos = new Map<string, { x: number; y: number; el: ReturnType<typeof base>; band: number }>();
  const slots = Math.max(...m.overview.bands.map((b) => b.ids.length));
  const width = slots * SLOT;
  out.push(text("title", m.overview.title, LEFT, TOP / 2 - 10, 28, null, "left"));
  m.overview.bands.forEach((band, i) => {
    const y = TOP + i * (BAND_H + BAND_GAP);
    out.push({ ...base(`band-${i}`, "rectangle", 20, y, LEFT + width, BAND_H), backgroundColor: BAND_FILL[i % 4],
      strokeStyle: "dashed", roughness: 2, opacity: 70 });
    out.push(text(`band-${i}-label`, band.name.replace(" ", "\n"), 40, y + BAND_H / 2, 24, null, "left"));
    const x0 = LEFT + (width - band.ids.length * SLOT) / 2 + (SLOT - BOX_W) / 2;
    band.ids.forEach((id, j) => {
      if (id === "_") return;
      const e = all.get(id)!, x = x0 + j * SLOT, by = y + (BAND_H - BOX_H) / 2;
      const el = { ...base(id, "rectangle", x, by, BOX_W, BOX_H), backgroundColor: FILL[e.kind], roundness: { type: 3 } };
      const t = text(`${id}-text`, `${e.name}\n${wrap(e.description, 26)}`.split("\n").slice(0, 5).join("\n"), x + BOX_W / 2, by + BOX_H / 2, 13, id);
      el.boundElements.push({ type: "text", id: t.id });
      boxes.push(el, t);
      pos.set(id, { x, y: by, el, band: i });
    });
  });
  const rels = new Map(m.containers_rel.map((r) => [r.id!, r]));
  const drawn = m.overview.arrows.map((id) => rels.get(id)!).filter((r) => pos.has(r.from) && pos.has(r.to));
  const pair = (r: { from: string; to: string }) => [r.from, r.to].sort().join("|");
  for (const r of drawn) {
    const a = pos.get(r.from)!, b = pos.get(r.to)!, id = r.id!;
    // Arrows between the same two boxes sit side by side, TWIN px apart, instead of on top of each other.
    const twins = drawn.filter((o) => pair(o) === pair(r)), k = twins.indexOf(r) - (twins.length - 1) / 2;
    const [ax, ay, bx, by] = [a.x + BOX_W / 2, a.y + BOX_H / 2, b.x + BOX_W / 2, b.y + BOX_H / 2];
    const len = Math.hypot(bx - ax, by - ay), ox = (-(by - ay) / len) * TWIN * k * (r.from < r.to ? 1 : -1), oy = ((bx - ax) / len) * TWIN * k * (r.from < r.to ? 1 : -1);
    const [x1, y1] = edge(a, bx + ox, by + oy, ox, oy), [x2, y2] = edge(b, ax + ox, ay + oy, ox, oy);
    const arrow = { ...base(`arrow-${id}`, "arrow", x1, y1, Math.abs(x2 - x1), Math.abs(y2 - y1)),
      strokeStyle: r.style === "event" ? "dashed" : "solid", roughness: 1, roundness: { type: 2 },
      points: [[0, 0], [x2 - x1, y2 - y1]], lastCommittedPoint: null, startArrowhead: null, endArrowhead: "arrow", elbowed: false,
      startBinding: { elementId: r.from, focus: 0, gap: 6 }, endBinding: { elementId: r.to, focus: 0, gap: 6 } };
    // A label between two boxes in one band would hide behind them, so it floats above the arrow instead.
    const sameBand = a.band === b.band;
    const t = { ...text(`arrow-${id}-label`, wrap(r.label, sameBand ? 40 : 16), (x1 + x2) / 2, sameBand ? Math.min(a.y, b.y) - 16 : (y1 + y2) / 2, 12, sameBand ? null : arrow.id), backgroundColor: "#ffffff" };
    if (!sameBand) arrow.boundElements.push({ type: "text", id: t.id });
    a.el.boundElements.push({ type: "arrow", id: arrow.id });
    b.el.boundElements.push({ type: "arrow", id: arrow.id });
    out.push(arrow);
    (sameBand ? labels : out).push(t);
  }
  const bottom = TOP + m.overview.bands.length * (BAND_H + BAND_GAP) - BAND_GAP;
  labels.push(text("note", m.overview.note, LEFT, bottom + 40, 16, null, "left"));
  const scene = { type: "excalidraw", version: 2, source: "scripts/diagrams (npm run diagrams)", elements: [...out, ...boxes, ...labels],
    appState: { viewBackgroundColor: "#ffffff", gridSize: null }, files: {} };
  return JSON.stringify(scene, null, 1) + "\n";
}
