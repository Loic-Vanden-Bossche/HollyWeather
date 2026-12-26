export type Field = {
  id: string;
  name: string;
  group: string;
  unit: string;
  colors: string[];
  stops: number[];
  digits: number;
};

// Les valeurs de la légende et du curseur partagent les mêmes unités que la grille.
const temperature = ["#9a64ef", "#466bf1", "#30c3ff", "#49dfa5", "#e7eb68", "#ff8c43", "#d83064"];
const breeze = ["#204889", "#348ce7", "#31d3d8", "#72e779", "#ffce46", "#f25c53", "#bc48d8"];
const water = ["#193954", "#2f73d7", "#26c3f4", "#2ddb9b", "#ffdf42", "#fa7250", "#ca41de"];
const clouds = ["#13385e", "#206395", "#488abe", "#78afcb", "#acc9de", "#d0e4ef", "#fcffff"];
const sun = ["#222e59", "#4a6ad2", "#2fb99f", "#cfe344", "#ffbc3a", "#f26437", "#d73870"];
const air = ["#3ce4da", "#59e398", "#e7e867", "#ffb644", "#fb6156", "#d83e8c", "#803bb4"];
const pollen = ["#244963", "#1a9da7", "#75d278", "#eadd50", "#ff9d47", "#ed5e79", "#b94de0"];
const moisture = ["#c9693a", "#f6b95c", "#dfd788", "#81d793", "#28bed5", "#3680ee", "#4c45c2"];
const degrees = [-20, -10, 0, 10, 20, 30, 40];
const percent = [0, 15, 30, 50, 70, 85, 100];
const mm = [0, 0.1, 0.3, 0.8, 2, 5, 10];
const radiation = [0, 50, 150, 300, 500, 750, 1000];

function layer(group: string) {
  return (
    id: string,
    name: string,
    unit: string,
    digits: number,
    stops: number[],
    colors: string[],
  ): Field => ({ group, id, name, unit, digits, stops, colors });
}
const atmosphere = layer("Atmosphère");
const rain = layer("Précipitations");
const sky = layer("Ciel");
const soil = layer("Sol");
const pollutant = layer("Air");
const plant = layer("Pollens");

