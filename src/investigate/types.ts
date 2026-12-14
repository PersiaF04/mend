import { z } from "zod";
import type { Investigation } from "../core/types.ts";

/** The core Investigation (src/core/types.ts) with the evidence quote AutoCua always yields. */
export type AutocuaInvestigation = Investigation & { quote: string };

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
