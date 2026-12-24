import type { Key } from "./metrics";

export const periods = { "1 min": 60, "5 min": 300, "15 min": 900, "1 h": 3600, "24 h": 86400 };
export type Period = keyof typeof periods;
export type Point = [time: number, value: number];
export type Series = Partial<Record<Key, Point[]>>;
export type Latest = Partial<Record<Key, Point>>;
export type Values = Partial<Record<Key, number>>;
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
