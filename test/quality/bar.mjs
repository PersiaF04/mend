// The numbers behind docs/QUALITY.md. Change the bar here and in the doc together.
export const viewports = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
];
/** Type scale in px (from design/mend.css): at most 8 sizes per page, all from this list. */
export const typeScale = [14, 16, 18, 20, 24, 32, 48, 56];
export const maxSizes = 8;
export const maxFamilies = 2;
/** Radius tokens: 4px tags, 6px buttons, 8px cards; 50% only for circles. */
export const radii = ["4px", "6px", "8px", "50%"];
export const minTap = 44;
export const maxShift = 2;
/** Internal words a stranger shouldn't have to learn. Allowed inside a closed "Details". */
export const banned = /\b(lanes?|runs?|replay(?:s|ed|ing)?|rrf|rank ?fusion|checkpoints?|contracts?|ledgers?)\b/gi;
/** Layout-shift score allowed while a route changes client-side, and animation ms allowed under reduced motion. */
export const maxRouteShift = 0.01;
export const maxReducedMs = 50;
export const maxTabStops = 40;
