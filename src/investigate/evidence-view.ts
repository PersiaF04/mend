import type { Investigation as CoreInvestigation } from "../core/types.ts";
import type { Evidence, EvidenceBundle, InvestigationWithEvidence } from "./evidence.ts";
import type { Investigation as AutocuaInvestigation } from "./types.ts";

export const DEFAULT_MAX_TITLE_LENGTH = 80;

export interface EvidenceView {
  displayTitle: string;
  answer: string;
  sourceUrl: string;
  quote: string;
  screenshotPath: string | null;
  capturedAt: string;
}

export interface EvidenceViewOptions {
  displayTitle?: string;
  maxTitleLength?: number;
}

export type CompletedInvestigation =
  | InvestigationWithEvidence
  | EvidenceBundle
  | (Pick<CoreInvestigation, "answer" | "sourceUrl"> &
      Partial<Omit<CoreInvestigation, "answer" | "sourceUrl">> & { quote?: string; evidence?: Evidence })
  | (AutocuaInvestigation & { question?: string; evidence?: Evidence });

export type EvidenceSource = EvidenceBundle | Evidence;

function isBundle(value: EvidenceSource): value is EvidenceBundle {
  return "evidence" in value;
}

function assertHttpUrl(value: string): string {
  const trimmed = value.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`sourceUrl must use http or https: ${value}`);
  }
  return trimmed;
}

function truncateTitle(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function buildDisplayTitle(sourceUrl: string, question?: string, options: EvidenceViewOptions = {}): string {
  const maxLength = Math.max(8, options.maxTitleLength ?? DEFAULT_MAX_TITLE_LENGTH);
  const override = options.displayTitle?.trim();
  if (override) return truncateTitle(override, maxLength);

  const q = question?.replace(/\s+/g, " ").trim();
  if (q) return truncateTitle(q[0]!.toUpperCase() + q.slice(1), maxLength);

  const parsed = new URL(sourceUrl);
  const path = parsed.pathname.replace(/^\/+|\/+$/g, "");
  return truncateTitle(path ? `${parsed.hostname} — ${path}` : parsed.hostname, maxLength);
}

export function toEvidenceView(
  investigation: CompletedInvestigation,
  evidenceSource?: EvidenceSource,
  options: EvidenceViewOptions = {},
): EvidenceView {
  const bundle = evidenceSource && isBundle(evidenceSource) ? evidenceSource : undefined;
  const evidence = bundle?.evidence ?? (evidenceSource && !isBundle(evidenceSource) ? evidenceSource : investigation.evidence);
  if (!evidence) throw new Error("Evidence is required");

  const answer = (investigation.answer || bundle?.answer || "").trim();
  if (!answer) throw new Error("Investigation answer is required");
  const quote = (investigation.quote || bundle?.quote || "").trim();
  if (!quote) throw new Error("Evidence quote is required");

  const sourceUrl = assertHttpUrl(investigation.sourceUrl || bundle?.sourceUrl || evidence.url || "");
  const captured = new Date(evidence.capturedAt.trim());
  if (!evidence.capturedAt.trim() || Number.isNaN(captured.getTime())) {
    throw new Error(`Evidence capturedAt must be a valid timestamp: ${evidence.capturedAt}`);
  }

  return {
    displayTitle: buildDisplayTitle(sourceUrl, "question" in investigation ? investigation.question : undefined, options),
    answer,
    sourceUrl,
    quote,
    screenshotPath: evidence.screenshotPath?.trim() || null,
    capturedAt: captured.toISOString(),
  };
}
