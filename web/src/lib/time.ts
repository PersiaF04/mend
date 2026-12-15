/**
 * One relative-time format for the whole app (#723): "just now" / "4 min ago" /
 * "27 h ago" / "3 d ago". `now` is injected so ticking callers stay consistent.
 */
export function relativeTime(at: Date | string | number, now = Date.now()): string {
  const t = typeof at === "number" ? at : at instanceof Date ? at.getTime() : Date.parse(at);
  if (Number.isNaN(t)) return "just now";
  const secs = Math.max(0, Math.round((now - t) / 1000));
  if (secs < 45) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
