import { z } from "zod";

/**
 * Local Investigation contract matching docs/BRIEF.md.
 * Replaced by the `src/core/types.ts` import once lane 0 part 2 lands.
 */
export const InvestigationSchema = z.object({
  answer: z.string().min(1),
  sourceUrl: z.string().url(),
  quote: z.string().min(1),
});

export type Investigation = z.infer<typeof InvestigationSchema>;

/** Stdout JSON contract of `autocua crawl --json` (PersiaF04/harmony tools/autocua). */
export const AutocuaRawResultSchema = z.object({
  ok: z.boolean(),
  answer: z.string().nullable(),
  url_visited: z.array(z.string()).default([]),
  steps: z.number().int().nonnegative(),
  duration_s: z.number().nonnegative(),
  recording: z.string().nullable().optional(),
  error: z.string().optional(),
});

export type AutocuaRawResult = z.infer<typeof AutocuaRawResultSchema>;