export const fields: Field[] = [
  atmosphere("temperature_2m", "Température", "°C", 1, degrees, temperature),
  atmosphere("apparent_temperature", "Ressenti", "°C", 1, degrees, temperature),
  atmosphere("relative_humidity_2m", "Humidité relative", "%", 0, percent, moisture),
  atmosphere("dew_point_2m", "Point de rosée", "°C", 1, degrees, temperature),
  atmosphere(
    "pressure_msl",
    "Pression au niveau de la mer",
    "hPa",
    0,
    [965, 985, 1000, 1013, 1024, 1035, 1050],
    temperature,
  ),
  atmosphere(
    "surface_pressure",
    "Pression au sol",
    "hPa",
    0,
    [600, 800, 900, 960, 995, 1020, 1050],
    temperature,
  ),
  atmosphere("wind_speed_10m", "Vent à 10 m", "km/h", 1, [0, 5, 12, 22, 38, 62, 100], breeze),
  atmosphere("wind_gusts_10m", "Rafales", "km/h", 1, [0, 10, 20, 36, 60, 90, 130], breeze),

  rain("precipitation", "Cumul sur 15 min", "mm", 1, mm, water),
  rain("rain", "Pluie sur 15 min", "mm", 1, mm, water),
  rain("showers", "Averses sur 15 min", "mm", 1, mm, water),
  rain("snowfall", "Neige sur 15 min", "cm", 1, [0, 0.1, 0.2, 0.5, 1, 2, 4], clouds),
  rain("precipitation_probability", "Probabilité de précipitations", "%", 0, percent, water),
  rain("snow_depth", "Neige au sol", "cm", 1, [0, 1, 5, 15, 30, 60, 120], clouds),
  rain(
    "freezing_level_height",
    "Isotherme 0 °C",
    "m",
    0,
    [0, 500, 1000, 1500, 2500, 3500, 5000],
    temperature,
  ),
  rain("cape", "Instabilité · CAPE", "J/kg", 0, [0, 50, 200, 500, 1000, 2000, 4000], water),

  sky("cloud_cover", "Nébulosité", "%", 0, percent, clouds),
  sky("cloud_cover_low", "Nuages bas", "%", 0, percent, clouds),
  sky("cloud_cover_mid", "Nuages moyens", "%", 0, percent, clouds),
  sky("cloud_cover_high", "Nuages élevés", "%", 0, percent, clouds),
  sky("visibility", "Visibilité", "km", 1, [0, 0.5, 1, 5, 10, 20, 50], [...clouds].reverse()),
  sky("uv_index", "Indice UV", "", 1, [0, 1, 3, 5, 7, 9, 12], sun),
  sky("shortwave_radiation", "Rayonnement global", "W/m²", 0, radiation, sun),
  sky("direct_radiation", "Rayonnement direct", "W/m²", 0, radiation, sun),

  soil("soil_temperature_0cm", "Température de surface", "°C", 1, degrees, temperature),
  soil("soil_temperature_6cm", "Température à 6 cm", "°C", 1, degrees, temperature),
  soil("soil_temperature_18cm", "Température à 18 cm", "°C", 1, degrees, temperature),
  soil("soil_temperature_54cm", "Température à 54 cm", "°C", 1, degrees, temperature),
  soil("soil_moisture_0_to_1cm", "Humidité à 0–1 cm", "% vol.", 1, [0, 5, 15, 25, 35, 45, 60], moisture),
  soil("soil_moisture_3_to_9cm", "Humidité à 3–9 cm", "% vol.", 1, [0, 5, 15, 25, 35, 45, 60], moisture),
  soil("soil_moisture_27_to_81cm", "Humidité à 27–81 cm", "% vol.", 1, [0, 5, 15, 25, 35, 45, 60], moisture),
  soil(
    "evapotranspiration",
    "Évapotranspiration sur 15 min",
    "mm",
    2,
    [0, 0.01, 0.03, 0.06, 0.1, 0.2, 0.4],
    sun,
  ),

  pollutant("european_aqi", "Indice européen", "EAQI", 0, [0, 20, 40, 60, 80, 100, 150], air),
  pollutant("pm2_5", "Particules PM₂,₅", "µg/m³", 1, [0, 5, 10, 15, 25, 50, 100], air),
  pollutant("pm10", "Particules PM₁₀", "µg/m³", 1, [0, 10, 20, 35, 50, 75, 150], air),
  pollutant("ozone", "Ozone · O₃", "µg/m³", 1, [0, 30, 60, 90, 120, 160, 240], air),
  pollutant("nitrogen_dioxide", "Dioxyde d’azote · NO₂", "µg/m³", 1, [0, 5, 15, 30, 60, 100, 200], air),
  pollutant("sulphur_dioxide", "Dioxyde de soufre · SO₂", "µg/m³", 1, [0, 1, 3, 8, 20, 50, 100], air),
  pollutant(
    "carbon_monoxide",
    "Monoxyde de carbone · CO",
    "µg/m³",
    0,
    [0, 100, 200, 300, 500, 800, 1500],
    air,
  ),
  pollutant("dust", "Poussières désertiques", "µg/m³", 1, [0, 1, 5, 10, 25, 75, 150], pollen),
  pollutant(
    "aerosol_optical_depth",
    "Épaisseur optique des aérosols",
    "",
    2,
    [0, 0.05, 0.1, 0.2, 0.4, 0.8, 1.5],
    pollen,
  ),
  pollutant("ammonia", "Ammoniac · NH₃", "µg/m³", 1, [0, 1, 2, 4, 8, 16, 32], air),

  ...Object.entries({
    alder_pollen: "Aulne",
    birch_pollen: "Bouleau",
    grass_pollen: "Graminées",
    mugwort_pollen: "Armoise",
    olive_pollen: "Olivier",
    ragweed_pollen: "Ambroisie",
  }).map(([id, name]) => plant(id, name, "grains/m³", 1, [0, 1, 5, 15, 40, 100, 250], pollen)),
];

