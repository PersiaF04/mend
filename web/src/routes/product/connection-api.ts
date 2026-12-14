/** Real product API (#149) for the connection detail page; the session cookie rides same-origin. */
import type { Client, ConnectionView } from "@core/types";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { "content-type": "application/json" }, ...init });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `the server answered ${res.status}`);
  }
  return (await res.json()) as T;
}

// The API has no GET /api/connections/:id yet (#149) — the page picks it out of the list.
export async function findConnection(id: string): Promise<ConnectionView | undefined> {
  return (await call<ConnectionView[]>("/api/connections")).find((c) => c._id === id);
}

export const clientName = async (id: string) => (await call<Client>(`/api/clients/${id}`)).name;

export const testConnection = (id: string) => call<ConnectionView>(`/api/connections/${id}/test`, { method: "POST" });

export const rotateKey = (id: string, apiKey: string) =>
  call<ConnectionView>(`/api/connections/${id}`, { method: "PATCH", body: JSON.stringify({ apiKey }) });
