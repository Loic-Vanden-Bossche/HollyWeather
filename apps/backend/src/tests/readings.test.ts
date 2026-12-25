import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { buffer } from "node:stream/consumers";
import { ReadingsController } from "../api/readings.controller";
import { StationService } from "../station/station.service";
import { parseLine } from "../station/serial.parser";
import { Store } from "../storage/readings.store";
import { currentDistance, keys, Values, Series } from "@hollyweather/shared";

async function history(store: Store, from: number, until: number): Promise<Series> {
  let text = "";
  for await (const chunk of store.history(from, until)) text += chunk;
  return JSON.parse(text);
}

test("Le décodeur reconnaît les 19 canaux et ignore les logs de diagnostic", () => {
  const sources = {
    radar: ["Presence = oui", "Mouvement = non", "Statique = oui", "Distance = 203 cm"],
    ambiance: ["Temperature = 21.20 C", "Humidite = 48.5 %", "Pression = 1021.14 hPa"],
    niveau_sonore: ["Crete = -20.1 dBFS", "RMS = -40.0 dBFS"],
    lumiere: ["Luminosite = 15.8 lx"],
    qualite_air: ["Indice COV = 91", "Indice NOx = 1"],
    star_injector: [
      "ALPSTUGA CO2=420 ppm PM1=1.2 PM2.5=2.3 PM4=3.0 PM10=3.2 ug/m3 T=21.11 C RH=47.54 % errors=0",
    ],
  };
  const values: Values = {};
  for (const [tag, messages] of Object.entries(sources)) {
    for (const message of messages)
      Object.assign(values, parseLine("\x1b[0;36m[D][" + tag + ":123]: " + message + "\x1b[0m\r"));
  }
  assert.deepEqual(Object.keys(values).sort(), [...keys].sort());
  assert.equal(values.moving, 0);
  assert.equal(values.co2, 420);
  assert.equal(values.pm25, 2.3);
  assert.equal(values.ikeaTemp, 21.11);
  assert.equal(values.rms, -40);
  assert.equal(parseLine("[D][radar:10]: Distance = nan cm"), null);
  assert.equal(parseLine("[D][wifi:10]: Temperature = 99 C"), null);
  assert.equal(parseLine("[I][star_injector:10]: ALPSTUGA CO2=420 ppm"), null);
  const warming = parseLine("[I][star_injector:10]: " + sources.star_injector[0].replace("420", "nan"));
  assert.equal(warming?.pm25, 2.3);
  assert.equal(warming?.co2, undefined);
  assert.equal(parseLine("[D][radar:10]: Distance = oui"), null);
});

test("Radar : seule une distance positive de la présence en cours est reçue et diffusée", async () => {
  const store = new Store(":memory:");
  const since = Date.now() - 200;
  const sent: Values[] = [];
  const station = Object.assign(Object.create(StationService.prototype), {
    store,
    status: { open: true, since, last: null },
    events: { next: ({ frame }: { frame: { values: Values } }) => sent.push(frame.values) },
  });
  store.append({ at: since - 1, values: { presence: 1, distance: 444 } });
  station.ingest({ distance: 110 });
  assert.equal(station.latest.distance, undefined);
  station.ingest({ presence: 0 });
  station.ingest({ distance: 120, light: 4 });
  station.ingest({ presence: 1 });
  station.ingest({ distance: 0 });
  station.ingest({ distance: -1 });
  station.ingest({ distance: NaN });
  assert.equal(station.latest.distance, undefined);
  station.ingest({ distance: 150 });
  assert.equal(station.latest.distance[1], 150);
  assert.equal(currentDistance(store.latest, since, store.latest.distance![0] + 10000), undefined);
  station.ingest({ presence: 0 });
  assert.equal(station.latest.distance, undefined);
  station.ingest({ presence: 1 });
  assert.equal(station.latest.distance, undefined);
  assert.deepEqual(
    sent.filter((v) => v.distance !== undefined),
    [{ distance: 150 }],
  );
  assert.deepEqual(store.latest.light?.[1], 4);
  assert.deepEqual(
    (await history(store, 0, Date.now() + 1000)).distance?.map((p) => p[1]),
    [444, 150],
  );
  await store.close();
});