const side = 5;
const count = side * side;
const radians = Math.PI / 180;
const mercator = (lat: number) => 0.5 - Math.asinh(Math.tan(lat * radians)) / (2 * Math.PI);
const latitude = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / radians;
const wrap = (lon: number) => lon - 360 * Math.floor((lon + 180) / 360);
type Area = { west: number; east: number; north: number; south: number; top: number; step: number };
type Samples = (number | null)[];
export type Patch = Area & { time: number; values: Record<string, Samples> };
export type Band = {
  width: number;
  height: number;
  west: number;
  east: number;
  south: number;
  north: number;
  northFirst: boolean;
  time: number;
  model: string;
  data: Float32Array;
  v?: Float32Array;
};
export type Grid = Patch | { time: number; bands: Band[] } | { time: number; patches: Patch[] };

// Les emprises régionales se calent sur des nœuds Mercator entiers.
function areaFor(lat: number, lon: number, resolution: number, cams: boolean): Area {
  if (![lat, lon, resolution].every(Number.isFinite)) throw Error("Position de carte invalide");
  const level = Math.min(cams ? 10 : 13, Math.floor(resolution));
  const span = Math.min(1, 3 / 2 ** level);
  const snap = (n: number) => Math.round((n * 4) / span) * (span / 4);
  const left = span === 1 ? 0 : snap(0.5 + wrap(lon) / 360) - span / 2;
  const centerY = mercator(Math.min(85.051129, Math.max(-85.051129, lat)));
  const top = Math.max(0, Math.min(1 - span, snap(centerY) - span / 2));
  return {
    west: left * 360 - 180,
    east: (left + span) * 360 - 180,
    north: latitude(top),
    south: latitude(top + span),
    top,
    step: span / (side - 1),
  };
}

type Reading = Record<string, number | null>;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
function convert(id: string, value: unknown) {
  if (!finite(value)) return null;
  if (id === "visibility") return value / 1000;
  if (id === "snow_depth" || id.startsWith("soil_moisture_")) return value * 100;
  return value;
}

// Le vent météo est donné par sa provenance en degrés depuis le nord. Passer en vecteurs
// avant l’interpolation pour que les directions 359° et 1° restent proches.
function component(reading: Reading, trig: (angle: number) => number) {
  const speed = reading.wind_speed_10m;
  if (speed === 0) return 0;
  const direction = reading.wind_direction_10m;
  return finite(speed) && finite(direction) ? (-speed / 3.6) * trig(direction * radians) : null;
}

const cooldown = new Map<string, number>();
async function request(cams: boolean, variables: Set<string>, latitude: string, longitude: string) {
  const endpoint = cams
    ? "https://air-quality-api.open-meteo.com/v1/air-quality"
    : "https://api.open-meteo.com/v1/forecast";
  if (Date.now() < (cooldown.get(endpoint) ?? 0)) throw Error("Limite Open-Meteo atteinte");
  const params = new URLSearchParams({
    latitude,
    longitude,
    current: [...variables].join(","),
    timeformat: "unixtime",
    cell_selection: latitude.includes(",") ? "nearest" : "land",
  });
  if (!cams) params.set("wind_speed_unit", "kmh");
  const response = await fetch(endpoint + "?" + params, {
    signal: AbortSignal.timeout(12_000),
    referrerPolicy: "no-referrer",
    credentials: "omit",
  }).catch(() => {
    throw Error("Connexion à Open-Meteo indisponible");
  });
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after")) || 60;
    cooldown.set(endpoint, Date.now() + seconds * 1000);
    throw Error("Limite Open-Meteo atteinte");
  }
  if (!response.ok) throw Error("Couche Open-Meteo indisponible");
  return response.json().catch(() => null) as Promise<unknown>;
}

