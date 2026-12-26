import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultAlerts, type AlertKind, type AlertSettings } from "@hollyweather/shared";
import { evaluateForecast, forecast } from "../alerts/forecast";

const timezone = "Europe/Paris";
const now = Date.UTC(2026, 11, 25, 7);
const minute = 60_000;
const times = (...offsets: number[]) => offsets.map((m) => (now + m * minute) / 1000);
const settings = (...enabled: AlertKind[]): AlertSettings => ({
  ...defaultAlerts,
  place: { name: "Conflans-Sainte-Honorine", country: "France", lat: 49.00158, lon: 2.09694, timezone },
  lead: 15,
  enabled,
});

test("Le cumul daté de 08:15 concerne 08:00–08:15 et celui daté de 08:00 est passé", () => {
  const data = {
    timezone,
    minutely_15: { time: times(0, 15, 30), rain: [8, 0.3, 5], showers: [0, 0.2, 0] },
  };
  const cfg = { ...settings("rain"), rainMm: 0.5 };
  const [notice] = evaluateForecast(data, cfg, now);
  assert.equal(notice.kind, "rain");
  assert.match(notice.body, /0,5 mm.*08:00.*08:15/);
  assert.equal(notice.expires, now + 15 * minute);
  assert.deepEqual(evaluateForecast(data, { ...cfg, rainMm: 1 }, now), []);
  const [next] = evaluateForecast(data, { ...cfg, rainMm: 1 }, now + minute);
  assert.match(next.body, /5 mm.*08:15.*08:30/);
});

test("Le seuil s’applique à chaque quart d’heure et la neige seule ne déclenche pas la pluie", () => {
  const cfg = { ...settings("rain", "snow"), lead: 60, rainMm: 1 };
  const data = {
    timezone,
    minutely_15: {
      time: times(15, 30, 45, 60),
      rain: [0.6, 0.7, null, null],
      precipitation: [0.6, 0.7, 4, 2],
      snowfall: [0, 0, 2.8, null],
    },
    hourly: { time: times(60), precipitation: [7.3] },
  };
  const notices = evaluateForecast(data, cfg, now);
  assert.deepEqual(
    notices.map((n) => n.kind),
    ["snow"],
  );
  assert.match(notices[0].body, /2,8 cm/);
  data.minutely_15.snowfall[3] = 0;
  assert.equal(evaluateForecast(data, cfg, now)[0].kind, "rain");
});

test("Une averse continue garde sa clé, une accalmie sépare deux épisodes", () => {
  const cfg = settings("rain");
  const data = {
    timezone,
    minutely_15: { time: times(0, 15, 30, 45, 60), rain: [0, 1, 0.6, 0, 3] },
  };
  const first = evaluateForecast(data, cfg, now)[0];
  assert.equal(evaluateForecast(data, cfg, now + 15 * minute)[0].key, first.key);
  assert.deepEqual(evaluateForecast(data, cfg, now + 30 * minute), []);
  assert.notEqual(evaluateForecast(data, cfg, now + 45 * minute)[0].key, first.key);
});

test("Les températures sont instantanées, le vent et les orages sont associés au pas précédent", () => {
  const cfg = settings("heat", "storm", "wind", "frost");
  const data = {
    timezone,
    minutely_15: {
      time: times(-15, 0, 15, 30),
      temperature_2m: [-2, 0, 32, 38],
      weather_code: [95, 96, 97, 3],
      wind_gusts_10m: [80, 110, 70, 50],
    },
  };
  const notices = evaluateForecast(data, cfg, now);
  assert.deepEqual(
    notices.map((n) => n.kind),
    cfg.enabled,
  );
  assert.match(notices[0].body, /32 °C à 08:15/);
  assert.match(notices[1].body, /08:00.*08:15/);
  assert.match(notices[2].body, /70 km\/h/);
  assert.match(notices[3].body, /0 °C à 08:00/);
  assert.deepEqual(evaluateForecast(data, settings("frost"), now + minute), []);
  data.minutely_15.weather_code[2] = 99;
  assert.match(evaluateForecast(data, settings("storm"), now)[0].title, /grêle/);
});

