import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fields, interpolate, windAt } from "../src/dashboard/weather/atlas/fields.ts";

// Node, contrairement au bundler, exige l'extension du module TypeScript.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const local = specifier === "./fields" && context.parentURL?.endsWith("/atlas/surface.ts");
    return next(local ? "./fields.ts" : specifier, context);
  },
});
const { domains, surface } = await import("../src/dashboard/weather/atlas/surface.ts");
hooks.deregister();

const field = (id) => fields.find((f) => f.id === id);
const load = (id, signal = new AbortController().signal) => surface(field(id), 49.00158, 2.09694, signal);
const time = Date.UTC(2026, 11, 25, 23);
const unavailable = () => new Response(null, { status: 503 });
const node = (grid, id, lon = 2.09694, lat = 49.00158) => interpolate(grid, field(id), lon, lat);

function native(value, local = false, overrides = {}) {
  const meta = {
    time,
    width: 4,
    height: 3,
    northFirst: local,
    ...(local
      ? { west: -24.95, east: 44.95, south: 30.05, north: 71.95 }
      : { west: -180, east: 90, south: -90, north: 90 }),
    ...overrides,
  };
  return new Response(new Float32Array(12).fill(value), {
    headers: { "X-Atlas-Grid": JSON.stringify(meta) },
  });
}

function regional(url, readings) {
  const params = new URL(url).searchParams;
  assert.equal(params.get("latitude").split(",").length, 25);
  const ids = params.get("current").split(",");
  const values = Object.fromEntries(ids.map((id) => [id, readings[id] ?? null]));
  return Response.json(
    Array.from({ length: 25 }, (_, location_id) => ({
      location_id,
      current: { time: time / 1000, ...values },
    })),
  );
}

test("Chaque variable CAMS demande uniquement les modèles qui la publient", () => {
  for (const f of fields) {
    if (f.group === "Pollens" || f.id === "ammonia") assert.deepEqual(domains(f), ["cams_europe"]);
    else if (["aerosol_optical_depth", "uv_index"].includes(f.id))
      assert.deepEqual(domains(f), ["cams_global"]);
    else if (f.id === "european_aqi") assert.deepEqual(domains(f), []);
    else if (f.group === "Air") assert.deepEqual(domains(f), ["cams_europe", "cams_global"]);
  }
});

test("CAMS Europe fonctionne seul, avec des trous transparents hors couverture", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("cams_europe") ? native(13, true) : unavailable(),
  );
  const grid = await load("pm10");
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual(
    grid.bands.map((b) => b.model),
    ["CAMS Europe"],
  );
  assert.equal(node(grid, "pm10"), 13);
  assert.equal(node(grid, "pm10", -74, 40), null);
});

test("CAMS Monde prend le relais quand le fichier européen est absent, vide ou invalide", async (t) => {
  let local = unavailable;
  const calls = t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("cams_global") ? native(8) : local(),
  );
  for (local of [
    unavailable,
    () => native(NaN, true),
    () => native(12, true, { width: 5 }),
    () => {
      throw new TypeError("fetch");
    },
  ]) {
    const grid = await load("ozone");
    assert.deepEqual(
      grid.bands.map((b) => b.model),
      ["CAMS Monde"],
    );
    assert.equal(node(grid, "ozone"), 8);
  }
  assert.equal(calls.mock.callCount(), 8);
});

test("La priorité régionale et la valeur zéro sont conservées si le domaine mondial arrive en premier", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("cams_global")) return native(5);
    await new Promise((resolve) => setImmediate(resolve));
    return native(0, true);
  });
  const grid = await load("dust");
  assert.equal(node(grid, "dust"), 0);
  assert.equal(node(grid, "dust", -74, 40), 5);
});

test("Le vent de secours associe deux composantes du même modèle et de la même échéance", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = url.includes("wind_u_component");
    if (url.includes("arome")) return native(12, true, { time: u ? time : time - 3600_000 });
    return native(u ? -3 : 4);
  });
  const grid = await load("wind_speed_10m");
  assert.deepEqual(
    grid.bands.map((b) => b.model),
    ["ARPÈGE"],
  );
  assert.deepEqual(windAt(grid, 2, 49), { u: -3, v: 4 });
  assert.equal(node(grid, "wind_speed_10m"), 18);
});

test("La panne native bascule sur les grilles fixes de la ville, sans extrapolation ni double conversion", async (t) => {
  t.mock.method(Date, "now", () => time);
  const values = {
    pm10: 12,
    ammonia: 4,
    aerosol_optical_depth: 0.125,
    alder_pollen: 0,
    grass_pollen: 3,
    uv_index: 0,
    visibility: 14500,
    wind_gusts_10m: 36,
    snow_depth: 0.12,
    snowfall: 1.4,
    rain: 0.4,
  };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.startsWith("/api/atlas/")) return unavailable();
    requests.push(new URL(url));
    return regional(url, values);
  });
  for (const [id, expected] of Object.entries({ ...values, visibility: 14.5, snow_depth: 12 })) {
    const grid = await load(id);
    assert.ok(grid.patches?.length, id);
    assert.equal(grid.time, time);
    const reading = node(grid, id);
    assert.ok(Number.isFinite(reading) && Math.abs(reading - expected) < 1e-6, id);
    assert.equal(node(grid, id, -74, 40), null);
  }
  const air = requests.filter((u) => u.hostname === "air-quality-api.open-meteo.com");
  assert.equal(air.length, 8); // Quatre niveaux fixes par famille, air et pollens.
  assert.equal(requests.filter((u) => u.hostname === "api.open-meteo.com").length, 15);
});

test("Une couche sans aucune mesure ne devient pas un champ de zéros", async (t) => {
  t.mock.method(Date, "now", () => time + 3600_000);
  t.mock.method(globalThis, "fetch", async (url) =>
    url.startsWith("/api/atlas/") ? native(NaN) : regional(url, {}),
  );
  await assert.rejects(load("ragweed_pollen"), /Pas de données/);
});

test("Le repli garde uniquement les emprises disponibles au même instant", async (t) => {
  t.mock.method(Date, "now", () => time + 7200_000);
  let index = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.startsWith("/api/atlas/") || index++ === 0) return unavailable();
    const previousHour = index === 3;
    const data = await regional(url, { pm2_5: 8 }).json();
    if (previousHour) for (const p of data) p.current.time -= 3600;
    return Response.json(data);
  });
  const grid = await load("pm2_5");
  assert.deepEqual(
    grid.patches.map((p) => p.time),
    [time, time],
  );
  assert.equal(node(grid, "pm2_5"), 8);
});

test("Une annulation de la carte ne déclenche aucun secours régional", async (t) => {
  const controller = new AbortController();
  const calls = t.mock.method(globalThis, "fetch", async () => {
    controller.abort();
    return unavailable();
  });
  await assert.rejects(load("uv_index", controller.signal), { name: "AbortError" });
  assert.equal(calls.mock.callCount(), 1);
});
