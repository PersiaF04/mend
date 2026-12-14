import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import styles from "./invite.module.css";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The fixture invite shown until POST /api/invites exists. */
const firstInvite = {
  url: "https://mend.example.com/invite/mi-abc123-expires-2025-12-22",
  expiresAt: new Date(2025, 11, 22),
};

const settingsTabs = [
  { to: "/settings/members", name: "Members" },
  { to: "/settings/invite", name: "Invite link" },
  { to: "/settings/danger", name: "Danger zone" },
];

const plainDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function InviteLink() {
  const [invite, setInvite] = useState(firstInvite);
  const [copied, setCopied] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(null);
  const regenerations = useRef(0);

  useEffect(() => () => {
    if (reset.current) clearTimeout(reset.current);
  }, []);

  const copy = async () => {
    await navigator.clipboard.writeText(invite.url);
    setCopied(true);
    if (reset.current) clearTimeout(reset.current);
    reset.current = setTimeout(() => setCopied(false), 2000);
  };

  const regenerate = () => {
    // TODO: wire POST /api/invites — until then mint a fresh fixture link locally.
    regenerations.current += 1;
    setInvite({
      url: `https://mend.example.com/invite/mi-${regenerations.current}${Math.random().toString(36).slice(2, 8)}`,
      expiresAt: new Date(Date.now() + WEEK_MS),
    });
    setCopied(false);
  };

  return (
    <section className={styles.page}>
      <nav className={styles.subnav} aria-label="Settings">
        {settingsTabs.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}>
            {t.name}
          </NavLink>
        ))}
      </nav>
      <h1 className={styles.title}>Invite link</h1>
      <p className={styles.lede}>Anyone with this link joins your workspace as an engineer. It expires in 7 days.</p>
      <div className={styles.linkRow}>
        <input
          className={styles.linkField}
          type="text"
          readOnly
          value={invite.url}
          aria-label="Invite link"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button type="button" className={styles.copy} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className={styles.expiry}>Expires {plainDate(invite.expiresAt)}</p>
      <p className={styles.status} aria-live="polite">
        {copied ? "Invite link copied." : ""}
      </p>
      <button type="button" className={styles.secondary} onClick={regenerate}>
        Make a new link
      </button>
    </section>
  );
}
