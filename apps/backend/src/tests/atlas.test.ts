import { BadGatewayException, BadRequestException, NotFoundException } from "@nestjs/common";
import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { buffer } from "node:stream/consumers";
import { test, type TestContext } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { AtlasController } from "../api/atlas.controller";
import { AtlasService, encode } from "../api/atlas.service";

const arome = "meteofrance_arome_france0025";
const hd = "meteofrance_arome_france_hd_15min";
const start = Date.parse("2026-12-25T23:00:00Z");
const minute = 60_000;

function run(box = "37.5,-12,55.4,16") {
  return {
    completed: true,
    reference_time: "2026-12-25T18:00:00Z",
    valid_times: ["2026-12-25T23:00Z", "2026-12-26T00:00Z"],
    variables: [
      "temperature_2m",
      "precipitation",
      "snowfall_water_equivalent",
      "pm2_5",
      "wind_u_component_10m",
      "wind_v_component_10m",
    ],
    crs_wkt: 'GEOGCRS["WGS 84", AXIS["latitude",north], AXIS["longitude",east], USAGE[BBOX[' + box + "]]]",
  };
}
class FakeAtlas extends AtlasService {
  calls: string[] = [];
  active = 0;
  peak = 0;
  overlapHD = false;
  fail = false;
  missing = new Set<string>();
  protected async decode(url: string, name: string) {
    this.calls.push(url + "#" + name);
    this.active++;
    this.peak = Math.max(this.peak, this.active);
    if (url.includes(hd) && this.active > 1) this.overlapHD = true;
    await new Promise((resolve) => setImmediate(resolve));
    if (url.includes(hd) && this.active > 1) this.overlapHD = true;
    this.active--;
    if (this.fail) throw Error("Erreur interne du décodeur");
    if (this.missing.has(url.slice(-7) + "#" + name)) throw new NotFoundException();
    return gzipSync(name);
  }
}
function fixture(t: TestContext, manifest = run()) {
  let now = start + 24 * minute;
  t.mock.method(Date, "now", () => now);
  const get = t.mock.method(globalThis, "fetch", async () => Response.json(manifest));
  return { atlas: new FakeAtlas(), get, advance: (ms: number) => (now += ms) };
}

test("L'atlas valide les domaines et les variables avant tout appel distant", async (t) => {
  const { atlas, get } = fixture(t);
  for (const [model, field] of [
    ["dwd_icon", "temperature_2m"],
    ["../", "pm2_5"],
    [arome, "temperature_2m,precipitation"],
    [hd, "wind_u_component_10m"],
  ])
    await assert.rejects(atlas.grid(model, field), BadRequestException);
  assert.equal(get.mock.callCount(), 0);
  await assert.rejects(atlas.grid(arome, "ozone"), NotFoundException);
  assert.equal(atlas.calls.length, 0);
});

test("L'atlas mutualise les promesses, choisit l'échéance la plus proche et borne le cache HTTP", async (t) => {
  const { atlas, get, advance } = fixture(t);
  const reads = await Promise.all(Array.from({ length: 6 }, () => atlas.grid(arome, "temperature_2m")));
  assert.equal(get.mock.callCount(), 1);
  assert.equal(atlas.calls.length, 1);
  assert.equal(
    atlas.calls[0],
    "https://openmeteo.s3.amazonaws.com/data_spatial/meteofrance_arome_france0025/2026/12/25/1800Z/2026-12-25T2300.om#temperature_2m",
  );
  assert.ok(reads.every((r) => r.bytes === reads[0].bytes));
  assert.equal(reads[0].expires, start + 30 * minute);
  const response = new ServerResponse(new IncomingMessage(new Socket()));
  const file = await new AtlasController(atlas).grid(arome, "temperature_2m", response);
  assert.equal(response.getHeader("Content-Encoding"), "gzip");
  assert.equal(response.getHeader("Cache-Control"), "private, max-age=360, no-transform");
  assert.deepEqual(JSON.parse(String(response.getHeader("X-Atlas-Grid"))), {
    width: 1121,
    height: 717,
    south: 37.5,
    west: -12,
    north: 55.4,
    east: 16,
    northFirst: false,
    time: start,
  });
  assert.equal(gunzipSync(await buffer(file.getStream())).toString(), "temperature_2m");
  advance(7 * minute);
  const later = await atlas.grid(arome, "temperature_2m");
  assert.equal(later.meta.time, start + 60 * minute);
  assert.match(atlas.calls[1], /2026-12-26T0000\.om/);
  assert.equal(get.mock.callCount(), 1);
  advance(10 * minute);
  await atlas.grid(arome, "temperature_2m");
  assert.equal(get.mock.callCount(), 2);
});

