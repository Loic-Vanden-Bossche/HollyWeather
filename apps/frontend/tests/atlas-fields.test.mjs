import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fields,
  getGrid,
  getSpot,
  interpolate,
  pixels,
  sourceAt,
  windAt,
} from "../src/dashboard/weather/atlas/fields.ts";

const field = (id) => fields.find((f) => f.id === id);
const temperature = field("temperature_2m");
const time = Date.UTC(2026, 11, 25, 20);
test("La sonde conserve le point choisi indépendamment du zoom et partage la requête entre variables", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    const p = new URL(url).searchParams;
    assert.equal(p.get("latitude"), "49.0016");
    assert.equal(p.get("longitude"), "2.0969");
    return Response.json({
      current: { time: time / 1000, wind_speed_10m: 6.1, temperature_2m: 10.5, relative_humidity_2m: 0 },
    });
  });
  const [a, b] = await Promise.all(
    [temperature, field("wind_speed_10m")].map((f) => getSpot(f, 49.00158, 2.09694)),
  );
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(a, b);
  assert.equal(a.reading.temperature_2m, 10.5);
  assert.equal(a.reading.relative_humidity_2m, 0);
  assert.equal(a.time, time);
});
const near = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const latitude = ({ top, step }, row) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * (top + row * step)))) * 180) / Math.PI;

function install(t, name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete globalThis[name];
  });
}

function observations(patch = () => ({})) {
  return Response.json(
    Array.from({ length: 25 }, (_, i) => ({
      location_id: i || undefined,
      current: {
        time: time / 1000,
        wind_speed_10m: 36,
        wind_direction_10m: 270,
        temperature_2m: i,
        ...patch(i),
      },
    })),
  );
}

test("Une requête par famille et par zone, pour 25 coordonnées et 10 variables au plus", async (t) => {
  assert.equal(new Set(fields.map((f) => f.id)).size, fields.length);
  for (const { colors, stops } of fields) {
    assert.equal(colors.length, stops.length);
    assert.ok(stops.every((stop, i) => !i || stop > stops[i - 1]));
    assert.ok(colors.every((hex) => /^#[0-9a-f]{6}$/.test(hex)));
  }
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    const { searchParams } = new URL(url);
    const names = searchParams.get("current").split(",");
    assert.ok(names.length <= 10);
    assert.equal(searchParams.get("timeformat"), "unixtime");
    const lat = searchParams.get("latitude").split(",").map(Number);
    const lon = searchParams.get("longitude").split(",").map(Number);
    assert.equal(lat.length, 25);
    assert.equal(lon.length, 25);
    assert.ok(lat[0] > lat[24] && lon[0] < lon[24]);
    return observations(() => Object.fromEntries(names.map((name) => [name, 0])));
  });
  const grids = await Promise.all(fields.map((f) => getGrid(f, 49.00158, 2.09694, 8.6)));
  assert.equal(fetch.mock.callCount(), 6);
  assert.equal(grids[0].time, time);
  assert.deepEqual(windAt(grids[0], 2, 49), { u: 0, v: 0 });
  assert.equal(await getGrid(temperature, 49.001581, 2.096941, 8.64), grids[0]);
  assert.equal(fetch.mock.callCount(), 6);
});

test("Interpolation géographique Mercator et vecteurs de vent passant au nord", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    observations((i) => ({ wind_direction_10m: i === 0 ? 359 : i === 1 ? 1 : 270 })),
  );
  const grid = await getGrid(temperature, 60, 10, 4);
  near(interpolate(grid, temperature, grid.west, grid.north), 0);
  near(interpolate(grid, temperature, grid.east, grid.south), 24);
  const x = grid.west + (grid.east - grid.west) / 8;
  near(interpolate(grid, temperature, x, latitude(grid, 0.5)), 3);
  assert.equal(interpolate(grid, temperature, grid.west - 1, grid.north), null);
  const north = windAt(grid, x, grid.north);
  near(north.u, 0);
  near(north.v, -10 * Math.cos(Math.PI / 180));
  const west = windAt(grid, grid.east, grid.south);
  near(west.u, 10);
  near(west.v, 0);
});

test("Le repli régional conserve les composantes du vent, y compris au raccord des grilles", async (t) => {
  t.mock.method(globalThis, "fetch", async () => observations());
  const speed = field("wind_speed_10m");
  const outer = await getGrid(speed, 48, 1, 5);
  const inner = await getGrid(speed, 48, 1, 7);
  const grid = { time, patches: [inner, outer] };
  const lat = latitude(inner, 0.5);
  const vector = windAt(grid, 1, lat);
  near(vector.u, 10);
  near(vector.v, 0);
  near(interpolate(grid, speed, 1, lat), 36);
  assert.equal(windAt(grid, outer.east + 1, lat), null);
});

