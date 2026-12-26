import { useCallback, useEffect, useRef, useState } from "react";

export type Place = {
  name: string;
  country: string;
  region?: string;
  lat: number;
  lon: number;
  timezone?: string;
};
export const defaultPlace: Place = {
  name: "Conflans-Sainte-Honorine",
  region: "Yvelines",
  country: "France",
  lat: 49.00158,
  lon: 2.09694,
};

// Ces listes définissent à la fois la requête, le décodage et les types du tableau de bord.
const conditions = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "dew_point_2m",
  "is_day",
  "precipitation",
  "rain",
  "showers",
  "snowfall",
  "weather_code",
  "cloud_cover",
  "pressure_msl",
  "surface_pressure",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "visibility",
  "uv_index",
  "shortwave_radiation",
  "precipitation_probability",
  "cape",
  "cloud_cover_low",
  "cloud_cover_mid",
  "cloud_cover_high",
  "freezing_level_height",
] as const;
const daily = [
  "sunrise",
  "sunset",
  "temperature_2m_min",
  "temperature_2m_max",
  "apparent_temperature_min",
  "apparent_temperature_max",
  "weather_code",
  "uv_index_max",
  "precipitation_sum",
  "rain_sum",
  "showers_sum",
  "snowfall_sum",
  "precipitation_probability_max",
  "precipitation_hours",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "wind_direction_10m_dominant",
  "daylight_duration",
  "sunshine_duration",
  "shortwave_radiation_sum",
] as const;
const quarters = ["precipitation", "rain", "snowfall", "weather_code", "temperature_2m"] as const;
const pollution = [
  "european_aqi",
  "pm10",
  "pm2_5",
  "carbon_monoxide",
  "nitrogen_dioxide",
  "sulphur_dioxide",
  "ozone",
  "alder_pollen",
  "birch_pollen",
  "grass_pollen",
  "mugwort_pollen",
  "olive_pollen",
  "ragweed_pollen",
  "dust",
] as const;

type Reading<K extends string> = { time: number } & Record<K, number | null>;
export type Conditions = Reading<(typeof conditions)[number]>;
export type Hour = Conditions;
export type Day = Reading<(typeof daily)[number]>;
export type Quarter = Reading<(typeof quarters)[number]>;
export type Air = Reading<(typeof pollution)[number]>;
export type Weather = {
  timezone: string;
  elevation: number | null;
  fetchedAt: number;
  current: Conditions;
  hourly: Hour[];
  daily: Day[];
  minutely_15: Quarter[];
  air?: Air;
};

type Point = Pick<Place, "lat" | "lon">;
type Payload = Record<string, unknown>;
const isObject = (value: unknown): value is Payload => value !== null && typeof value === "object";
const numeric = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

