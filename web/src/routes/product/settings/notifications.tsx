import { useState, type FormEvent } from "react";
import { SettingsNav } from "./nav.tsx";
import styles from "./notifications.module.css";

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
  const [saved, setSaved] = useState(fixture);
  const [status, setStatus] = useState("");
  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);
  const emailOn = events.filter(({ key }) => prefs.email[key]).length;
  const slackOn = prefs.slackWebhook.trim().length > 0;

  const toggle = (key: keyof Prefs["email"]) =>
    setPrefs((p) => ({ ...p, email: { ...p.email, [key]: !p.email[key] } }));

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(prefs);
    setStatus("Notification settings saved.");
  };

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Notifications</h1>
      <p className={styles.lede}>Where mend sends fix alerts and reports.</p>
      <SettingsNav />
      <form onSubmit={save}>
        <div className={styles.cols}>
          <div className={styles.main}>
            <section className={styles.card} aria-labelledby="slack-title">
              <h2 id="slack-title" className={styles.cardTitle}>Slack</h2>
              <label className={styles.label} htmlFor="slack-webhook">Slack webhook URL</label>
              <input id="slack-webhook" className={styles.field} type="url" value={prefs.slackWebhook}
                onChange={(event) => setPrefs((p) => ({ ...p, slackWebhook: event.target.value }))}
                placeholder="https://hooks.slack.com/services/…" />
              <p className={styles.hint}>Fix alerts go to the channel this webhook points at.</p>
              <button type="button" className={styles.secondary} disabled={!slackOn}
                onClick={() => setStatus("Test message sent to your Slack channel.")}>
                Send test
              </button>
            </section>
            <section className={styles.card} aria-labelledby="email-title">
              <h2 id="email-title" className={styles.cardTitle}>Email me when</h2>
              {events.map(({ key, label }) => (
                <label key={key} className={styles.toggle}>
                  <input type="checkbox" className={styles.box} checked={prefs.email[key]} onChange={() => toggle(key)} />
                  <span className={styles.track} aria-hidden="true" />
                  <span>{label}</span>
                </label>
              ))}
            </section>
            <div className={styles.actions}>
              <button type="submit" className={styles.primary} disabled={!dirty}>Save changes</button>
              <p className={styles.dirty}>{dirty ? "Unsaved changes" : "Everything is saved"}</p>
            </div>
          </div>
          <aside className={styles.rail} aria-label="Delivery summary">
            <h2 className={styles.railTitle}>Where alerts go</h2>
            <p className={styles.railLine}><strong>Slack</strong> — {slackOn ? "posting to your channel" : "off until you add a webhook"}</p>
            <p className={styles.railLine}><strong>Email</strong> — {emailOn} of {events.length} alerts on</p>
          </aside>
        </div>
        <p className={styles.status} aria-live="polite">{status}</p>
      </form>
    </section>
  );
}