export type Spot = { time: number; reading: Reading };
const spots = new Map<string, Promise<Spot>>();
export function getSpot(field: Field, lat: number, lon: number) {
  const cams = field.group === "Air" || field.group === "Pollens";
  const x = wrap(lon).toFixed(4),
    y = lat.toFixed(4);
  const key = [field.group, x, y, Math.floor(Date.now() / ((cams ? 60 : 15) * 60_000))].join("/");
  let task = spots.get(key);
  if (!task) {
    const variables = new Set(fields.filter((f) => f.group === field.group).map((f) => f.id));
    if (!cams) variables.add("wind_speed_10m").add("wind_direction_10m");
    task = request(cams, variables, y, x)
      .then((payload) => {
        const current = (payload as { current?: Reading } | null)?.current;
        if (!current || !finite(current.time)) throw Error("Point sans données");
        const reading: Reading = {};
        for (const id of variables) reading[id] = convert(id, current[id]);
        return { time: current.time * 1000, reading };
      })
      .catch((e) => {
        spots.delete(key);
        throw e;
      });
    if (spots.size >= 32) spots.delete(spots.keys().next().value!);
    spots.set(key, task);
  }
  return task;
}

async function download(area: Area, group: string, cams: boolean): Promise<Patch> {
  const ids = fields.filter((item) => item.group === group).map((item) => item.id);
  const variables = new Set(ids);
  if (!cams) variables.add("wind_speed_10m").add("wind_direction_10m");
  const lat = [],
    lon = [];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      lat.push(latitude(area.top + y * area.step).toFixed(5));
      lon.push(wrap(area.west + 360 * x * area.step).toFixed(5));
    }
  }
  const payload = await request(cams, variables, lat.join(","), lon.join(","));
  if (!Array.isArray(payload) || payload.length !== count) throw Error("Grille météo incomplète");
  // L’API omet location_id pour le premier point. Ne pas mélanger deux instants de modèle.
  const time = payload.find((p) => finite(p?.current?.time))?.current.time;
  if (!finite(time)) throw Error("Grille météo sans date");
  const points: Reading[] = Array.from({ length: count }, () => ({}));
  payload.forEach((point, index) => {
    const slot = point?.location_id ?? index;
    if (Number.isInteger(slot) && slot >= 0 && slot < count && point?.current?.time === time)
      points[slot] = point.current;
  });
  const values: Patch["values"] = {};
  for (const id of ids) values[id] = points.map((point) => convert(id, point[id]));
  if (!cams) {
    values.u = points.map((point) => component(point, Math.sin));
    values.v = points.map((point) => component(point, Math.cos));
  }
  return { ...area, time: time * 1000, values };
}

const storage = "hollyweather.atlas.v2";
const cache = new Map<string, Patch>();
const loading = new Map<string, Promise<Patch>>();
const maximum = 32;
let restored = false;

function restore() {
  if (restored) return;
  restored = true;
  try {
    const entries = JSON.parse(localStorage.getItem(storage) ?? "[]");
    if (!Array.isArray(entries)) return;
    for (const [key, grid] of entries.slice(-maximum) as [string, Patch][]) {
      if (
        typeof key === "string" &&
        grid &&
        [grid.time, grid.west, grid.east, grid.top, grid.step, grid.north, grid.south].every(finite) &&
        grid.step > 0 &&
        Object.values(grid.values).every(
          (a) => Array.isArray(a) && a.length === count && a.every((v) => v === null || finite(v)),
        )
      )
        cache.set(key, grid);
    }
  } catch {
    // Stockage inaccessible ou données corrompues.
  }
}

function save(key: string, grid: Patch) {
  if (cache.size >= maximum) cache.delete(cache.keys().next().value!);
  cache.set(key, grid);
  try {
    localStorage.setItem(storage, JSON.stringify([...cache]));
  } catch {
    // Le cache en mémoire reste disponible.
  }
  return grid;
}

