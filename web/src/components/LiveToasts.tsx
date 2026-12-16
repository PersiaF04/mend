import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Toaster, toast } from "sonner";
import { useEvents, type StageEvent } from "../lib/useEvents.ts";
import styles from "./LiveToasts.module.css";

/**
 * Live toasts off the SSE stage feed (#948), each linking to its review page.
 * The /stage tree is a projector surface with its own story: no toasts there.
 */

interface ToastDoc {
  _id?: string;
  client?: string;
  fieldPath?: string;
  workflowId?: string;
  fixId?: string;
  proofId?: string;
}

const MONO = (t: ReactNode) => <code className={styles.mono}>{t}</code>;
/** Resume replay / Last-Event-ID catch-up must not toast twice. */
const SEEN_CAP = 200;
const CAP = 3;

function fire(e: StageEvent, go: (to: string) => { label: string; onClick: () => void }): void {
  const doc = (e.doc ?? {}) as ToastDoc;
  switch (e.stage) {
    case "flagged":
      toast(`Mend caught a break in ${doc.client ?? "a workflow"}`, {
        description: doc.fieldPath ? MONO(doc.fieldPath) : undefined,
        action: go("/map"),
        classNames: { toast: styles.torn },
      });
      break;
    case "proved":
      toast("Fix proven, waiting for approval", {
        description: doc.workflowId ? MONO(doc.workflowId) : undefined,
        action: doc._id ? go(`/approve?proof=${encodeURIComponent(doc._id)}&fix=${encodeURIComponent(doc.fixId ?? "")}`) : undefined,
      });
      break;
    case "approved":
      toast("Fix verified", {
        description: doc.fixId ? MONO(doc.fixId) : undefined,
        action: doc.proofId ? go(`/approve?proof=${encodeURIComponent(doc.proofId)}&fix=${encodeURIComponent(doc.fixId ?? "")}`) : undefined,
        classNames: { toast: styles.held },
      });
      break;
  }
}

export function LiveToasts() {
  // The /stage tree is a projector surface with its own story — no toasts, and
  // no extra SSE client either: the stage pages already hold their own stream,
  // and another held connection can starve their fetches in the socket pool.
  if (useLocation().pathname.startsWith("/stage")) return null;
  return <LiveToastsInner />;
}

function LiveToastsInner() {
  const navigate = useNavigate();
  const seen = useRef<Set<string>>(new Set());
  const [mobile, setMobile] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 640px)").matches);

  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(max-width: 640px)");
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEvents(8, (e) => {
    if (!e.id || seen.current.has(e.id)) return;
    const s = seen.current;
    if (s.size >= SEEN_CAP) s.delete(s.values().next().value!);
    s.add(e.id);
    fire(e, (to) => ({ label: "View", onClick: () => navigate(to) }));
  });

  // Reduced motion is native to sonner (its CSS kills transitions/animations
  // under prefers-reduced-motion); aria-live="polite" comes with it too.
  return (
    <Toaster
      position={mobile ? "top-center" : "bottom-right"}
      visibleToasts={CAP}
      duration={6000}
      theme="light"
      containerAriaLabel="Live pipeline updates"
      style={{ "--normal-bg": "var(--surface)", "--normal-border": "var(--rule)", "--normal-text": "var(--ink)", "--border-radius": "var(--r2)" } as React.CSSProperties}
      toastOptions={{ classNames: { toast: styles.toast, description: styles.description, actionButton: styles.action } }}
    />
  );
}
