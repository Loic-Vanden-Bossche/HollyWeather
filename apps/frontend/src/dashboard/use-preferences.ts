import { useEffect, useState } from "react";
import { keys, periods, type Period } from "@hollyweather/shared";
import { menu } from "./metrics";
import { defaults, type Options } from "./model";
import { restoreThresholds } from "./thresholds";

const storageKey = "hollyweather";

function readPeriod(period?: Period): Period {
  if (typeof period === "string" && Object.hasOwn(periods, period)) return period;
  if (period && typeof period === "object") {
    const { from, until } = period;
    if (
      Number.isSafeInteger(from) &&
      Number.isSafeInteger(until) &&
      from >= 0 &&
      from < until &&
      until <= Date.now()
    ) {
      return { from, until };
    }
  }
  return defaults.period;
}

function restore(raw: string | null): Options {
  if (!raw) return defaults;
  let saved: Partial<Options>;
  try {
    saved = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (!saved || typeof saved !== "object") return defaults;
  const cards: Options["cards"] = {};
  for (const { options } of menu) {
    const id = options[0];
    const key = saved.cards?.[id];
    if (key && options.some((choice) => choice === key)) cards[id] = key;
  }
  const place = saved.place;
  return {
    place:
      place &&
      typeof place.name === "string" &&
      place.name.trim() &&
      typeof place.country === "string" &&
      (!place.region || typeof place.region === "string") &&
      Number.isFinite(place.lat) &&
      Math.abs(place.lat) <= 90 &&
      Number.isFinite(place.lon) &&
      Math.abs(place.lon) <= 180
        ? place
        : defaults.place,
    room: (typeof saved.room === "string" && saved.room.trim().slice(0, 24)) || defaults.room,
    light: typeof saved.light === "boolean" ? saved.light : defaults.light,
    animate: typeof saved.animate === "boolean" ? saved.animate : defaults.animate,
    alwaysShowThresholds: saved.alwaysShowThresholds === true,
    thresholds: restoreThresholds(saved.thresholds),
    page: saved.page === 1 || saved.page === 2 ? saved.page : defaults.page,
    period: readPeriod(saved.period),
    historyKey: saved.historyKey && keys.includes(saved.historyKey) ? saved.historyKey : defaults.historyKey,
    cards,
    exportFormat: saved.exportFormat === "csv" ? "csv" : defaults.exportFormat,
  };
}

export function usePreferences() {
  const [options, setOptions] = useState(defaults);
  const [storageFailed, setStorageFailed] = useState(false);

  // Restaurer après hydratation sans jamais écrire les valeurs initiales au démarrage.
  useEffect(() => {
    try {
      setOptions(restore(localStorage.getItem(storageKey)));
    } catch {
      setStorageFailed(true);
    }
  }, []);

  function update(patch: Partial<Options>) {
    const next = { ...options, ...patch };
    setOptions(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  return { options, update, storageFailed };
}