/** Un seul appel pour 25 coordonnées et 10 variables au plus. Aucune actualisation hors demande. */
export async function getGrid(field: Field, lat: number, lon: number, resolution: number): Promise<Patch> {
  const cams = field.group === "Air" || field.group === "Pollens";
  const area = areaFor(lat, lon, resolution, cams);
  const period = (cams ? 60 : 15) * 60_000;
  const key = [field.group, area.west, area.top, area.step, Math.floor(Date.now() / period)].join("/");
  restore();
  let grid = cache.get(key);
  if (!grid?.values[field.id]) {
    let task = loading.get(key);
    if (!task) {
      task = download(area, field.group, cams)
        .then((result) => save(key, result))
        .finally(() => loading.delete(key));
      loading.set(key, task);
    }
    grid = await task;
  }
  if (!grid.values[field.id]?.some(finite)) throw Error("Pas de données pour cette couche dans la zone");
  return grid;
}

// Les quatre poids bilinéaires sont renormalisés près des données absentes.
// Une couverture inférieure à la moitié reste transparente.
function sample(values: Samples | undefined, x: number, y: number): number | null {
  const limit = side - 1;
  if (!values || !(x >= -1e-8 && y >= -1e-8 && x <= limit + 1e-8 && y <= limit + 1e-8)) return null;
  const left = Math.max(0, Math.min(limit - 1, Math.floor(x)));
  const top = Math.max(0, Math.min(limit - 1, Math.floor(y)));
  const dx = Math.min(1, Math.max(0, x - left));
  const dy = Math.min(1, Math.max(0, y - top));
  const index = top * side + left;
  const a = values[index],
    b = values[index + 1],
    c = values[index + side],
    d = values[index + side + 1];
  const wa = a === null ? 0 : (1 - dx) * (1 - dy);
  const wb = b === null ? 0 : dx * (1 - dy);
  const wc = c === null ? 0 : (1 - dx) * dy;
  const wd = d === null ? 0 : dx * dy;
  const total = wa + wb + wc + wd;
  if (total < 0.5) return null;
  return ((a ?? 0) * wa + (b ?? 0) * wb + (c ?? 0) * wc + (d ?? 0) * wd) / total;
}

function column(grid: Patch, lon: number) {
  const center = (grid.east + grid.west) / 2;
  return (lon + 360 * Math.round((center - lon) / 360) - grid.west) / (360 * grid.step);
}

