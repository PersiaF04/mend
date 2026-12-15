import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { saveProgress } from "./progress.ts";
import styles from "./client.module.css";

const looksLikeEmail = (value: string) => value.includes("@");

type Field = "name" | "contact" | "report";

/** Onboarding step 2 — name the first client the weekly proof reports cover. */
export function AddClient() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [report, setReport] = useState("");
  const [touched, setTouched] = useState<Record<Field, boolean>>({ name: false, contact: false, report: false });

  const nameError = touched.name && name.trim() === "" ? "Give the client a name" : "";
  const contactError = !touched.contact
    ? ""
    : contact.trim() === ""
      ? "Give a contact email"
      : looksLikeEmail(contact)
        ? ""
        : "That doesn't look like an email";
  const reportError = touched.report && report !== "" && !looksLikeEmail(report) ? "That doesn't look like an email" : "";
  const ready = name.trim() !== "" && looksLikeEmail(contact);

  const blur = (field: Field) => () => setTouched((t) => ({ ...t, [field]: true }));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // TODO(#174): POST /api/clients { name, contactEmail: contact, reportEmail: report || contact }
    // — then carry the id on progress.clientId.
    saveProgress({ step: 3 });
    navigate("/onboarding/connect");
  }

  return (
    <section className={styles.page} aria-labelledby="client-title">
      <p className={styles.step}>Step 2 of 4</p>
      <h1 id="client-title" className={styles.title}>
        Add a client
      </h1>
      <p className={styles.lede}>The client the weekly proof report names.</p>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="client-name">
            Client name
          </label>
          <input
            id="client-name"
            className={styles.input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={blur("name")}
            autoComplete="organization"
            required
            aria-invalid={nameError !== ""}
            aria-describedby={nameError ? "client-name-error" : "client-name-hint"}
          />
          {nameError ? (
            <p className={styles.error} id="client-name-error" role="alert">
              {nameError}
            </p>
          ) : (
            <p className={styles.hint} id="client-name-hint">
              e.g. Brightline Ops
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="contact-email">
            Contact email
          </label>
          <input
            id="contact-email"
            className={styles.input}
            type="email"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            onBlur={blur("contact")}
            autoComplete="email"
            required
            aria-invalid={contactError !== ""}
            aria-describedby={contactError ? "contact-email-error" : "contact-email-hint"}
          />
          {contactError ? (
            <p className={styles.error} id="contact-email-error" role="alert">
              {contactError}
            </p>
          ) : (
            <p className={styles.hint} id="contact-email-hint">
              who we talk to about fixes — e.g. sam@brightline.test
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="report-email">
            Report email <span className={styles.optional}>(optional)</span>
          </label>
          <input
            id="report-email"
            className={styles.input}
            type="email"
            value={report}
            onChange={(e) => setReport(e.target.value)}
            onBlur={blur("report")}
            autoComplete="off"
            aria-invalid={reportError !== ""}
            aria-describedby={reportError ? "report-email-error" : "report-email-hint"}
          />
          {reportError ? (
            <p className={styles.error} id="report-email-error" role="alert">
              {reportError}
            </p>
          ) : (
            <p className={styles.hint} id="report-email-hint">
              where the weekly proof report goes — defaults to contact email
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <button className={styles.primary} type="submit" disabled={!ready}>
            Add client
          </button>
          <Link
            className={styles.skip}
            to="/onboarding/connect"
            onClick={() => saveProgress({ step: 3 })}
          >
            Skip for now
          </Link>
        </div>
      </form>
    </section>
  );
}
