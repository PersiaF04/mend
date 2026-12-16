import { useEffect, useRef } from "react";
import styles from "./Strands.module.css";

const N = 90;
// Signal hues as canvas colours (DESIGN.md): action violet, torn red, held green.
const VIOLET = "110,90,255";
const BLUE = "80,160,255";
const TORN = "235,70,80";
const HELD = "30,170,110";

export type StrandMood = "calm" | "broken" | "proving" | "fixed";

interface Props {
  /** The live demo state (#943): calm → broken (band kinks red) → proving (fills green L→R
   *  by `progress`) → fixed (straight, stays green). */
  mood?: StrandMood;
  progress?: number;
  className?: string;
}

/** The Signal strands: ~90 run-strands sweeping the hero. They follow the live demo — calm
 *  flow, a torn-red kink where the vendor change hits, a held-green fill as the proof lands,
 *  straightened once approved. Reduced motion: drawn once per state, still. Decorative. */
export function Strands({ mood = "calm", progress = 0, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ mood, progress });
  live.current = { mood, progress };

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const el: HTMLCanvasElement = canvas;
    const g2d: CanvasRenderingContext2D = ctx;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = () => {
      el.width = el.clientWidth * devicePixelRatio;
      el.height = el.clientHeight * devicePixelRatio;
      if (reduced) draw(0);
    };
    size();
    addEventListener("resize", size);

    let raf = 0;
    function draw(t: number) {
      const { mood, progress } = live.current;
      const { width: W, height: H } = el;
      g2d.clearRect(0, 0, W, H);
      for (let i = 0; i < N; i++) {
        const f = i / N;
        const band = f > 0.42 && f < 0.58;
        const kinkAmp = mood === "broken" ? 1 : mood === "proving" ? Math.max(0, 1 - progress) : 0;
        g2d.beginPath();
        for (let s = 0; s <= 60; s++) {
          const u = s / 60;
          const px = W * (0.25 + u * 0.85);
          const base = H * (0.05 + f * 0.55 + u * 0.32);
          const kink = band ? Math.sin((u - 0.55) * Math.PI * 3) * H * 0.05 * kinkAmp * Math.max(0, 1 - Math.abs(u - 0.6) * 4) : 0;
          const py = base + Math.sin(u * 5 + t * 0.0006 + f * 6) * H * 0.018 + kink;
          s ? g2d.lineTo(px, py) : g2d.moveTo(px, py);
        }
        const g = g2d.createLinearGradient(W * 0.25, 0, W * 1.1, 0);
        const strand = () => {
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.4, `rgba(${110 + ((f * 60) | 0)},${90 + ((f * 60) | 0)},255,.35)`);
          g.addColorStop(1, `rgba(${BLUE},.25)`);
        };
        if (!band || mood === "calm") {
          strand();
        } else if (mood === "fixed") {
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.35, `rgba(${VIOLET},.4)`);
          g.addColorStop(0.6, `rgba(${HELD},.9)`);
          g.addColorStop(1, `rgba(${HELD},.45)`);
        } else if (mood === "proving") {
          // Green fills left→right by progress over the still-red band.
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.35, `rgba(${VIOLET},.55)`);
          g.addColorStop(Math.min(0.95, 0.55 + progress * 0.4), `rgba(${progress >= 1 ? HELD : TORN},.9)`);
          g.addColorStop(1, `rgba(${progress >= 0.7 ? HELD : TORN},.4)`);
        } else {
          g.addColorStop(0, `rgba(${VIOLET},0)`);
          g.addColorStop(0.35, `rgba(${VIOLET},.55)`);
          g.addColorStop(0.55, `rgba(${TORN},.9)`);
          g.addColorStop(1, `rgba(${TORN},.4)`);
        }
        g2d.strokeStyle = g;
        g2d.lineWidth = (band && mood !== "calm" ? 1.6 : 1) * devicePixelRatio;
        g2d.stroke();
      }
      raf = reduced || document.hidden ? 0 : requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    const wake = () => {
      if (!document.hidden && !reduced && !raf) raf = requestAnimationFrame(draw);
    };
    document.addEventListener("visibilitychange", wake);
    return () => (cancelAnimationFrame(raf), (raf = 0), removeEventListener("resize", size), document.removeEventListener("visibilitychange", wake));
    // reduced-motion redraws happen via size() on resize and on every prop change below.
  }, [mood, progress]);

  return <canvas ref={ref} className={`${styles.canvas} ${className ?? ""}`} aria-hidden="true" />;
}
