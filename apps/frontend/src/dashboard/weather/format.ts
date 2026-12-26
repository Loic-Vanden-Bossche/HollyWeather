import type { Weather } from "./data";

const numbers = [0, 1, 2].map(
  (maximumFractionDigits) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits }),
);
export function value(v: number | null | undefined, unit = "", digits = 0) {
  return v == null || !Number.isFinite(v)
    ? "—"
    : numbers[digits].format(Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v) + unit;
}
export function duration(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const total = Math.round(seconds / 60);
  return Math.floor(total / 60) + " h " + String(total % 60).padStart(2, "0");
}
export function heading(deg: number | null | undefined) {
  if (deg == null) return "—";
  return ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"][
    Math.round(deg / 22.5) % 16
  ];
}
const formats = {
  hm: { hour: "2-digit", minute: "2-digit" },
  full: { weekday: "long", day: "numeric", month: "long" },
  short: { weekday: "short", day: "numeric" },
  date: { year: "numeric", month: "2-digit", day: "2-digit" },
} as const;
const clocks = new Map<string, Intl.DateTimeFormat>();
export function local(t: number | null | undefined, timezone: string, format: keyof typeof formats = "hm") {
  if (t == null) return "—";
  const id = timezone + format;
  let clock = clocks.get(id);
  if (!clock) {
    clock = new Intl.DateTimeFormat("fr-FR", { timeZone: timezone, ...formats[format] });
    clocks.set(id, clock);
  }
  return clock.format(t);
}

export const hour = 3600000;
export function calendar(w: Weather, now: number) {
  const today = local(now, w.timezone, "date");
  const first = w.daily.findIndex((day) => local(day.time + 12 * hour, w.timezone, "date") === today);
  return first === -1 ? [] : w.daily.slice(first, first + 14);
}
