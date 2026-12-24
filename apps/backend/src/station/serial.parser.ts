import type { Key, Values } from "@hollyweather/shared";

const labels = new Map<string, Key>([
  ["ambiance/Temperature", "temperature"],
  ["ambiance/Humidite", "humidity"],
  ["ambiance/Pression", "pressure"],
  ["lumiere/Luminosite", "light"],
  ["qualite_air/Indice COV", "voc"],
  ["qualite_air/Indice NOx", "nox"],
  ["niveau_sonore/Crete", "peak"],
  ["niveau_sonore/RMS", "rms"],
  ["radar/Presence", "presence"],
  ["radar/Statique", "still"],
  ["radar/Mouvement", "moving"],
  ["radar/Distance", "distance"],
]);

const ikea =
  /^ALPSTUGA CO2=(\S+) ppm PM1=(\S+) PM2\.5=(\S+) PM4=(\S+) PM10=(\S+) ug\/m3 T=(\S+) C RH=(\S+) % errors=\d+$/;
const ikeaKeys: Key[] = ["co2", "pm1", "pm25", "pm4", "pm10", "ikeaTemp", "ikeaHumidity"];

// Seules les mesures attendues passent le filtre. Aucun journal brut n'est conservé.
export function parseLine(raw: string): Values | null {
  const clean = raw.replace(/\x1b\[[0-9;]*m/g, "").trim();
  const match = clean.match(/\[(\w+):\d+\]:\s*(.+)$/);
  if (!match) return null;
  const [, tag, text] = match;
  if (tag === "star_injector") {
    const data = ikea.exec(text);
    if (!data) return null;
    // Au démarrage, le SEN63C peut déjà fournir les particules pendant
    // que le CO₂ est encore indisponible (nan).
    const values: Values = {};
    for (const [i, key] of ikeaKeys.entries()) {
      const field = data[i + 1];
      if (!/^-?\d+(\.\d+)?$/.test(field)) continue;
      const value = Number(field);
      if (Number.isFinite(value) && (key === "ikeaTemp" || value >= 0)) values[key] = value;
    }
    return Object.keys(values).length ? values : null;
  }
  const measurement = /^(.+?) = (oui|non|-?\d+(?:\.\d+)?)(?: (?:C|%|hPa|lx|dBFS|cm))?$/.exec(text);
  if (!measurement) return null;
  const key = labels.get(tag + "/" + measurement[1]);
  if (!key) return null;
  const value = measurement[2];
  const isState = value === "oui" || value === "non";
  if (isState !== ["presence", "moving", "still"].includes(key)) return null;
  const number = value === "oui" ? 1 : value === "non" ? 0 : Number(value);
  return Number.isFinite(number) ? { [key]: number } : null;
}
