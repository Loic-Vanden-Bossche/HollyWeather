import { metrics, type Key } from "@hollyweather/shared";
import type { Sample } from "./plot/series";

export type Thresholds = Partial<Record<Key, number | null>>;
type Rule = { min: number; max: number; margin: number; note: string; initial: number | null };
export type ThresholdState = "normal" | "near" | "high";
export type ChartThreshold = { value: number; state: ThresholdState };

const temperature: Rule = {
  min: -40,
  max: 85,
  initial: 26,
  margin: 1,
  note: "Repère de confort pour la pièce. Adapte-le à la saison et à la sonde.",
};
const humidity: Rule = {
  min: 0,
  max: 100,
  initial: 60,
  margin: 5,
  note: "Unité en humidité relative. Une hausse passagère et une humidité durable sont à distinguer.",
};
const particles = (initial: number, margin: number, note: string): Rule => ({
  min: 0,
  max: 10000,
  initial,
  margin,
  note,
});
const fine =
  "Ce seuil personnel repère les pics. Les recommandations de l’OMS portent sur des moyennes de 24 h ou plus.";
const extra = "Repère personnel pour les pics de particules de cette taille. À ajuster à la pièce.";
const sound =
  "Signal du micro en dBFS. Plus on approche de 0, plus le niveau numérique est élevé. Le micro ne mesure pas les dB(A).";

// Repères visuels sur les relevés individuels. Les marges sont en unités du
// capteur, notamment pour le son (négatif), la température et l’humidité.
export const thresholdRules: Partial<Record<Key, Rule>> = {
  co2: {
    min: 1,
    max: 40000,
    initial: 800,
    margin: 100,
    note: "Repère d’aération. Regarde si le CO₂ diminue après ouverture de la fenêtre.",
  },
  pm25: particles(15, 3, fine),
  pm10: particles(45, 5, fine),
  pm1: particles(10, 2, extra),
  pm4: particles(30, 5, extra),
  voc: {
    min: 1,
    max: 500,
    initial: 150,
    margin: 15,
    note: "Indice relatif. Le niveau habituel des COV est proche de 100. Le seuil signale une hausse par rapport à ce niveau.",
  },
  nox: {
    min: 1,
    max: 500,
    initial: 20,
    margin: 5,
    note: "Indice relatif, avec un niveau de fond proche de 1. Le capteur ne mesure pas une concentration en NO₂.",
  },
  ikeaTemp: temperature,
  ikeaHumidity: humidity,
  temperature,
  humidity,
  rms: { min: -160, max: 0, initial: -20, margin: 3, note: sound },
  peak: { min: -160, max: 0, initial: -3, margin: 3, note: sound },
  light: {
    min: 0,
    max: 200000,
    initial: null,
    margin: 50,
    note: "Choisis un maximum en lux selon l’usage de la pièce et l’orientation du capteur.",
  },
  pressure: {
    min: 300,
    max: 1100,
    initial: null,
    margin: 5,
    note: "Valeur locale du BMP280. Choisis un repère adapté à l’altitude de la station.",
  },
  distance: {
    min: 1,
    max: 1000,
    initial: null,
    margin: 20,
    note: "Fixe une distance maximale en centimètres. Seules les mesures avec une cible sont pertinentes.",
  },
};

export const thresholdKeys = Object.keys(thresholdRules) as Key[];
export const defaultThresholds: Thresholds = Object.fromEntries(
  thresholdKeys.map((key) => [key, thresholdRules[key]!.initial]),
);

export function validThreshold(key: Key, value: unknown): value is number {
  const rule = thresholdRules[key];
  return (
    !!rule &&
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= rule.min &&
    value <= rule.max &&
    Number(value.toFixed(metrics[key].decimals)) === value
  );
}
export function restoreThresholds(raw: unknown): Thresholds {
  const result = { ...defaultThresholds };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const key of thresholdKeys) {
    const value = (raw as Record<string, unknown>)[key];
    if (value === null || validThreshold(key, value)) result[key] = value;
  }
  return result;
}

export function nearThreshold(key: Key, limit: number) {
  const { margin, min } = thresholdRules[key]!;
  // Pour un seuil personnel très bas, éviter que le zéro déclenche la proximité.
  const lead = min >= 0 ? Math.min(margin, (limit - min) / 2) : margin;
  return Number((limit - lead).toFixed(metrics[key].decimals + 1));
}

export function thresholdState(key: Key, limit: number, level: number): ThresholdState {
  return level >= limit ? "high" : level >= nearThreshold(key, limit) ? "near" : "normal";
}

export function thresholdColor(state: ThresholdState, light: boolean) {
  return state === "high"
    ? light
      ? "#b91f3d"
      : "#ff777f"
    : state === "near"
      ? light
        ? "#9c5600"
        : "#ffc168"
      : light
        ? "#50637e"
        : "#a4b7cf";
}
export function currentThreshold(key: Key, limit: unknown, value: number | undefined) {
  if (value == null || !Number.isFinite(value) || !validThreshold(key, limit)) return;
  const state = thresholdState(key, limit, value);
  if (state !== "normal") return { value: limit, state };
}

// Les points fournis couvrent la période stricte, sans l’ancre de tracé.
// Les séries agrégées gardent le maximum de chaque tranche dans la colonne 3.
export function chartThreshold(
  key: Key,
  limit: unknown,
  points: readonly Sample[],
  always: boolean,
): ChartThreshold | undefined {
  if (!validThreshold(key, limit)) return;
  let peak = -Infinity;
  for (const point of points) {
    const value = point[3] ?? point[1];
    if (Number.isFinite(value) && value > peak) peak = value;
  }
  if (peak === -Infinity) return;
  const state = thresholdState(key, limit, peak);
  if (always || state !== "normal") return { value: limit, state };
}

export function thresholdDomain(
  bounds: readonly [number, number],
  value: number | undefined,
): readonly [number, number] {
  if (value === undefined) return bounds;
  const [lo, hi] = bounds;
  const span = Math.max(hi, value) - Math.min(lo, value);
  const pad = span * 0.14;
  return [Math.min(lo, value - pad), Math.max(hi, value + pad)];
}
