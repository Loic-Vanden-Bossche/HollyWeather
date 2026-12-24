import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLine } from "../station/serial.parser";
import { Store } from "../storage/readings.store";
import { keys, Values, Series } from "@hollyweather/shared";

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

test("Fenêtre temporelle, mesures simultanées et rétention", async () => {
  const store = new Store(":memory:");
  const now = Date.now();
  store.append({ at: now - 90000000, values: { light: 8 } });
  store.append({ at: now - 3000, values: { light: 9 } });
  store.append({ at: now, values: { light: 11, rms: -32 } });
  assert.deepEqual((await history(store, now - 1000, now)).light, [[now, 11]]);
  assert.deepEqual(store.latest.rms, [now, -32]);
  store.prune();
  assert.equal((await history(store, 0, now)).light?.length, 2);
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
