/**
 * The agent the server and the approve lane call. With MONGODB_URI set, its
 * state is parked in Atlas through MongoDBSaver, so an incident started in one
 * process can be approved from another (or after a restart). Without it,
 * MemorySaver keeps state in this process only.
 */
import { MemorySaver, type BaseCheckpointSaver } from "@langchain/langgraph";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { MongoClient } from "mongodb";
import { mongoClientOptions } from "../core/timeouts.ts";
import { createAgent, type Agent } from "./agent.ts";
import { demoPorts } from "./demo-ports.ts";
import type { AgentPorts, Decision } from "./ports.ts";

export interface Checkpointer {
  checkpointer: BaseCheckpointSaver;
  close(): Promise<void>;
}

/** MongoDBSaver on `uri` (collections set up on first use), else MemorySaver. */
export async function openCheckpointer(uri = process.env.MONGODB_URI, dbName = "mend"): Promise<Checkpointer> {
  if (!uri) return { checkpointer: new MemorySaver(), close: async () => {} };
  const client = await new MongoClient(uri, mongoClientOptions()).connect();
  const saver = new MongoDBSaver({ client, dbName });
  await saver.setup();
  return { checkpointer: saver, close: () => client.close() };
}

let current: Promise<Agent & Checkpointer> | undefined;

/** The shared agent, opened once on first use. */
export function defaultAgent(ports: AgentPorts = demoPorts): Promise<Agent & Checkpointer> {
  current ??= openCheckpointer().then((c) => ({ ...createAgent(ports, c.checkpointer), ...c }));
  return current;
}

export const startIncident = async (changeId: string, threadId?: string) => (await defaultAgent()).startIncident(changeId, threadId);
export const resume = async (threadId: string, decision: Decision) => (await defaultAgent()).resume(threadId, decision);
export const getState = async (threadId: string) => (await defaultAgent()).getState(threadId);

/** Closes the Mongo connection so the process can exit. */
export async function closeAgent(): Promise<void> {
  const agent = current;
  current = undefined;
  if (agent) await (await agent).close();
}
