import type { Key, Period } from "@hollyweather/shared";
import type { Station } from "./use-station";

export type Options = {
  room: string;
  light: boolean;
  animate: boolean;
  page: number;
  period: Period;
  historyKey: Key;
  cards: Partial<Record<Key, Key>>;
  exportFormat: "pandas" | "csv";
};
export const defaults: Options = {
  room: "Chambre",
  light: false,
  animate: true,
  page: 0,
  period: "5 min",
  historyKey: "co2",
  cards: {},
  exportFormat: "pandas",
};
export type View = { station: Station; options: Options; update: (patch: Partial<Options>) => void };
export type Open = { open: (key: Key) => void };
