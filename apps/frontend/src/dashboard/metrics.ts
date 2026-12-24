import type { CSSProperties } from "react";
import {
  AudioLines,
  Cloud,
  Droplets,
  Gauge,
  PersonStanding,
  Radar,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
  Waves,
  Footprints,
  Ruler,
  type LucideIcon,
} from "lucide-react";
import { keys, metrics, type Key, type Series } from "@hollyweather/shared";

const particles = { color: "#b198ff", icon: Sparkles };
const audio = { color: "#63b6ff", icon: AudioLines };
const temp = { color: "#65e2bd", icon: Thermometer };
const humidity = { color: "#7bcaff", icon: Droplets };
export const styles: Record<Key, { color: string; icon: LucideIcon }> = {
  co2: { color: "#4be1b1", icon: Wind },
  pm1: particles,
  pm25: particles,
  pm4: particles,
  pm10: particles,
  light: { color: "#ffc568", icon: Sun },
  rms: audio,
  peak: audio,
  voc: { color: "#ff9178", icon: Waves },
  nox: { color: "#ed8ac0", icon: Cloud },
  temperature: temp,
  ikeaTemp: temp,
  humidity,
  ikeaHumidity: humidity,
  pressure: { color: "#c5acff", icon: Gauge },
  presence: { color: "#57ddbb", icon: Radar },
  moving: { color: "#57ddbb", icon: Footprints },
  still: { color: "#57ddbb", icon: PersonStanding },
  distance: { color: "#57ddbb", icon: Ruler },
};

export const menu = [
  { title: "Dioxyde de carbone", options: ["co2"] },
  { title: "Particules fines", options: ["pm25", "pm1", "pm4", "pm10"] },
  { title: "Luminosité", options: ["light"] },
  { title: "Niveau sonore", options: ["rms", "peak"] },
  { title: "Composés organiques", options: ["voc"] },
  { title: "Oxydes d’azote", options: ["nox"] },
] satisfies { title: string; options: Key[] }[];

export const short: Partial<Record<Key, string>> = {
  pm1: "PM1",
  pm25: "PM2,5",
  pm4: "PM4",
  pm10: "PM10",
  co2: "CO₂",
  rms: "RMS",
  peak: "Crête",
  voc: "COV",
  nox: "NOₓ",
};

const numbers = [0, 1, 2].map(
  (n) =>
    new Intl.NumberFormat("fr-FR", {
      minimumFractionDigits: n,
      maximumFractionDigits: n,
    }),
);
export const format = (key: Key, value?: number, delta = false) => {
  if (value === undefined) return "—";
  if (!metrics[key].interval) return value ? "Oui" : "Non";
  return numbers[metrics[key].decimals].format(delta ? Math.abs(value) : value);
};
const clock = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const minute = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
export const time = (ms: number, seconds = true) => (ms ? (seconds ? clock : minute).format(ms) : "—");
export const today = (ms: number) => (ms ? date.format(ms) : "");

export function download(series: Series, start: number, only?: Key) {
  const rows = ["Horodatage UTC;Capteur;Mesure;Valeur;Unité"];
  for (const key of only ? [only] : keys) {
    const { device, label, unit } = metrics[key];
    for (const [at, value] of series[key] ?? []) {
      if (at >= start)
        rows.push(
          [new Date(at).toISOString(), device, label, String(value).replace(".", ","), unit].join(";"),
        );
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "hollyweather-" + (only ? only + "-" : "") + new Date().toISOString().slice(0, 10) + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export function color(key: Key) {
  return { "--tint": styles[key].color } as CSSProperties;
}
