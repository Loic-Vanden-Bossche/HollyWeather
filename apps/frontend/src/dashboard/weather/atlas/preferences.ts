import { useState } from "react";
import { fields } from "./fields";

const key = "hollyweather.radar.v1";
export const defaults = {
  field: "",
  opacity: 54,
  rain: true,
  rainOpacity: 86,
  wind: true,
  rings: true,
  terrain: true,
  buildings: true,
  labels: true,
  borders: true,
  roads: true,
  photo: false,
  speed: 1,
  tilt: true,
};
export type Settings = typeof defaults;
export type Patch = (changes: Partial<Settings>) => void;

function restore() {
  const cfg = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    for (const [k, v] of Object.entries(defaults)) {
      if (typeof v === "boolean" && typeof saved[k] === "boolean") Object.assign(cfg, { [k]: saved[k] });
    }
    for (const k of ["opacity", "rainOpacity"] as const) {
      if (Number.isFinite(saved[k]) && saved[k] >= 5 && saved[k] <= 100) cfg[k] = saved[k];
    }
    if ([0.5, 1, 2].includes(saved.speed)) cfg.speed = saved.speed;
    if (fields.some((f) => f.id === saved.field)) cfg.field = saved.field;
  } catch {
    /* Navigation privée ou ancien réglage. */
  }
  return cfg;
}

export function useSettings(): [Settings, Patch] {
  const [cfg, set] = useState(restore);
  return [
    cfg,
    (patch) => {
      const next = { ...cfg, ...patch };
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Garder le réglage pour cette session. */
      }
    },
  ];
}
