import type { AlertKind, AlertPlace, AlertSettings, WeatherNotice } from "@hollyweather/shared";

type Hazard = Exclude<AlertKind, "vigilance" | "daily">;
type Series = { time: number[]; [name: string]: (number | null)[] };
type Forecast = { timezone: string; minutely_15?: Series; hourly?: Series; daily?: Series };

const minute = 60_000;
const quarter = 15 * minute;
const hour = 60 * minute;
const cache = new Map<string, { until: number; request: Promise<Forecast> }>();
const location = (place: AlertPlace) => place.lat + "," + place.lon;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const clock = (zone: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const quantity = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const fmt = (n: number) => quantity.format(n);
const storms = [95, 96, 97, 99];

async function download(place: AlertPlace): Promise<Forecast> {
  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    timezone: "auto",
    timeformat: "unixtime",
    wind_speed_unit: "kmh",
    minutely_15: "precipitation,rain,showers,snowfall,weather_code,wind_gusts_10m,temperature_2m",
    hourly: "uv_index,temperature_2m,wind_gusts_10m,weather_code,snowfall",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max,uv_index_max",
    // L’historique sert uniquement à retrouver le début d’un épisode déjà en cours.
    past_minutely_15: "96",
    forecast_minutely_15: "12",
    past_hours: "24",
    forecast_hours: "5",
    forecast_days: "2",
  });
  const response = await fetch("https://api.open-meteo.com/v1/forecast?" + params, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Error("Prévisions Open-Meteo indisponibles");
  const data: Forecast = await response.json();
  if (
    typeof data?.timezone !== "string" ||
    ![data.minutely_15, data.hourly].some((s) => Array.isArray(s?.time) && s.time.some(finite))
  )
    throw Error("Prévisions Open-Meteo invalides");
  clock(data.timezone);
  return data;
}

/** Une prévision partagée entre les abonnements d’un même lieu, évaluée avec leurs seuils respectifs. */
export async function forecast(settings: AlertSettings, now: number): Promise<WeatherNotice[]> {
  if (!settings.enabled.some((kind) => kind !== "vigilance")) return [];
  for (const [key, entry] of cache) if (entry.until <= now) cache.delete(key);
  const key = location(settings.place);
  let entry = cache.get(key);
  if (!entry) {
    const request = download(settings.place).catch((error) => {
      if (cache.get(key)?.request === request) cache.delete(key);
      throw error;
    });
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    entry = { until: now + 4 * minute, request };
    cache.set(key, entry);
  }
  return evaluateForecast(await entry.request, settings, now);
}

function description(code: number) {
  if (storms.includes(code)) return "Orages possibles";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Neige possible";
  if ([56, 57, 66, 67].includes(code)) return "Pluie verglaçante possible";
  if ([80, 81, 82].includes(code)) return "Averses possibles";
  if ([51, 53, 55, 61, 63, 65].includes(code)) return "Pluie possible";
  if (code === 45 || code === 48) return "Brouillard";
  return ["Ciel dégagé", "Plutôt dégagé", "Éclaircies", "Ciel couvert"][code];
}

function bulletin(daily: Series, index: number) {
  const code = daily.weather_code?.[index];
  const min = daily.temperature_2m_min?.[index];
  const max = daily.temperature_2m_max?.[index];
  const chance = daily.precipitation_probability_max?.[index];
  const gust = daily.wind_gusts_10m_max?.[index];
  const uv = daily.uv_index_max?.[index];
  return [
    finite(code) && description(code),
    finite(min) && finite(max) && fmt(min) + " à " + fmt(max) + " °C",
    finite(chance) && chance > 0 && "Précipitations " + fmt(chance) + " %",
    finite(gust) && "Rafales " + fmt(gust) + " km/h",
    finite(uv) && "UV " + fmt(uv),
  ]
    .filter(Boolean)
    .join(" · ");
}

function liquid(series: Series, i: number) {
  const rain = series.rain?.[i];
  const showers = series.showers?.[i];
  if (finite(rain) && finite(showers)) return rain + showers;
  // Le cumul total inclut la neige. Ne l’utiliser que si on sait qu’il n’a pas neigé.
  const total = series.precipitation?.[i];
  const known = finite(rain) ? rain : showers;
  if (finite(total) && series.snowfall?.[i] === 0) return Math.max(total, known ?? 0);
  return known;
}

function measurement(kind: Hazard, series: Series, i: number) {
  switch (kind) {
    case "rain":
      return liquid(series, i);
    case "snow":
      return series.snowfall?.[i];
    case "storm":
      return series.weather_code?.[i];
    case "wind":
      return series.wind_gusts_10m?.[i];
    case "heat":
    case "frost":
      return series.temperature_2m?.[i];
    case "uv":
      return series.uv_index?.[i];
  }
}