test("Les coordonnées de l’antiméridien et des pôles restent dans le domaine de l’API", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const { searchParams } = new URL(url);
    assert.ok(
      searchParams
        .get("longitude")
        .split(",")
        .every((lon) => Math.abs(lon) <= 180),
    );
    assert.ok(
      searchParams
        .get("latitude")
        .split(",")
        .every((lat) => Math.abs(lat) < 85.052),
    );
    return observations();
  });
  const grid = await getGrid(temperature, 89, 179.99, 5);
  assert.ok(grid.east > 180);
  near(interpolate(grid, temperature, grid.east - 360, grid.south), 24);
});

test("Les unités affichées sont converties et les données absentes ne deviennent pas des zéros", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    observations((i) => ({
      visibility: i === 0 ? null : 14400,
      snow_depth: 0.12,
      soil_moisture_0_to_1cm: 0.32,
      pm10: 0,
    })),
  );
  const read = (id) => getGrid(field(id), 47, -3, 7);
  const grid = await read("visibility");
  assert.equal(interpolate(grid, field("visibility"), grid.west, grid.north), null);
  assert.equal(grid.values.visibility[1], 14.4);
  assert.equal((await read("snow_depth")).values.snow_depth[0], 12);
  assert.equal((await read("soil_moisture_0_to_1cm")).values.soil_moisture_0_to_1cm[0], 32);
  assert.equal(windAt(await read("pm10"), -3, 47), null);
  await assert.rejects(read("ammonia"), /Pas de données/);
});

// Monde réduit à 4 méridiens et 3 parallèles, première ligne au sud.
function band(data, options = {}) {
  return {
    model: "test",
    time,
    width: 4,
    height: 3,
    west: -180,
    east: 90,
    north: 90,
    south: -90,
    northFirst: false,
    data: Float32Array.from(data),
    ...options,
  };
}

test("Le dégradé suit les seuils de la légende et laisse les zones manquantes transparentes", () => {
  const b = band(Array(12).fill(10));
  b.data[8] = NaN;
  const rgba = pixels({ time, bands: [b] }, temperature, 0, 0, 0, 12);
  assert.equal(rgba.length, 12 * 12 * 4);
  assert.deepEqual([...rgba.slice(0, 4)], [0, 0, 0, 0]);
  const hex = temperature.colors[temperature.stops.indexOf(10)];
  assert.deepEqual([...rgba.slice(-4)], [...Buffer.from(hex.slice(1), "hex"), 255]);
});

test("CAMS Europe va du nord au sud et ses bornes désignent les centres des cellules", () => {
  const cams = band([], {
    model: "cams_europe",
    width: 700,
    height: 420,
    west: -24.95,
    east: 44.95,
    north: 71.95,
    south: 30.05,
    northFirst: true,
    data: new Float32Array(700 * 420).fill(NaN),
  });
  cams.data[0] = 15;
  cams.data[229 * 700 + 270] = 12.8;
  cams.data[230 * 700 + 270] = 16;
  cams.data[cams.data.length - 1] = 17;
  const grid = { time, bands: [cams] };
  const pm10 = field("pm10");
  near(interpolate(grid, pm10, -24.95, 71.95), 15);
  near(interpolate(grid, pm10, 2.05, 49.05), 12.8);
  near(interpolate(grid, pm10, 2.05, 49), 14.4);
  near(interpolate(grid, pm10, 44.95, 30.05), 17);
  assert.equal(interpolate(grid, pm10, 45, 30.05), null);
});

test("Une bande mondiale interpole la dernière colonne avec la première, dans chaque copie du monde", () => {
  const b = band([0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23]);
  const grid = { time, bands: [b] };
  for (const lon of [-540, -180, 180, 540]) near(interpolate(grid, temperature, lon, 0), 10);
  near(interpolate(grid, temperature, 135, 0), 11.5);
  near(interpolate(grid, temperature, -225, 45), 16.5);
  near(interpolate(grid, temperature, 0, 90), 22);
  near(interpolate(grid, temperature, 0, -90), 2);
  assert.equal(interpolate(grid, temperature, 0, 91), null);
});

test("Les vents natifs sont interpolés en m/s avant le calcul de la vitesse affichée en km/h", () => {
  const b = band(Array(12).fill(3), { v: new Float32Array(12).fill(4) });
  const grid = { time, bands: [b] };
  const speed = field("wind_speed_10m");
  b.data[7] = -3;
  assert.deepEqual(windAt(grid, 90, 0), { u: -3, v: 4 });
  near(interpolate(grid, speed, 90, 0), 18);
  assert.deepEqual(windAt(grid, 135, 0), { u: 0, v: 4 });
  near(interpolate(grid, speed, -225, 0), 14.4);
  b.v[7] = NaN;
  assert.equal(windAt(grid, 90, 0), null);
  assert.equal(interpolate(grid, speed, 90, 0), null);
});

