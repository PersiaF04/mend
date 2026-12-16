import { useEffect, useRef, useState } from "react";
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

/** #946 — the command palette: K, ⌘K or Ctrl+K (or the Search button) opens a
 * white floating window; type to jump to pages, clients, workflows or a
 * remembered fix via /api/search, or run "Try the demo break". Command.Dialog
 * (Radix) traps focus, closes on Escape and returns focus to the trigger. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** Where focus goes on close: the element focused when the palette opened
   * (the trigger when it was clicked), so Escape lands the user back where
   * they were. Applied after the dialog unmounts, below. */
  const returnTo = useRef<HTMLElement | null>(null);
  const { data: clients } = useApi<Client[]>("/api/clients", []);
  const { data: workflows } = useApi<Workflow[]>("/api/workflows", []);
  const { data: hits } = useApi<{ results: SearchHit[] }>(open && query ? `/api/search?q=${encodeURIComponent(query)}` : null, { results: [] });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || e.altKey) return;
      const chord = e.metaKey || e.ctrlKey; // ⌘K (mac) / Ctrl+K (Windows, Linux)
      if (!chord && typing(e.target)) return; // bare K never fires while typing
      e.preventDefault();
      setOpen((o) => {
        if (!o) returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
        return !o;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onOpenChange = (o: boolean) => { setOpen(o); if (!o) setQuery(""); };
  const go = (to: string) => { onOpenChange(false); navigate(to); };

  // After the dialog has unmounted (Radix's own restore points at the detached
  // input), give focus back to whatever opened the palette.
  useEffect(() => {
    if (open || !returnTo.current) return;
    const el = returnTo.current;
    returnTo.current = null;
    if (el.isConnected) el.focus();
  }, [open]);

  return (
    <>
      <button type="button" ref={triggerRef} className={styles.searchBtn} aria-label="Search Mend" aria-haspopup="dialog" aria-expanded={open} onClick={() => { returnTo.current = triggerRef.current; setOpen(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <kbd className={styles.kbd}>⌘K</kbd>
      </button>
      <Command.Dialog
        open={open}
        onOpenChange={onOpenChange}
        label="Search Mend"
        overlayClassName={styles.overlay}
        contentClassName={styles.card}
        vimBindings={false}
        loop
      >
        <Command.Input className={styles.input} placeholder="Clients, workflows, remembered fixes…" value={query} onValueChange={setQuery} autoFocus />
        <Command.List className={styles.list}>
          <Command.Empty className={styles.empty}>Nothing matches.</Command.Empty>
          <Command.Group heading="Actions">
            <Command.Item className={`${styles.item} ${styles.action}`} value="Try the demo break" onSelect={() => go("/stage/break")}>Try the demo break</Command.Item>
          </Command.Group>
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
      </Command.Dialog>
    </>
  );
}