function matches(kind: Hazard, n: number, settings: AlertSettings) {
  switch (kind) {
    case "rain":
      return n > 0 && n >= settings.rainMm;
    case "snow":
      return n > 0;
    case "storm":
      return storms.includes(n);
    case "wind":
      return n >= settings.gust;
    case "heat":
      return n >= settings.heat;
    case "frost":
      return n <= 0;
    case "uv":
      return n >= settings.uv;
  }
}

function message(kind: Hazard, n: number, when: string) {
  const amount = fmt(n);
  switch (kind) {
    case "rain":
      return { title: "Pluie prévue", body: amount + " mm de pluie " + when };
    case "snow":
      return { title: "Neige prévue", body: amount + " cm de neige " + when };
    case "storm":
      return {
        title: n === 96 || n === 99 ? "Orage avec grêle possible" : "Orage possible",
        body: "Risque d’orage " + when,
      };
    case "wind":
      return { title: "Fortes rafales", body: "Jusqu’à " + amount + " km/h " + when };
    case "frost":
      return { title: "Risque de gel", body: amount + " °C " + when };
    case "heat":
      return { title: "Chaleur prévue", body: amount + " °C " + when };
    case "uv":
      return { title: "Indice UV élevé", body: "Indice moyen de " + amount + " " + when };
  }
}

/** Les dates reçues sont en secondes UTC. Seules les températures sont instantanées.
 * Les cumuls, rafales, orages et UV concernent le pas qui se termine à l’heure annoncée.
 * Voir https://open-meteo.com/en/docs */
export function evaluateForecast(data: Forecast, settings: AlertSettings, now: number): WeatherNotice[] {
  const notices: WeatherNotice[] = [];
  const end = now + settings.lead * minute;
  const day = new Intl.DateTimeFormat("fr-CA", { timeZone: data.timezone });
  const time = clock(data.timezone);
  const today = day.format(now);
  const localClock = time.format(now);

  function check(kind: Hazard, series: Series | undefined, step: number) {
    if (!Array.isArray(series?.time)) return false;
    const instant = kind === "frost" || kind === "heat";
    let available = false;
    let episode: number | undefined;
    for (let i = 0; i < series.time.length; i++) {
      const stamp = series.time[i] * 1000;
      const start = instant ? stamp : stamp - step;
      if (instant ? stamp > end : start >= end) break;
      const n = measurement(kind, series, i);
      const eligible = instant ? stamp >= now : stamp > now;
      if (eligible && finite(n)) available = true;
      if (!finite(n) || !matches(kind, n, settings)) {
        episode = undefined;
        continue;
      }
      if (i > 0 && series.time[i - 1] * 1000 !== stamp - step) episode = undefined;
      episode ??= start;
      if (!eligible) continue;
      // Si l’épisode remonte au-delà de l’historique disponible, sa clé ne glisse pas à chaque requête.
      const first = series.time[0] * 1000 - (instant ? 0 : step);
      const when = instant
        ? "à " + time.format(stamp)
        : "entre " + time.format(start) + " et " + time.format(stamp);
      notices.push({
        kind,
        key: [kind, location(settings.place), episode === first ? today : episode].join("/"),
        expires: instant ? stamp + step : stamp,
        ...message(kind, n, when),
      });
      return true;
    }
    return available;
  }

  for (const kind of new Set(settings.enabled)) {
    if (kind === "vigilance") continue;
    if (kind === "daily") {
      if (!Array.isArray(data.daily?.time) || Number(localClock.slice(0, 2)) !== settings.dailyHour) continue;
      // Le milieu du jour résiste au décalage d’une heure lors d’un changement d’heure légale.
      const i = data.daily.time.findIndex((t) => day.format(t * 1000 + 12 * hour) === today);
      if (i < 0) continue;
      const body = bulletin(data.daily, i);
      if (body)
        notices.push({
          kind,
          title: "Météo du jour",
          body,
          key: [kind, location(settings.place), today].join("/"),
          expires: now - (now % minute) + (60 - Number(localClock.slice(-2))) * minute,
        });
      continue;
    }
    // UV horaire. Ne jamais convertir un cumul de pluie sur une heure en seuil de 15 minutes.
    if (kind !== "uv" && check(kind, data.minutely_15, quarter)) continue;
    if (kind !== "rain") check(kind, data.hourly, hour);
  }
  return notices;
}
