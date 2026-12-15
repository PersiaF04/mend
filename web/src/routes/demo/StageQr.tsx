import { useSearchParams } from "react-router-dom";
import { qr, qrPath } from "../../lib/qr.ts";
import styles from "./StageQr.module.css";

/** /stage/qr?token=… — the slide: a full-screen QR of the judge's break link. */
export function StageQr() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const link = `${window.location.origin}/stage/break?token=${token ?? "…"}`;
  let matrix: boolean[][] | null = null;
  let err = "";
  try {
    if (!token) throw new Error("no token");
    matrix = qr(link);
  } catch (e) {
    err = e instanceof Error ? e.message : "failed";
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.h1}>Scan to break it live</h1>
      <p className={styles.lede}>Any phone camera works — no app to install.</p>
      {matrix ? (
        <svg className={styles.code} viewBox={`-4 -4 ${matrix.length + 8} ${matrix.length + 8}`} role="img" aria-label={`QR code for ${link}`}>
          <rect x="-4" y="-4" width={matrix.length + 8} height={matrix.length + 8} fill="var(--paper)" />
          <path d={qrPath(matrix)} fill="var(--paper-ink)" />
        </svg>
      ) : (
        <p className={styles.err}>This slide needs its token — open /stage/qr?token=…</p>
      )}
      <p className={styles.link}>or open {window.location.host}/stage/break</p>
    </section>
  );
}