test("Le premier rang de CAMS Europe est au nord", async (t) => {
  const { atlas } = fixture(t, run("71.95,-24.95,30.049995,44.95"));
  const { meta } = await atlas.grid("cams_europe", "pm2_5");
  assert.deepEqual(meta, {
    width: 700,
    height: 420,
    south: 30.049995,
    west: -24.95,
    north: 71.95,
    east: 44.95,
    northFirst: true,
    time: start,
  });
});

// Structure observée dans les fichiers publics CAMS Monde du 25 décembre
// 2026 à 21 h, 22 h et 23 h UTC et du 26 à 00 h, 01 h et 02 h UTC.
function cams(t: TestContext) {
  const manifest = run("-90,-180,90,179.6");
  const hourly = ["pm10", "pm2_5", "uv_index", "aerosol_optical_depth"];
  const sparse = ["dust", "carbon_monoxide", "sulphur_dioxide", "nitrogen_dioxide", "ozone"];
  manifest.valid_times = [-2, -1, 0, 1, 2, 3].map(
    (h) => new Date(start + h * 60 * minute).toISOString().slice(0, 16) + "Z",
  );
  manifest.variables = [...hourly, ...sparse];
  const fixture0 = fixture(t, manifest);
  for (const name of sparse) {
    for (const hh of ["22", "23", "01", "02"]) fixture0.atlas.missing.add(hh + "00.om#" + name);
  }
  return { ...fixture0, hourly, sparse };
}

test("CAMS Monde sélectionne chaque échéance native sans décaler les PM, UV ou aérosols", async (t) => {
  const { atlas, hourly, sparse } = cams(t);
  for (const name of sparse) {
    const [a, b] = await Promise.all([atlas.grid("cams_global", name), atlas.grid("cams_global", name)]);
    assert.equal(a.meta.time, start + 60 * minute);
    assert.equal(a.bytes, b.bytes);
    assert.equal((await atlas.grid("cams_global", name)).meta.time, a.meta.time);
    assert.equal(atlas.calls.filter((url) => url.endsWith("#" + name)).length, 2);
  }
  for (const name of hourly) {
    const data = await atlas.grid("cams_global", name);
    assert.equal(data.meta.time, start);
    assert.equal(data.meta.width, 900);
    assert.equal(data.meta.height, 451);
    assert.equal(data.meta.northFirst, false);
  }
});

test("Le repli vers une échéance passée expire au point médian entre deux échéances disponibles", async (t) => {
  const { atlas, advance } = cams(t);
  advance(-60 * minute); // 22 h 24
  const prior = await atlas.grid("cams_global", "ozone");
  assert.equal(prior.meta.time, start - 120 * minute);
  assert.equal(prior.expires, start - 30 * minute);
  advance(6 * minute); // À 22 h 30, préférer 21 h plutôt que 00 h à égalité.
  assert.equal((await atlas.grid("cams_global", "ozone")).meta.time, prior.meta.time);
  advance(minute);
  assert.equal((await atlas.grid("cams_global", "ozone")).meta.time, start + 60 * minute);
});

