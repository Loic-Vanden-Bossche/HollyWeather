import { test } from "node:test";
import assert from "node:assert/strict";
import { cachedWeather, defaultPlace, fetchWeather, searchPlaces } from "../src/dashboard/weather/data.ts";
import { calendar, local, value, duration, heading } from "../src/dashboard/weather/format.ts";

const time = Date.UTC(2026, 11, 25, 21) / 1000;

test("Jours locaux de la ville à minuit et au changement d’heure", () => {
  const timezone = "Europe/Paris";
  const daily = Array.from({ length: 15 }, (_, i) => ({ time: Date.UTC(2026, 2, 27 + i, 23) }));
  assert.equal(calendar({ timezone, daily }, Date.UTC(2026, 2, 28, 23)).length, 14);
  assert.equal(calendar({ timezone, daily }, Date.UTC(2026, 2, 29, 21, 59))[0], daily[1]);
  assert.equal(calendar({ timezone, daily }, Date.UTC(2026, 2, 29, 22))[0], daily[2]);
  assert.equal(local(Date.UTC(2026, 2, 29, 1), timezone), "03:00");
  assert.equal(local(Date.UTC(2026, 2, 29, 1), "America/Montreal"), "21:00");
});

test("Unités météo, zéro et mesure absente restent distincts", () => {
  assert.equal(value(null, " mm"), "—");
  assert.equal(value(0, " mm"), "0 mm");
  assert.equal(value(-0.02, "°", 1), "0°");
  assert.equal(value(-0.05, "°", 1), "-0,1°");
  assert.equal(heading(360), "N");
  assert.equal(heading(null), "—");
  assert.equal(duration(7199), "2 h 00");
});
const forecast = {
  timezone: "Europe/Paris",
  elevation: 48,
  current: { time, temperature_2m: 0, snowfall: 1.4 },
  hourly: { time: [time, time + 3600], temperature_2m: [0, null], rain: [0] },
  daily: {
    time: [time - 22 * 3600],
    sunrise: [time - 48000],
    sunset: [time - 18000],
    daylight_duration: [30000],
  },
  minutely_15: { time: [time, time + 900], precipitation: [0, 0.3] },
};

function storage(t, initial) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let value = initial;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => value, setItem: (_, data) => (value = data) },
  });
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, "localStorage", saved);
    else delete globalThis.localStorage;
  });
}

test("Prévisions et air partagent un seul chargement par ville, sans altérer les unités", async (t) => {
  storage(t, "cache illisible");
  const requests = t.mock.method(globalThis, "fetch", async (url) => {
    const { hostname, searchParams } = new URL(url);
    assert.equal(searchParams.get("timeformat"), "unixtime");
    assert.equal(searchParams.get("timezone"), "auto");
    if (hostname === "air-quality-api.open-meteo.com") {
      return Response.json({ current: { time, european_aqi: 30, birch_pollen: null } });
    }
    assert.equal(hostname, "api.open-meteo.com");
    assert.equal(searchParams.get("wind_speed_unit"), "kmh");
    assert.equal(searchParams.get("forecast_days"), "14");
    return Response.json(forecast);
  });
  const first = fetchWeather(defaultPlace);
  const second = fetchWeather({ ...defaultPlace, name: "Autre libellé" });
  assert.equal(first, second);
  const weather = await first;
  assert.equal(requests.mock.callCount(), 2);
  assert.equal(weather.current.time, time * 1000);
  assert.equal(weather.current.snowfall, 1.4);
  assert.equal(weather.daily[0].sunrise, (time - 48000) * 1000);
  assert.equal(weather.daily[0].sunset, (time - 18000) * 1000);
  assert.equal(weather.daily[0].daylight_duration, 30000);
  assert.equal(weather.air.time, time * 1000);
  assert.equal(weather.air.european_aqi, 30);
  assert.equal(weather.air.birch_pollen, null);
  assert.equal(weather.hourly[0].temperature_2m, 0);
  assert.equal(weather.hourly[1].temperature_2m, null);
  assert.equal(weather.hourly[1].rain, null);
  assert.equal(weather.minutely_15[1].time, (time + 900) * 1000);
  assert.equal(weather.minutely_15[1].precipitation, 0.3);
  assert.deepEqual(cachedWeather(defaultPlace), weather);
});

test("Une panne de l’air laisse les prévisions accessibles et un échec réseau préserve le cache", async (t) => {
  storage(t);
  let unavailable = false;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (unavailable || url.includes("air-quality")) return new Response(null, { status: 503 });
    return Response.json(forecast);
  });
  const weather = await fetchWeather(defaultPlace);
  assert.equal(weather.air, undefined);
  assert.equal(weather.current.temperature_2m, 0);
  unavailable = true;
  await assert.rejects(fetchWeather(defaultPlace));
  assert.deepEqual(cachedWeather(defaultPlace), weather);
  unavailable = false;
  assert.ok(await fetchWeather(defaultPlace));
});

test("Le cache est limité à trois lieux distincts et à une journée", async (t) => {
  storage(t);
  let clock = time * 1000;
  t.mock.method(Date, "now", () => clock);
  t.mock.method(globalThis, "fetch", async () => Response.json(forecast));
  for (const lat of [1, 2, 3, 2, 4]) await fetchWeather({ lat, lon: 0 });
  assert.equal(cachedWeather({ lat: 1, lon: 0 }), undefined);
  for (const lat of [2, 3, 4]) assert.ok(cachedWeather({ lat, lon: 0 }));
  clock += 24 * 3600 * 1000;
  assert.equal(cachedWeather({ lat: 4, lon: 0 }), undefined);
});

test("Une réponse invalide ne remplace jamais les données d’une autre ville", async (t) => {
  storage(t);
  t.mock.method(globalThis, "fetch", async (url) => {
    const lat = new URL(url).searchParams.get("latitude");
    return Response.json(lat === "0" ? { ...forecast, timezone: "Inconnu" } : forecast);
  });
  const reference = await fetchWeather(defaultPlace);
  await assert.rejects(fetchWeather({ lat: 0, lon: 0 }));
  assert.equal(cachedWeather({ lat: 0, lon: 0 }), undefined);
  assert.deepEqual(cachedWeather(defaultPlace), reference);
});

test("Le géocodage est annulable, filtre les coordonnées invalides et affiche le département français", async (t) => {
  const controller = new AbortController();
  const requests = t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    signal.throwIfAborted();
    assert.equal(new URL(url).searchParams.get("name"), "Conflans");
    return Response.json({
      results: [
        {
          name: defaultPlace.name,
          country: "France",
          country_code: "FR",
          admin1: "Île-de-France",
          admin2: "Yvelines",
          latitude: 49.00158,
          longitude: 2.09694,
        },
        { name: "Invalide", latitude: 91, longitude: 0 },
      ],
    });
  });
  assert.deepEqual(await searchPlaces(" C ", controller.signal), []);
  assert.equal(requests.mock.callCount(), 0);
  assert.deepEqual(await searchPlaces("  Conflans  ", controller.signal), [defaultPlace]);
  controller.abort();
  await assert.rejects(searchPlaces("Conflans", controller.signal), { name: "AbortError" });
});