// Les grilles natives sont en degrés, pas en Mercator. Leurs bornes désignent
// les centres des cellules extrêmes. Sur une grille mondiale, la colonne qui
// suit le dernier méridien est la première, sans dupliquer l’antiméridien.
function nativeSample(b: Band, pixels: Float32Array, lon: number, lat: number) {
  const { width: w, height: h, west, east, north, south } = b;
  const dx = (east - west) / (w - 1);
  const x = (lon - west - 360 * Math.floor((lon - west) / 360)) / dx;
  const y = ((b.northFirst ? north - lat : lat - south) * (h - 1)) / (north - south);
  const global = Math.abs(dx * w - 360) < 0.001;
  if (y < 0 || y > h - 1 || (!global && x > w - 1)) return null;
  const i = Math.min(w - 1, Math.floor(x)),
    j = Math.min(h - 2, Math.floor(y));
  const l = j * w + i,
    r = i === w - 1 ? (global ? j * w : l) : l + 1;
  const fx = x - i,
    fy = y - j;
  const a = pixels[l],
    c = pixels[l + w],
    d = pixels[r + w],
    e = pixels[r];
  if (Number.isFinite(a + c + d + e)) return (a + (e - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  // Éviter qu’un point manquant annule un voisin valide de poids 1.
  const wa = Number.isFinite(a) ? (1 - fx) * (1 - fy) : 0,
    we = Number.isFinite(e) ? fx * (1 - fy) : 0;
  const wc = Number.isFinite(c) ? (1 - fx) * fy : 0,
    wd = Number.isFinite(d) ? fx * fy : 0;
  const total = wa + we + wc + wd;
  if (total < 0.5) return null;
  return ((wa ? a * wa : 0) + (we ? e * we : 0) + (wc ? c * wc : 0) + (wd ? d * wd : 0)) / total;
}

function readBand(b: Band, lon: number, lat: number) {
  const u = nativeSample(b, b.data, lon, lat);
  if (u == null || !b.v) return u;
  const v = nativeSample(b, b.v, lon, lat);
  return v === null ? null : Math.hypot(u, v) * 3.6;
}

export function sourceAt(grid: Grid, lon: number, lat: number) {
  if (!("bands" in grid)) return null;
  return grid.bands.find((b) => readBand(b, lon, lat) !== null);
}

export function interpolate(grid: Grid, field: Field, lon: number, lat: number): number | null {
  if ("bands" in grid) {
    for (const b of grid.bands) {
      const value = readBand(b, lon, lat);
      if (value !== null) return value;
    }
    return null;
  }
  if ("patches" in grid && field.id === "wind_speed_10m") {
    const vector = windAt(grid, lon, lat);
    return vector && Math.hypot(vector.u, vector.v) * 3.6;
  }
  return patchSample(grid, field.id, lon, mercator(lat));
}

function patchSample(grid: Patch | { patches: Patch[] }, id: string, lon: number, py: number) {
  if (!("patches" in grid)) return sample(grid.values[id], column(grid, lon), (py - grid.top) / grid.step);
  // Champs sans grille native régulière. Raccord sur la dernière maille
  // de chaque domaine fixe, indépendant de la position de la caméra.
  let value = 0,
    left = 1;
  for (const p of grid.patches) {
    const x = column(p, lon),
      y = (py - p.top) / p.step;
    const v = sample(p.values[id], x, y);
    if (v === null) continue;
    const blend = Math.min(1, Math.max(0, Math.min(x, y, side - 1 - x, side - 1 - y)));
    value += v * left * blend;
    left *= 1 - blend;
    if (left === 0) return value;
  }
  return left < 1 ? value / (1 - left) : null;
}

/** Composantes vers l’est et le nord, en m/s. */
export function windAt(grid: Grid, lon: number, lat: number) {
  if ("bands" in grid) {
    for (const b of grid.bands) {
      if (!b.v) continue;
      const u = nativeSample(b, b.data, lon, lat);
      if (u === null) continue;
      const v = nativeSample(b, b.v, lon, lat);
      if (v !== null) return { u, v };
    }
    return null;
  }
  const y = mercator(lat);
  const u = patchSample(grid, "u", lon, y);
  const v = patchSample(grid, "v", lon, y);
  return u === null || v === null ? null : { u, v };
}

// Une tuile XYZ couvre toujours le même rectangle Mercator, caméra inclinée
// ou non. Les échantillons sont pris au centre exact de chaque texel.
export function pixels(grid: Grid, field: Field, z: number, tileX: number, tileY: number, size: number) {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const scale = 1 / 2 ** z,
    step = scale / size;
  const west = (tileX * scale + 0.5 * step) * 360 - 180;
  const colors = field.colors.map((hex) =>
    [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)),
  );
  const stops = field.stops;
  for (let y = 0; y < size; y++) {
    const lat = latitude(tileY * scale + (y + 0.5) * step);
    for (let x = 0; x < size; x++) {
      const v = interpolate(grid, field, west + x * step * 360, lat);
      if (v === null) continue;
      let i = 1;
      while (i < stops.length - 1 && v > stops[i]) i++;
      const amount = Math.max(0, Math.min(1, (v - stops[i - 1]) / (stops[i] - stops[i - 1])));
      const offset = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) rgba[offset + c] = colors[i - 1][c] * (1 - amount) + colors[i][c] * amount;
      rgba[offset + 3] = 255;
    }
  }
  return rgba;
}
