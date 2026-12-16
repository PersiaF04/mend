import { useEffect, useRef } from "react";
import styles from "./Strands.module.css";

const N = 90;
// Signal hues as canvas colours (DESIGN.md): action violet, torn red, held green.
const VIOLET = "110,90,255";
const BLUE = "80,160,255";
const TORN = "235,70,80";
const HELD = "30,170,110";

/** The Signal motif (#943): ~90 run-strands sweeping the hero. One middle band kinks red where
 *  the vendor change hits, then re-aligns green after the stitch — Mend's story in one motif.
 *  Reduced motion: drawn once, still. Decorative — hidden from assistive tech. */
export function Strands({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = () => {
      canvas.width = canvas.clientWidth * devicePixelRatio;
      canvas.height = canvas.clientHeight * devicePixelRatio;
    };
    size();
    addEventListener("resize", size);

    let raf = 0;
    const draw = (t: number) => {
      const { width: W, height: H } = canvas;
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < N; i++) {
        const f = i / N;
        const band = f > 0.42 && f < 0.58;
        ctx.beginPath();
        for (let s = 0; s <= 60; s++) {
          const u = s / 60;
          const px = W * (0.25 + u * 0.85);
          const base = H * (0.05 + f * 0.55 + u * 0.32);
          const kink = band ? Math.sin((u - 0.55) * Math.PI * 3) * H * 0.05 * Math.max(0, 1 - Math.abs(u - 0.6) * 4) : 0;
          const py = base + Math.sin(u * 5 + t * 0.0006 + f * 6) * H * 0.018 + kink;
          s ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        const g = ctx.createLinearGradient(W * 0.25, 0, W * 1.1, 0);
        if (band) {
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.35, `rgba(${VIOLET},.55)`);
          g.addColorStop(0.55, `rgba(${TORN},.9)`);
          g.addColorStop(0.7, `rgba(${HELD},.85)`);
          g.addColorStop(1, `rgba(${HELD},.4)`);
        } else {
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.4, `rgba(${110 + ((f * 60) | 0)},${90 + ((f * 60) | 0)},255,.35)`);
          g.addColorStop(1, `rgba(${BLUE},.25)`);
        }
        ctx.strokeStyle = g;
        ctx.lineWidth = (band ? 1.6 : 1) * devicePixelRatio;
        ctx.stroke();
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => (cancelAnimationFrame(raf), removeEventListener("resize", size));
  }, []);

  return <canvas ref={ref} className={`${styles.canvas} ${className ?? ""}`} aria-hidden="true" />;
}
