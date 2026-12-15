import { Link } from "react-router-dom";
import styles from "./NotFound.module.css";

/** 404 — plain words and one clear way back. */
export function NotFound() {
  return (
    <section className={styles.state}>
      <h2 className={styles.title}>That page isn't here</h2>
      <p className={styles.hint}>The link may be old or the address mistyped.</p>
      <Link className={styles.action} to="/">
        Back to home
      </Link>
    </section>
  );
}