test("UV et données manquantes utilisent le pas horaire sans fabriquer un cumul de pluie", () => {
  const cfg = settings("uv", "wind", "rain", "frost");
  const data = {
    timezone,
    minutely_15: { time: times(15), wind_gusts_10m: [null], temperature_2m: [null] },
    hourly: {
      time: times(0, 60),
      uv_index: [11, 7],
      rain: [3, 5],
      wind_gusts_10m: [100, 75],
      temperature_2m: [-2, -3],
    },
  };
  const notices = evaluateForecast(data, cfg, now + 10 * minute);
  assert.deepEqual(
    notices.map((n) => n.kind),
    ["uv", "wind"],
  );
  assert.match(notices[0].body, /7.*08:00.*09:00/);
  assert.equal(notices[0].expires, now + 60 * minute);
  assert.equal(evaluateForecast(data, { ...cfg, lead: 60 }, now + 10 * minute).at(-1)?.kind, "frost");
});

test("Le bulletin suit le jour et l’heure de la ville, y compris au retour à l’heure d’hiver", () => {
  const first = Date.UTC(2026, 9, 25, 0, 20);
  const cfg = { ...settings("daily"), dailyHour: 2 };
  const data = {
    timezone,
    daily: {
      time: [Date.UTC(2026, 9, 23, 22) / 1000, Date.UTC(2026, 9, 24, 22) / 1000],
      temperature_2m_min: [2, 0],
      temperature_2m_max: [20, 12.5],
      precipitation_probability_max: [10, 85],
      wind_gusts_10m_max: [50, null],
      weather_code: [0, 63],
    },
  };
  const [a] = evaluateForecast(data, cfg, first);
  assert.match(a.body, /Pluie.*0 à 12,5 °C.*85 %/);
  assert.doesNotMatch(a.body, /Rafales|UV|null/);
  assert.equal(a.expires, first + 40 * minute);
  assert.equal(evaluateForecast(data, cfg, first + 60 * minute)[0].key, a.key);
  assert.deepEqual(evaluateForecast(data, cfg, first + 120 * minute), []);
});

test("Les lieux partagent une requête pendant quatre minutes, avec des règles propres à chaque appareil", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get("timeformat"), "unixtime");
    assert.equal(params.get("timezone"), "auto");
    assert.match(params.get("minutely_15")!, /showers/);
    assert.match(params.get("hourly")!, /uv_index/);
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({ timezone, minutely_15: { time: times(15), rain: [0.3] } });
  });
  assert.deepEqual(await forecast(settings("vigilance"), now), []);
  assert.equal(request.mock.callCount(), 0);
  const [low, high] = await Promise.all([
    forecast(settings("rain"), now),
    forecast({ ...settings("rain"), rainMm: 0.5 }, now),
  ]);
  assert.equal(low.length, 1);
  assert.equal(high.length, 0);
  await forecast(settings("rain"), now + 3 * minute);
  assert.equal(request.mock.callCount(), 1);
  await forecast(settings("rain"), now + 4 * minute);
  assert.equal(request.mock.callCount(), 2);
});

test("Une panne ou une réponse invalide ne reste pas en cache", async (t) => {
  const cfg = settings("storm");
  cfg.place.lat = 48;
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++attempt === 1) return new Response(null, { status: 503 });
    if (attempt === 2) return Response.json({ timezone });
    return Response.json({ timezone, minutely_15: { time: times(15), weather_code: [95] } });
  });
  await assert.rejects(forecast(cfg, now));
  await assert.rejects(forecast(cfg, now));
  assert.equal((await forecast(cfg, now))[0].kind, "storm");
});
