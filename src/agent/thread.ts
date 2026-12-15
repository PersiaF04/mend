/**
 * Incident thread ids. LangGraph keys `checkpoints` and `checkpoint_writes` only by thread id,
 * so a workspace's threads start with `ws:<id>/`: lifecycle export and delete find them by prefix (#485).
 */
export const workspaceThreadPrefix = (ws: string) => `ws:${ws}/`;

export const incidentThreadId = (changeId: string, stamp: string, ws?: string) =>
  `${ws ? workspaceThreadPrefix(ws) : ""}incident-${changeId}-${stamp}`;
