import { useState } from "react";
import { NavLink } from "react-router-dom";
import styles from "./notifications.module.css";

/** Settings sub-nav — every settings page copies this block (keep it in sync). */
const settingsNav = [
  { to: "/settings/members", name: "Members" },
  { to: "/settings/invite", name: "Invite link" },
  { to: "/settings/notifications", name: "Notifications" },
  { to: "/settings/danger", name: "Danger zone" },
];

/** What the workspace wants sent, and where. */
interface Prefs {
  slackWebhook: string;
  email: { fixReady: boolean; fixApplied: boolean; clientReport: boolean };
}

// TODO(#149): no PATCH workspace notification-prefs endpoint exists yet, so this
// is a fixture and save/test only touch local state until lane P ships the route.
const fixture: Prefs = {
  slackWebhook: "https://hooks.slack.com/services/T0123ABCD/B0456EFGH/xxxxxxxxxxxx",
  email: { fixReady: true, fixApplied: true, clientReport: false },
};

const events = [
  { key: "fixReady", label: "A fix is ready to review" },
  { key: "fixApplied", label: "A fix is applied" },
  { key: "clientReport", label: "A client report is sent" },
] as const;

/** Settings → notifications: the Slack channel mend posts to and the emails it sends. */
export function Notifications() {
  const [prefs, setPrefs] = useState(fixture);
  const [status, setStatus] = useState("");

  const toggle = (key: keyof Prefs["email"]) =>
    setPrefs((p) => ({ ...p, email: { ...p.email, [key]: !p.email[key] } }));

  return (
    <section className={styles.page}>
      <nav className={styles.subnav} aria-label="Settings">
        {settingsNav.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? styles.subActive : styles.subLink)}>
            {item.name}
          </NavLink>
        ))}
      </nav>
      <h1 className={styles.title}>Notifications</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setStatus("Notification settings saved.");
        }}
      >
        <h2 className={styles.group}>Slack</h2>
        <label className={styles.label} htmlFor="slack-webhook">
          Slack webhook URL
        </label>
        <input
          id="slack-webhook"
          className={styles.field}
          type="url"
          value={prefs.slackWebhook}
          onChange={(event) => setPrefs((p) => ({ ...p, slackWebhook: event.target.value }))}
          placeholder="https://hooks.slack.com/services/…"
        />
        <p className={styles.hint}>Fix alerts go to the channel this webhook points at.</p>
        <h2 className={styles.group}>Email me when</h2>
        {events.map(({ key, label }) => (
          <label key={key} className={styles.toggle}>
            <input type="checkbox" checked={prefs.email[key]} onChange={() => toggle(key)} />
            {label}
          </label>
        ))}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary}>
            Save changes
          </button>
          <button type="button" className={styles.secondary} onClick={() => setStatus("Test message sent to your Slack channel.")} disabled={!prefs.slackWebhook.trim()}>
            Send test
          </button>
        </div>
        <p className={styles.status} aria-live="polite">
          {status}
        </p>
      </form>
    </section>
  );
}
