import styles from "./Placeholder.module.css";

/** Slot-filler so the router works while each page's real component lands. */
export function Placeholder({ name }: { name: string }) {
  return (
    <section className={styles.box}>
      <h1 className={styles.title}>{name}</h1>
      <p className={styles.lede}>This page is being built right now.</p>
    </section>
  );
}
