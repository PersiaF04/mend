/**
 * The product API's route types (#149). They live in the product layer, not in
 * src/server, so product and auth modules never import the server router (#293).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Db } from "mongodb";
import type { z } from "zod";
import type { Session } from "../auth/session.ts";
import type { Member, Role } from "../core/types.ts";
import type { Resolve } from "./ssrf.ts";

export interface ProductDeps {
  db: Db;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch; // GitHub and platform calls; faked in tests
  resolve?: Resolve; // DNS for the outbound SSRF guard; faked in tests
  now?: () => Date;
}

export interface Ctx extends Required<ProductDeps> {
  req: IncomingMessage;
  res: ServerResponse;
  params: string[];
  url: URL;
  /** The parsed JSON body; a 400 with zod's issues when it doesn't match. */
  body<T>(schema: z.ZodType<T>): Promise<T>;
  /** The session and its member row, with at least `min` role; the demo user is read-only here. */
  auth(min?: Role): Promise<{ session: Session; member: Member }>;
}

export type Route = [method: string, pattern: RegExp, handler: (ctx: Ctx) => Promise<void>];
