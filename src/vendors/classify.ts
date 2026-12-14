import type { ChangeKind } from "./types.ts";

export interface ClassificationRule {
  readonly kind: ChangeKind;
  readonly patterns: readonly RegExp[];
}

export interface ClassificationResult {
  readonly kind: ChangeKind;
  readonly matched: string;
}

/** Ordered from most specific structural change to bare removal. */
export const CLASSIFICATION_RULES: readonly ClassificationRule[] = [
  {
    kind: "rename",
    patterns: [
      /\brenamed?\s+(?:to|from|as)\b/i,
      /\brenamed?\b[^.;\n]{0,40}\bto\b/i,
      /\bname\s+changed\s+(?:to|from)\b/i,
    ],
  },
  {
    kind: "move",
    patterns: [
      /\bmoved?\s+(?:under|to|into|from)\b/i,
      /\bmoved?\b[^.;\n]{0,40}\b(?:under|to|into)\b/i,
      /\b(?:relocated|nested)\s+(?:under|to|into)\b/i,
    ],
  },
  {
    kind: "type-change",
    patterns: [
      /\bnow\s+returns?\b/i,
      /\b(?:type|format|shape)\s+(?:changed|updated|converted)\b/i,
      /\bchanged?\s+(?:its\s+)?type\b/i,
      /\bchanged?\s+from\s+(?:a\s+|an\s+)?(?:string|number|integer|boolean|object|array|null)\s+to\b/i,
      /\breturns?\s+[^.;\n]{0,30}\s+instead\s+of\b/i,
    ],
  },
  {
    kind: "remove",
    patterns: [
      /\b(?:removed|deleted|dropped|sunset|sunsetted|discontinued|retired)\b/i,
      /\bdeprecated\b/i,
      /\bno\s+longer\s+(?:returned|supported|available|present|included|accepted)\b/i,
    ],
  },
];

export function classifyChangeDetail(text: string): ClassificationResult | null {
  const input = text.trim();
  if (!input) return null;

  for (const rule of CLASSIFICATION_RULES) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(input);
      if (match) return { kind: rule.kind, matched: match[0] };
    }
  }
  return null;
}

export function classifyChange(text: string): ChangeKind | null {
  return classifyChangeDetail(text)?.kind ?? null;
}
