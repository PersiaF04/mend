# Mend design: Signal

Picked by Persia on 2026-12-16 from three rendered directions (web-design skill, round 2).
The reference render is [`docs/design/direction-signal.html`](docs/design/direction-signal.html)
(open it in a browser and let it animate); its screenshot is `docs/design/direction-signal-1440.png`.

## Concept

**This page behaves like a live feed of every automation run, because Mend watches every one.**
Run-strands flow clean until a vendor change kinks one band red; after the proved fix they come
back aligned in green. The product itself (the incident window) floats over the feed: claim, then proof.

- **Promise:** your automations say ✓; Mend reads what they actually sent.
- **Proof on the first screen:** the real Acme Gym incident (Make said ✓, the client got
  "Renewal due: undefined"), the Stripe `2025-03-31.basil` diff, the 50 / 50 proof and **Approve fix**.
- **Tension:** one loud moving motif (the strands) against a quiet, exact product UI.
- **Refuses:** glow, glass, gradient text, bento tiles, a centred hero over three icon cards.
- **References:** stripe-2026 (one live motif + hairline structure), linear-2026 (the real product
  window at real density), ramp-2026 (real documents as imagery). Borrow properties, never code or art.

## Tokens (replace `web/src/styles/tokens.css` values; PR #960 re-values to these)

| Role | Value |
|---|---|
| ground | `oklch(97.4% .014 278)` (cool violet-white) |
| surface / card | `#fff`, hairline `oklch(91% .01 262)` |
| ink / ink-2 | `oklch(19% .03 268)` / `oklch(46% .04 262)` |
| action (one primary per screen) | `oklch(50% .25 275)`, hover `oklch(44% .25 275)`, text white |
| held (ok) | `oklch(58% .15 158)` |
| torn (broken) | `oklch(57% .23 8)`, wash `oklch(95% .04 8)` |
| code wash | `oklch(97.5% .005 262)` |
| dark surfaces (sidebar, approve button) | ink on white; the app stays light |

- **Type:** Inter Tight (UI and display, 400/500/600/700) + JetBrains Mono (labels, field paths,
  numbers in code). Display `clamp(2.75rem, 1.4rem + 4.6vw, 5.25rem)`, line-height 1.0, tracking
  -0.045em; h2 `clamp(2rem, 1.4rem + 2vw, 3rem)`; body 17px/1.5; labels 12–13px mono.
  Numbers use `font-variant-numeric: tabular-nums` (NumberFlow for live counts).
- **Space:** 4 8 12 16 20 24 28 32 48 64 72 96. Container 78rem, gutters 24px.
- **Radius:** 6 (inputs, rows), 8 (buttons, panels), 12 (app windows). Pills 999px.
- **Depth:** hairlines everywhere; one shadow for floating windows only:
  `0 30px 80px -20px oklch(30% .08 270 / .28), 0 0 0 1px oklch(90% .01 262)`.
- **Motion:** press 140ms `scale(.97)`; hover 160ms; rows and windows enter 450–900ms
  `cubic-bezier(.2,.7,.2,1)` with a 40px rise; proof bars fill over 1.6s. Route changes: Motion
  crossfade + 8px rise, 240ms. **Signature moment:** the strands canvas on the landing (and a small
  static strand header on /stage). Reduced motion: strands drawn once, still; everything else appears
  without movement.

## Rules for every lane

- One primary (action-colour) button per screen; everything else is white with a hairline.
- Separate with space and hairlines, not tinted boxes. No chips except status pills.
- Status is never colour alone: ✓ / ✗ glyph plus words ("Broken since 31 Mar").
- Real data only (fixtures); no invented customers or metrics.
- Every screen works at 390px: sidebars collapse, the incident compare stacks.
- Libraries: motion (transitions), @number-flow/react (counts), sonner (live toasts, styled with
  these tokens), cmdk (⌘K, styled as a white floating window). three.js is not used in Signal;
  the strands are a 2D canvas.

## Exceptions

- `diverge.mjs` warned that the ground (L 97%) sits near the old one (L 96%). Accepted: the old
  ground was neutral; Signal's is tinted violet and every other token, the face and the layout changed.