test("Aucune échéance proche ne vaut zéro et une erreur réseau ne déclenche pas de repli", async (t) => {
  const { atlas } = cams(t);
  atlas.fail = true;
  await assert.rejects(atlas.grid("cams_global", "ozone"), BadGatewayException);
  assert.equal(atlas.calls.length, 1);
  atlas.fail = false;
  atlas.missing.add("0000.om#ozone");
  atlas.missing.add("2100.om#ozone");
  await assert.rejects(atlas.grid("cams_global", "ozone"), NotFoundException);
  const attempts = atlas.calls.length;
  await assert.rejects(atlas.grid("cams_global", "ozone"), NotFoundException);
  assert.equal(atlas.calls.length, attempts);
});

test("Une grille entièrement manquante est signalée, une grille de zéros reste valide", async () => {
  const source = (value: number): Parameters<typeof encode>[0] => ({
    getDimensions: () => [2, 2],
    async readInto({ output }) {
      (output as Float32Array).fill(value);
    },
  });
  const shape = { width: 2, height: 2 };
  await assert.rejects(encode(source(NaN), shape), NotFoundException);
  assert.deepEqual(gunzipSync(await encode(source(0), shape)), Buffer.alloc(16));
});

test("Une emprise incohérente est rejetée avant lecture puis rechargée", async (t) => {
  const manifest = run("37.5,-12,56,16");
  const { atlas, get } = fixture(t, manifest);
  await assert.rejects(atlas.grid(arome, "temperature_2m"), BadGatewayException);
  assert.equal(atlas.calls.length, 0);
  manifest.crs_wkt = run().crs_wkt;
  const grid = await atlas.grid(arome, "temperature_2m");
  assert.equal(grid.meta.north, 55.4);
  assert.equal(get.mock.callCount(), 2);
});

test("La compression par bandes respecte le float32 little-endian, les NaN et la dernière ligne", async () => {
  const shape = { width: 3, height: 257 };
  const offsets: number[] = [];
  const layer: Parameters<typeof encode>[0] = {
    getDimensions: () => [257, 3],
    async readInto({ output, ranges }) {
      const start = Number(ranges[0].start);
      offsets.push(start);
      const floats = output as Float32Array;
      for (let i = 0; i < floats.length; i++) floats[i] = start * 3 + i + 0.125;
      if (start === 128) floats[1] = NaN;
    },
  };
  const bytes = gunzipSync(await encode(layer, shape));
  assert.equal(bytes.length, 3 * 257 * 4);
  assert.deepEqual(offsets, [0, 128, 256]);
  for (let i = 0; i < 257 * 3; i++) assert.equal(bytes.readFloatLE(i * 4), i === 385 ? NaN : i + 0.125);
  await assert.rejects(encode({ ...layer, getDimensions: () => [257, 3, 2] }, shape));
  await assert.rejects(
    encode(
      {
        ...layer,
        async readInto() {
          throw Error("Interruption");
        },
      },
      shape,
    ),
    /Interruption/,
  );
});

test("Deux lectures standard ou une seule grille haute résolution peuvent coexister", async (t) => {
  const { atlas } = fixture(t);
  await Promise.all([
    atlas.grid(arome, "temperature_2m"),
    atlas.grid(arome, "wind_u_component_10m"),
    atlas.grid(hd, "precipitation"),
    atlas.grid(hd, "snowfall_water_equivalent"),
    atlas.grid(arome, "wind_v_component_10m"),
  ]);
  assert.equal(atlas.peak, 2);
  assert.equal(atlas.overlapHD, false);
  assert.equal(atlas.active, 0);
});

test("Une erreur de lecture est masquée et n'empoisonne pas le cache", async (t) => {
  const { atlas, advance } = fixture(t);
  atlas.fail = true;
  await assert.rejects(
    atlas.grid(arome, "temperature_2m"),
    (e: unknown) => e instanceof BadGatewayException && !e.message.includes("interne"),
  );
  atlas.fail = false;
  await atlas.grid(arome, "temperature_2m");
  assert.equal(atlas.calls.length, 2);
  advance(24 * 60 * minute);
  await assert.rejects(atlas.grid(arome, "temperature_2m"), BadGatewayException);
  assert.equal(atlas.calls.length, 2);
});
