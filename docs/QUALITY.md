# Mend's product bar

Mend has to be the most usable, product-ready app we've made, and look right on a phone and a laptop. This page is the bar every screen in `web/` meets. `design/` (round 5) is the look; this is the standard. The gate in `test/quality/` checks it on every pull request, and the numbers live in `test/quality/bar.mjs`.

## 1. A stranger gets it in under a minute
- In 10 seconds someone who has never seen Mend can say what it does, what's wrong and what to press.
- Every first screen leads with one sentence about the agency's world and the outcome. For example: "Stripe's change will break 7 of your client workflows. We've proven a fix for all 7."
- Plain words only. No lanes, runs, replay, RRF, checkpoints, contracts or ledgers on screen. Say "tested against 50 real invoices", not "replayed 50 runs". Technical detail can sit behind a closed "Details".

## 2. The decision comes first
- The alert, its one action and the evidence (the before and after) lead the screen.
- Show the thing itself, such as the message the team actually got, rather than a description of it.

## 3. One primary button per screen
- Exactly one primary button (`.btn.primary` or `[data-primary]`) per screen, counting the header and footer. No duplicate calls to action.
- Every visible control works. A button that does nothing is a bug.

## 4. Type
- At most 2 typefaces, each with one job: the sans (Onest) for words and figures, the mono (JetBrains Mono) only for field paths and code.
- Every font size is on the scale: **14, 16, 18, 20, 24, 32, 48, 56 px**, and a page uses 8 sizes or fewer. Fluid `clamp()` headings snap to a scale step at each breakpoint instead.

## 5. Corners
- Radii come from tokens only: **4px** tags, **6px** buttons and inputs, **8px** cards and panels. `50%` only for true circles (status dots, avatars).
- No pills next to boxy buttons, and no one-off radii (2px, 12px, 20px).

## 6. No decorative status
- A tag must say something specific ("Breaks on Tuesday", "Tested on 50 invoices") or it goes.
- Mark state with a coloured edge plus words, never colour alone.

## 7. Motion
- No layout shift during animation. Reserve each animated element's final size from the first frame.
- Never animate money or counts that matter (no count-ups); fade them in.
- Respect `prefers-reduced-motion`.

## 8. Charts read at a glance
- Direct labels on the data, not a legend to decode.
- Round tick values, and a taller aspect ratio on phones.

## 9. Phone and laptop
- Works fully at **390×844** and **1440×900**.
- No horizontal scroll.
- Tap targets at least **44×44px** on a phone. Links inside a sentence are exempt.
- The primary action is visible without scrolling on both.

## 10. Never a blank screen
- Loading, empty, error and offline states all exist.
- Offline falls back to the recorded fixtures, so the demo survives a dead network.

## 11. Accessibility
- WCAG AA contrast, a visible focus ring, labels on every control, and a keyboard path through the whole flow.

## The gate
`test/quality/` builds the React app and opens every route in `web/src/App.tsx` from `web/dist`, at both sizes, and checks the following. Before the build exists it falls back to `web/*.html`, then to `design/`.

| check | fails when |
|---|---|
| console | anything is logged as an error |
| no h-scroll | `scrollWidth > innerWidth` |
| 1 primary | not exactly one visible primary button, or it's below the fold |
| type | more than 2 families, more than 8 sizes, or a size off the scale |
| radii | a corner radius that isn't 4, 6, 8px or 50% |
| tap 44 | a control under 44×44px at 390 wide |
| words | a banned word in visible text |
| a11y | axe-core finds a serious or critical violation |
| no shift | a key element that isn't animating moves more than 2px in the 3s after load |
| focus order | Tab lands on something hidden or without a visible focus ring, jumps back up the page, or meets a positive `tabindex` |
| route shift | a client-side route change scores more than 0.01 layout shift (no click, so no input exemption) |
| reduced motion | with `prefers-reduced-motion: reduce`, anything still animates for over 50ms or loops forever |

"1 primary" runs on every route in `App.tsx`, product pages included, so each screen has exactly one primary button. The header counts too.

Each ported demo route that has a `design/` counterpart (`/` → `home.html`, `/break` → `break.html`) is also screenshotted next to it, and the summary reports the percentage of pixels that differ. That figure is informational and never fails the build.

Run it locally: `npm run build -w web && cd test/quality && npm install && npm run audit`. Screenshots, videos and the table land in `test/quality/out/`.

Some of this needs a person's eye: the 10-second test, "the thing itself", decorative tags, charts and the offline state. Quality reviews of `web/` pull requests are filed as issues labelled `quality`.
