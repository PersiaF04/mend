import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { saveProgress } from "./progress.ts";
import { ResumeBanner } from "./ResumeBanner.tsx";
import styles from "./workspace.module.css";

/** Lowercase, spaces to hyphens, strip everything outside a-z 0-9 -. */
const slugify = (name: string) =>
  name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");

/** Onboarding step 1 — name the workspace that every client and scan lives in. */
export function CreateWorkspace() {
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const slug = slugify(name);
  const ready = name.trim() !== "";

  const create = () => {
    // TODO: wire POST /api/workspaces — then carry its id on progress.workspaceId.
    saveProgress({ step: 2 });
    navigate("/onboarding/client");
  };

  return (
    <section className={styles.box}>
      <ResumeBanner />
      <p className={styles.step}>Step 1 of 4</p>
      <h1 className={styles.title}>Create your workspace</h1>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          create();
        }}
      >
        <label className={styles.label} htmlFor="workspace-name">
          Workspace name
        </label>
        <input
          id="workspace-name"
          className={styles.field}
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="organization"
          autoFocus
        />
        <p className={styles.slug} aria-live="polite">
          mend will live at mend.app/w/{slug}
        </p>
        <button type="submit" className={styles.primary} disabled={!ready}>
          Create workspace
        </button>
      </form>
      <Link className={styles.demo} to="/sign-in">
        I'll explore with the demo workspace
      </Link>
    </section>
  );
}