test("Une maille incomplète garde les vrais zéros ou passe au modèle de secours", () => {
  const local = band([NaN, 0, 20, 40], { width: 2, height: 2, west: 0, east: 1, south: 0, north: 1 });
  const global = band(Array(12).fill(8));
  const grid = { time, bands: [local] };
  for (const missing of [NaN, Infinity, -Infinity]) {
    local.data[0] = missing;
    near(interpolate(grid, temperature, 1, 0), 0);
    near(interpolate(grid, temperature, 0.5, 0), 0);
    near(interpolate(grid, temperature, 0.5, 0.5), 20);
    assert.equal(interpolate(grid, temperature, 0.49, 0), null);
  }
  assert.equal(sourceAt(grid, 0, 0), undefined);
  grid.bands.push(global);
  assert.equal(sourceAt(grid, 0, 0), global);
  assert.equal(sourceAt(grid, 1, 0), local);
  near(interpolate(grid, temperature, 0, 0), 8);
  near(interpolate(grid, temperature, -1, 0), 8);
  assert.equal(windAt(grid, 0, 0), null);
});

test("Les texels XYZ gardent leurs coordonnées entre panoramiques et changements de zoom", () => {
  // Champ linéaire en degrés. Le niveau de gris donne directement la valeur échantillonnée.
  const sample = (lon, lat) => 110 + lat + lon / 4;
  const data = [-90, 0, 90].flatMap((lat) => [-180, -90, 0, 90].map((lon) => sample(lon, lat)));
  const grid = { time, bands: [band(data)] };
  const layer = { ...temperature, colors: ["#000000", "#ffffff"], stops: [0, 255] };
  const first = pixels(grid, layer, 3, 4, 2, 16);
  const adjacent = pixels(grid, layer, 3, 5, 2, 16);
  assert.notDeepEqual(first, adjacent);
  assert.deepEqual(first, pixels(grid, layer, 3, 4, 2, 16));
  // Même emprise et même résolution physique, mais découpées en quatre sous-tuiles.
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const child = pixels(grid, layer, 4, 8 + dx, 4 + dy, 8);
      for (let j = 0; j < 8; j++) {
        for (let i = 0; i < 8; i++) {
          const x = 8 * dx + i,
            y = 8 * dy + j;
          const lon = ((4 + (x + 0.5) / 16) / 8) * 360 - 180;
          const lat = latitude({ top: 2 / 8, step: 1 / 128 }, y + 0.5);
          const value = Math.round(sample(lon, lat));
          assert.equal(first[4 * (y * 16 + x)], value);
          assert.equal(child[4 * (j * 8 + i)], value);
        }
      }
    }
  }
});

test("Le cache persiste au rechargement et expire au quart d’heure ou à l’heure pour l’air", async (t) => {
  let now = time;
  let stored = "illisible";
  install(t, "localStorage", { getItem: () => stored, setItem: (_, value) => (stored = value) });
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () => observations(() => ({ pm10: 8 })));
  const reload = async (version) => {
    const mod = await import("../src/dashboard/weather/atlas/fields.ts?test=" + version);
    await mod.getGrid(temperature, 49, 2, 6);
    await mod.getGrid(field("pm10"), 49, 2, 6);
  };
  await reload(1);
  assert.equal(fetch.mock.callCount(), 2);
  await reload(2);
  assert.equal(fetch.mock.callCount(), 2);
  now += 15 * 60_000;
  await reload(3);
  assert.equal(fetch.mock.callCount(), 3);
  now += 45 * 60_000;
  await reload(4);
  assert.equal(fetch.mock.callCount(), 5);
});

test("Un refus de quota bloque les nouvelles requêtes jusqu’au délai annoncé", async (t) => {
  const { getGrid } = await import("../src/dashboard/weather/atlas/fields.ts?quota");
  let now = time;
  t.mock.method(Date, "now", () => now);
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    now === time ? new Response(null, { status: 429, headers: { "Retry-After": "30" } }) : observations(),
  );
  await assert.rejects(getGrid(temperature, 49, 2, 6), /Limite/);
  now += 20_000;
  await assert.rejects(getGrid(temperature, 48, 3, 7), /Limite/);
  assert.equal(fetch.mock.callCount(), 1);
  now += 11_000;
  await getGrid(temperature, 49, 2, 6);
  assert.equal(fetch.mock.callCount(), 2);
});
