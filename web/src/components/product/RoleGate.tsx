/**
 * Role-gated UI (#259): one /api/me read per provider mount, shared by every
 * gate through context. Role order comes straight from RoleSchema in
 * @core/types — its options list is highest-first (owner > engineer > viewer).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { RoleSchema, type Role } from "@core/types";
import styles from "./RoleGate.module.css";

/** The caller's workspace role, plus whether /api/me is still in flight. */
export type RoleState = { role: Role; loading: boolean };

/** Fail closed: outside a provider (or on any fetch failure) you're a viewer. */
const RoleContext = createContext<RoleState>({ role: "viewer", loading: false });

export function RoleProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RoleState>({ role: "viewer", loading: true });
  useEffect(() => {
    let alive = true;
    fetch("/api/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me) => {
        if (!alive) return;
        const parsed = RoleSchema.safeParse(me?.role);
        setState({ role: parsed.success ? parsed.data : "viewer", loading: false });
      })
      .catch(() => alive && setState({ role: "viewer", loading: false }));
    return () => {
      alive = false;
    };
  }, []);
  return <RoleContext.Provider value={state}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleState {
  return useContext(RoleContext);
}

/** Renders children when the caller's role is at least `min`; a plain note otherwise. */
export function RequireRole({ min, children }: { min: Role; children: ReactNode }) {
  const { role, loading } = useRole();
  if (loading) return null;
  const order = RoleSchema.options; // highest role first
  if (order.indexOf(role) <= order.indexOf(min)) return <>{children}</>;
  return (
    <p className={styles.denied}>
      You need {/^[aeiou]/i.test(min) ? "an" : "a"} {min} role to do this
    </p>
  );
}
