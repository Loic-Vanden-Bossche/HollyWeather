import type { Key } from "./metrics";

export const periods = {
  "1 min": 60,
  "5 min": 300,
  "15 min": 900,
  "1 h": 3600,
  "6 h": 21600,
  "24 h": 86400,
  "7 j": 604800,
  "30 j": 2592000,
  "90 j": 7776000,
  "1 an": 31536000,
};
export type Period = keyof typeof periods | { from: number; until: number };
export type Bucket = [time: number, last: number, min: number, max: number, sum: number, count: number];
export type ChartSeries = Partial<Record<Key, (Bucket | Point)[]>>;
export interface ChartHistory {
  series: ChartSeries;
  recent: Series;
  step: number;
  until: number;
}
export type Point = [time: number, value: number];
export type Series = Partial<Record<Key, Point[]>>;
export type Latest = Partial<Record<Key, Point>>;
export type Values = Partial<Record<Key, number>>;

// Une distance ne vaut que pour la présence en cours, dans la même session.
export function currentDistance(latest: Latest, since: number | null, now: number): Point | undefined {
  const { presence, distance } = latest;
  if (since === null || !presence || presence[0] < since || presence[1] !== 1) return;
  if (!distance || distance[0] < presence[0] || now - distance[0] >= 10000 || !(distance[1] > 0)) return;
  return distance;
}
export interface Frame {
  at: number;
  values: Values;
}
export interface Status {
  port: string;
  open: boolean;
  last: number | null;
  since: number | null;
}
export type StreamEvent =
  | { type: "snapshot"; at: number; latest: Latest; status: Status }
  | { type: "status"; at: number; status: Status }
  | { type: "sample"; frame: Frame };
