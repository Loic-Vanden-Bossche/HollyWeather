import type { Key, Period } from "@hollyweather/shared";
import type { Station } from "./use-station";
import { defaultPlace, type Place } from "./weather/data";
import { defaultThresholds, type Thresholds } from "./thresholds";

export type Options = {
  place: Place;
  room: string;
  light: boolean;
  animate: boolean;
  alwaysShowThresholds: boolean;
  thresholds: Thresholds;
  page: number;
  period: Period;
  historyKey: Key;
  cards: Partial<Record<Key, Key>>;
  exportFormat: "pandas" | "csv";
};
export const defaults: Options = {
  place: defaultPlace,
  room: "Chambre",
  light: false,
  animate: true,
  alwaysShowThresholds: false,
  thresholds: defaultThresholds,
  page: 0,
  period: "5 min",
  historyKey: "co2",
  cards: {},
  exportFormat: "pandas",
};
export type View = { station: Station; options: Options; update: (patch: Partial<Options>) => void };
export type Open = { open: (key: Key) => void };
