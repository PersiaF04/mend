import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { saveProgress } from "./progress.ts";
import styles from "./connect.module.css";

/** Fixture delay for the simulated GET {base}/workflows?limit=1 probe. */
const TEST_DELAY_MS = 1200;

type TestState = "idle" | "pending" | "success";

export function ConnectPlatform() {
  const navigate = useNavigate();
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [testState, setTestState] = useState<TestState>("idle");
  const [useSample, setUseSample] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const canContinue = testState === "success" || useSample;

  const testConnection = () => {
    // TODO: wire POST /api/connections — this fixture simulates
    // GET {baseUrl}/workflows?limit=1 and always answers 42 workflows.
    setTestState("pending");
    timer.current = window.setTimeout(() => setTestState("success"), TEST_DELAY_MS);
  };

  // Editing either credential invalidates a stale probe result, so a
  // "Connected" status always describes what's in the fields right now.
  const invalidateTest = () => {
    window.clearTimeout(timer.current);
    setTestState("idle");
  };

  const toggleSample = () => setUseSample((v) => !v);

  const goToScan = () => {
    // TODO: wire POST /api/connections — then carry its id on progress.connectionId.
    saveProgress({ step: 4 });
    navigate("/onboarding/scan");
  };

  return (
    <section className={styles.page} aria-labelledby="connect-title">
      <p className={styles.step}>Step 3 of 4</p>
      <h1 id="connect-title" className={styles.title}>
        Connect a platform
      </h1>
      <p className={styles.lede}>
        Point Mend at your n8n so it can read real workflows, or look around on sample data first.
      </p>

      <div className={styles.cards}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={`${styles.mark} ${styles.mark_n8n}`} aria-hidden="true">
              n8n
            </span>
            <h2 className={styles.cardTitle}>Connect n8n</h2>
          </div>
          <p className={styles.cardText}>Read real workflows from your own n8n.</p>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="n8n-base-url">
              n8n base URL
            </label>
            <input
              id="n8n-base-url"
              className={styles.input}
              type="url"
              placeholder="https://n8n.example.com"
              autoComplete="off"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                invalidateTest();
              }}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="n8n-api-key">
              API key
            </label>
            <input
              id="n8n-api-key"
              className={styles.input}
              type="password"
              autoComplete="off"
              aria-describedby="n8n-api-key-hint"
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                invalidateTest();
              }}
            />
            <p id="n8n-api-key-hint" className={styles.helper}>
              stored encrypted — we only ever show the last 4 characters
            </p>
          </div>
          <div className={styles.cardFoot}>
            <button
              type="button"
              className={styles.secondary}
              onClick={testConnection}
              disabled={testState === "pending"}
            >
              {testState === "pending" ? "Testing…" : "Test connection"}
            </button>
            <p
              className={`${styles.status} ${testState === "success" ? styles.statusOk : ""}`}
              role="status"
            >
              {testState === "pending" && "Testing connection…"}
              {testState === "success" && "Connected — 42 workflows found"}
            </p>
          </div>
        </div>

        <div
          className={`${styles.card} ${styles.pick} ${useSample ? styles.selected : ""}`}
          role="button"
          tabIndex={0}
          aria-pressed={useSample}
          onClick={toggleSample}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleSample();
            }
          }}
        >
          <div className={styles.cardHead}>
            <span className={styles.marks} aria-hidden="true">
              <span className={`${styles.mark} ${styles.mark_n8n}`}>n8n</span>
              <span className={`${styles.mark} ${styles.mark_make}`}>M</span>
              <span className={`${styles.mark} ${styles.mark_zapier}`}>Z</span>
            </span>
            <h2 className={styles.cardTitle}>Use sample data</h2>
          </div>
          <p className={styles.cardText}>
            Look around Mend on a recorded fixture — nothing to connect.
          </p>
          <p className={styles.stats}>3 clients · 3 platforms · 50 recorded runs</p>
          <p className={styles.pickState}>{useSample ? "Selected" : "Click to select"}</p>
        </div>
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.primary}
          disabled={!canContinue}
          onClick={goToScan}
        >
          Continue
        </button>
      </div>
    </section>
  );
}