test("Fenêtre temporelle, mesures simultanées et rétention", async () => {
  const store = new Store(":memory:");
  const now = Date.now();
  store.append({ at: now - 90000000, values: { light: 8 } });
  store.append({ at: now - 3000, values: { light: 9 } });
  store.append({ at: now, values: { light: 11, rms: -32 } });
  assert.deepEqual((await history(store, now - 1000, now)).light, [[now, 11]]);
  assert.deepEqual(store.latest.rms, [now, -32]);
  await store.flush();
  assert.equal((await history(store, 0, now)).light?.length, 3);
  store.close();
});

test("Historique paginé sans doublon avec une borne supérieure fixe", async () => {
  const store = new Store(":memory:");
  for (let at = 0; at < 5000; at++) store.append({ at, values: { rms: -at } });
  const points = (await history(store, 100, 4400)).rms!;
  assert.equal(points.length, 4301);
  assert.ok(points.every(([t, v], i) => t === i + 100 && t === -v));
  store.close();
});

test("Une plage multi-jours conserve les statistiques brutes et les bornes inclusives", async () => {
  const store = new Store(":memory:");
  for (const [at, value] of [
    [1, 99],
    [2, 1],
    [3, 4],
    [4, 2],
    [172800000, 0],
    [172800001, 99],
  ])
    store.append({ at, values: { light: value } });
  const chart = await store.chart(2, 172800000);
  assert.deepEqual(chart.series.light, [
    [4, 2, 1, 4, 7, 3],
    [172800000, 0, 0, 0, 0, 1],
  ]);
  assert.equal(chart.recent.light?.length, 4);
  let csv = "";
  for await (const page of store.csv(2, 172800000, "light")) csv += page;
  assert.equal(csv.trim().split("\n").length, 5);
  await store.close();
});

test("Export pandas compressé, bornes inclusives, identifiants stables et pagination", async () => {
  const station = Object.create(StationService.prototype) as StationService;
  const store = new Store(":memory:");
  Object.assign(station, { store });
  const api = new ReadingsController(station);
  const query = { from: "100", until: "2200", format: "pandas" };
  for (let at = 0; at < 2300; at++) store.append({ at, values: { pm25: at / 10 } });
  store.append({ at: 100, values: { moving: 0, ikeaTemp: 21.03, temperature: 21.3 } });
  const file = api.export(query);
  assert.equal(file.getHeaders().type, "application/gzip");
  const lines = gunzipSync(await buffer(file.getStream()))
    .toString()
    .trim()
    .split("\n");
  assert.equal(lines.length, 2105);
  assert.equal(lines[0], "received_at,device,metric,value,unit");
  assert.ok(lines.includes("1970-01-01T00:00:00.100Z,LD2410C,moving,0,binary"));
  assert.ok(lines.includes("1970-01-01T00:00:00.100Z,SEN63C,ikeaTemp,21.03,°C"));
  assert.ok(lines.includes("1970-01-01T00:00:02.200Z,SEN63C,pm25,220,µg/m³"));
  const one = api.export({ ...query, metric: "temperature" });
  const data = gunzipSync(await buffer(one.getStream()))
    .toString()
    .trim()
    .split("\n");
  assert.deepEqual(data, [lines[0], "1970-01-01T00:00:00.100Z,AHT20,temperature,21.3,°C"]);
  assert.throws(() => api.export({ ...query, format: "invalid" }));
  assert.throws(() => api.export({ ...query, all: "true" }));
  assert.throws(() => api.export({ ...query, metric: "inconnu" }));
  await store.close();
});

test("Annuler un export compressé interrompt la lecture des relevés", async () => {
  const store = new Store(":memory:");
  const station = Object.assign(Object.create(StationService.prototype), { store });
  const file = new ReadingsController(station).export({ format: "pandas", all: "true" });
  const stream = file.getStream();
  await new Promise<void>((resolve) => {
    stream.once("close", resolve);
    stream.destroy();
  });
  await store.close();
});
