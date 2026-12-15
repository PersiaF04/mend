import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import type { Client, Workflow } from "@core/types";
import { useApi } from "../../lib/useApi.ts";
import styles from "./CommandPalette.module.css";

const PAGES = [
  { name: "Home", to: "/" },
  { name: "Clients", to: "/clients" },
  { name: "Workflows", to: "/workflows" },
  { name: "Connections", to: "/connections" },
  { name: "Activity", to: "/activity" },
  { name: "Settings", to: "/settings/members" },
];

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

interface SearchHit { _id?: string; summary?: string; searchText?: string; workflowId?: string }

/** #458 — the command palette: K (or the Search button) opens it; type to jump to
 * pages, clients, workflows, or a remembered fix via /api/search. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { data: clients } = useApi<Client[]>("/api/clients", []);
  const { data: workflows } = useApi<Workflow[]>("/api/workflows", []);
  const { data: hits } = useApi<{ results: SearchHit[] }>(open && query ? `/api/search?q=${encodeURIComponent(query)}` : null, { results: [] });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (to: string) => { setOpen(false); setQuery(""); navigate(to); };

  return (
    <>
      <button type="button" className={styles.searchBtn} aria-label="Search Mend" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <kbd className={styles.kbd}>K</kbd>
      </button>
      {open && (
        <div className={styles.overlay} onClick={() => setOpen(false)}>
          <div className={styles.card} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search Mend">
            <Command label="Search Mend">
              <Command.Input className={styles.input} placeholder="Clients, workflows, remembered fixes…" value={query} onValueChange={setQuery} autoFocus />
              <Command.List className={styles.list}>
                <Command.Empty className={styles.empty}>Nothing matches.</Command.Empty>
                <Command.Group heading="Go to">
                  {PAGES.map((p) => (
                    <Command.Item key={p.to} className={styles.item} value={`page ${p.name}`} onSelect={() => go(p.to)}>{p.name}</Command.Item>
                  ))}
                </Command.Group>
                {clients.length > 0 && (
                  <Command.Group heading="Clients">
                    {clients.map((c) => (
                      <Command.Item key={c._id} className={styles.item} value={`client ${c.name}`} onSelect={() => go(`/clients/${encodeURIComponent(c._id)}`)}>{c.name}</Command.Item>
                    ))}
                  </Command.Group>
                )}
                {workflows.length > 0 && (
                  <Command.Group heading="Workflows">
                    {workflows.map((w) => (
                      <Command.Item key={w._id} className={styles.item} value={`workflow ${w.name} ${w.client}`} onSelect={() => go("/workflows")}>{w.name}<span className={styles.meta}>{w.client}</span></Command.Item>
                    ))}
                  </Command.Group>
                )}
                {hits.results.length > 0 && (
                  <Command.Group heading="Remembered fixes">
                    {hits.results.slice(0, 5).map((h, i) => (
                      <Command.Item key={h._id ?? i} className={styles.item} value={`fix ${h.summary ?? h.searchText ?? i}`} onSelect={() => go("/activity")}>{h.summary ?? h.searchText ?? "A fix Mend remembers"}</Command.Item>
                    ))}
                  </Command.Group>
                )}
              </Command.List>
            </Command>
          </div>
        </div>
      )}
    </>
  );
}