async function request(url: string, params: Record<string, string>, signal?: AbortSignal): Promise<Payload> {
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url + "?" + new URLSearchParams(params), {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw Error("Open-Meteo indisponible");
  const data: unknown = await response.json();
  if (!isObject(data) || data.error) throw Error("Réponse Open-Meteo invalide");
  return data;
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const name = query.trim();
  if (name.length < 2) return [];
  const { results } = await request(
    "https://geocoding-api.open-meteo.com/v1/search",
    { name, count: "6", language: "fr" },
    signal,
  );
  if (!Array.isArray(results)) return [];
  const places: Place[] = [];
  for (const result of results) {
    if (!isObject(result) || typeof result.name !== "string") continue;
    const lat = numeric(result.latitude);
    const lon = numeric(result.longitude);
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const region = result.country_code === "FR" && result.admin2 ? result.admin2 : result.admin1;
    places.push({
      name: result.name,
      country: typeof result.country === "string" ? result.country : "",
      region: typeof region === "string" ? region : undefined,
      ...(typeof result.timezone === "string" && validZone(result.timezone)
        ? { timezone: result.timezone }
        : {}),
      lat,
      lon,
    });
  }
  return places;
}

function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("fr-FR", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

// Uniquement les instants passent de secondes UTC à millisecondes. Les durées conservent leurs unités.
function row<K extends string>(source: unknown, fields: readonly K[], index?: number): Reading<K> {
  if (!isObject(source)) throw Error("Série absente");
  const read = (field: string) => {
    const values = source[field];
    return numeric(index === undefined ? values : Array.isArray(values) ? values[index] : null);
  };
  const time = read("time");
  if (time === null) throw Error("Horodatage absent");
  const reading: Record<string, number | null> = { time: time * 1000 };
  for (const field of fields) {
    const value = read(field);
    reading[field] = value !== null && (field === "sunrise" || field === "sunset") ? value * 1000 : value;
  }
  return reading as Reading<K>;
}

function series<K extends string>(source: unknown, fields: readonly K[]) {
  if (!isObject(source) || !Array.isArray(source.time)) return [];
  return source.time.map((_, index) => row(source, fields, index));
}

type Entry = { key: string; fetchedAt: number; forecast: Payload; air?: Payload };
function decode({ forecast, fetchedAt, air }: Entry): Weather {
  const { timezone } = forecast;
  if (typeof timezone !== "string") throw Error("Fuseau horaire absent");
  // Refuser aussi les fuseaux invalides du cache avant de les confier au rendu.
  new Intl.DateTimeFormat("fr-FR", { timeZone: timezone });
  const hourly = series(forecast.hourly, conditions);
  const days = series(forecast.daily, daily);
  if (!hourly.length || !days.length) throw Error("Prévisions absentes");
  return {
    timezone,
    fetchedAt,
    elevation: numeric(forecast.elevation),
    current: row(forecast.current, conditions),
    hourly,
    daily: days,
    minutely_15: series(forecast.minutely_15, quarters),
    air: numeric(air?.time) === null ? undefined : row(air, pollution),
  };
}

const quarter = 15 * 60_000;
const expires = 24 * 60 * 60_000;
const storageKey = "hollyweather.weather.v1";
const locationKey = ({ lat, lon }: Point) => lat + "," + lon;
const pending = new Map<string, Promise<Weather>>();

// Conserver la forme compacte en colonnes d’Open-Meteo pour les trois dernières villes.
function entries(): Entry[] {
  let raw;
  try {
    raw = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  return raw.slice(0, 3).filter((entry) => {
    const age = now - entry?.fetchedAt;
    return Number.isFinite(entry?.fetchedAt) && age >= 0 && age < expires;
  });
}

export function cachedWeather(point: Point): Weather | undefined {
  try {
    const entry = entries().find((item) => item.key === locationKey(point));
    if (entry) return decode(entry);
  } catch {
    // Stockage inaccessible ou données corrompues. La requête réseau reste possible.
  }
}

async function download(point: Point): Promise<Weather> {
  const params = {
    latitude: String(point.lat),
    longitude: String(point.lon),
    timezone: "auto",
    timeformat: "unixtime",
  };
  const [forecast, air] = await Promise.all([
    request("https://api.open-meteo.com/v1/forecast", {
      ...params,
      current: conditions.join(","),
      hourly: conditions.join(","),
      daily: daily.join(","),
      minutely_15: quarters.join(","),
      forecast_days: "14",
      past_days: "1",
      past_minutely_15: "4",
      forecast_minutely_15: "25",
      wind_speed_unit: "kmh",
    }),
    request("https://air-quality-api.open-meteo.com/v1/air-quality", {
      ...params,
      current: pollution.join(","),
    }).catch(() => undefined),
  ]);
  const key = locationKey(point);
  const entry: Entry = {
    key,
    fetchedAt: Date.now(),
    forecast,
    air: isObject(air?.current) ? air.current : undefined,
  };
  const weather = decode(entry);
  try {
    const older = entries().filter((item) => item.key !== key);
    localStorage.setItem(storageKey, JSON.stringify([entry, ...older.slice(0, 2)]));
  } catch {
    // Un stockage plein ou bloqué ne doit pas masquer les prévisions reçues.
  }
  return weather;
}

export function fetchWeather(point: Point): Promise<Weather> {
  const key = locationKey(point);
  const existing = pending.get(key);
  if (existing) return existing;
  const promise = download(point).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

type State = { weather?: Weather; loading: boolean; error?: string; stale: boolean };
export function useWeather({ lat, lon }: Place) {
  const key = locationKey({ lat, lon });
  const initial = { key, loading: true, stale: false };
  const [state, setState] = useState<State & { key: string }>(initial);
  const trigger = useRef(() => {});
  const refresh = useCallback(() => trigger.current(), []);

  useEffect(() => {
    const point = { lat, lon };
    let active = true;
    let loading = false;
    let weather = cachedWeather(point);
    let timer: number;
    // Les conditions courantes sont actualisées à chaque quart d’heure par Open-Meteo.
    const next = () => (weather ? (Math.floor(weather.fetchedAt / quarter) + 1) * quarter + 5000 : 0);
    async function update(force = false) {
      if (!active || loading || document.hidden) return;
      clearTimeout(timer);
      const now = Date.now();
      if (!force && weather && now < next()) {
        setState({ key, weather, loading: false, stale: false });
        timer = window.setTimeout(update, next() - now);
        return;
      }
      loading = true;
      setState({ key, weather, loading, stale: !!weather && now >= next() });
      let error: string | undefined;
      try {
        weather = await fetchWeather(point);
      } catch {
        if (weather && Date.now() - weather.fetchedAt >= expires) weather = undefined;
        error = weather ? "Météo non actualisée" : "Météo indisponible";
      }
      if (!active) return;
      loading = false;
      setState({ key, weather, loading, error, stale: !!weather && !!error });
      timer = window.setTimeout(update, error ? 2 * 60_000 : next() - Date.now());
    }

    const resume = () => void update();
    trigger.current = () => void update(true);
    timer = window.setTimeout(resume, 0);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [key, lat, lon]);

  // Lors d’un changement de lieu, ne jamais montrer un instant les relevés de la ville précédente.
  const { weather, loading, error, stale }: State = state.key === key ? state : initial;
  return { weather, loading, error, stale, refresh };
}
