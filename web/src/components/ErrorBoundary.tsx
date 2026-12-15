import { Component, type ReactNode } from "react";
import { Link } from "react-router-dom";
import styles from "./ErrorBoundary.module.css";

/** Route-level crash catcher: shows a plain-words dead end with a way back. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error(JSON.stringify({ level: "error", msg: "route crashed", error: error.message }));
  }

  private reset = () => this.setState({ error: null });

  private reload = () => window.location.reload();

  override render() {
    if (this.state.error) {
      return (
        <section className={styles.state} role="alert">
          <h2 className={styles.title}>Something broke</h2>
          <p className={styles.hint}>
            This screen crashed. Reloading usually fixes it — if it keeps happening, that's on us, not you.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.reload} onClick={this.reload}>
              Reload the page
            </button>
            <button type="button" className={styles.retry} onClick={this.reset}>
              Try again
            </button>
            <Link className={styles.home} to="/">
              Back to home
            </Link>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
