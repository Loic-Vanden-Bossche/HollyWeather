import { test } from "node:test";
import assert from "node:assert/strict";
import { metrics } from "@hollyweather/shared";
import {
  thresholdKeys,
  defaultThresholds,
  thresholdRules,
  validThreshold,
  restoreThresholds,
  chartThreshold,
  thresholdDomain,
} from "../src/dashboard/thresholds.ts";

const end = 1_800_000_000_000;

test("Les 16 mesures numériques ont chacune un réglage, les états du radar en sont exclus", () => {
  const numeric = Object.keys(metrics)
    .filter((key) => metrics[key].interval > 0)
    .sort();
  assert.equal(numeric.length, 16);
  assert.deepEqual([...thresholdKeys].sort(), numeric);
  assert.deepEqual(Object.keys(defaultThresholds).sort(), numeric);
  assert.deepEqual(Object.keys(thresholdRules).sort(), numeric);
  for (const key of thresholdKeys) {
    const limit = defaultThresholds[key];
    assert.ok(limit === null || validThreshold(key, limit), key);
    assert.ok(thresholdRules[key].margin > 0, key);
  }
  for (const key of ["distance", "light", "pressure"]) assert.equal(defaultThresholds[key], null);
  for (const [key, limit, margin] of [
    ["co2", 800, 100],
    ["humidity", 60, 5],
    ["peak", -3, 3],
  ]) {
    assert.equal(defaultThresholds[key], limit);
    assert.equal(thresholdRules[key].margin, margin);
  }
});

test("La validation respecte les bornes, le signe et la précision de la mesure", () => {
  for (const key of thresholdKeys) {
    const { min, max } = thresholdRules[key];
    const step = 10 ** -metrics[key].decimals;
    assert.ok(validThreshold(key, min) && validThreshold(key, max), key);
    assert.equal(validThreshold(key, min - step), false, key);
    assert.equal(validThreshold(key, max + step), false, key);
  }
  for (const value of [undefined, null, false, "800", NaN, Infinity, -Infinity, -1, 800.1, 1e9]) {
    assert.equal(validThreshold("co2", value), false);
  }
  assert.equal(validThreshold("co2", 950), true);
  assert.equal(validThreshold("humidity", 100), true);
  assert.equal(validThreshold("humidity", 100.1), false);
  assert.equal(validThreshold("humidity", -0.1), false);
  assert.equal(validThreshold("humidity", 55.55), false);
  assert.equal(validThreshold("ikeaHumidity", 55.55), true);
  assert.equal(validThreshold("peak", -3.5), true);
  assert.equal(validThreshold("peak", 0), true);
  assert.equal(validThreshold("peak", 0.1), false);
});

test("La restauration complète les anciens réglages sans réactiver les seuils désactivés", () => {
  for (const raw of [undefined, null, false, "invalide", []]) {
    assert.deepEqual(restoreThresholds(raw), defaultThresholds);
  }
  const raw = Object.freeze({
    co2: null,
    peak: 0,
    humidity: 65,
    temperature: -2.5,
    ikeaHumidity: 101,
    pressure: "1013",
    light: NaN,
    presence: 1,
    inconnu: 12,
  });
  const expected = { ...defaultThresholds, co2: null, peak: 0, humidity: 65, temperature: -2.5 };
  assert.deepEqual(restoreThresholds(raw), expected);
  assert.deepEqual(restoreThresholds(JSON.parse(JSON.stringify(expected))), expected);
  assert.equal(defaultThresholds.co2, 800);
});

test("En automatique la ligne apparaît dès la marge et passe en dépassement dès le seuil", () => {
  const co2 = (value, always = false) => chartThreshold("co2", 800, [[end, value]], always);
  assert.equal(co2(699), undefined);
  assert.deepEqual(co2(699, true), { value: 800, state: "normal" });
  for (const always of [false, true]) {
    for (const value of [700, 799]) assert.deepEqual(co2(value, always), { value: 800, state: "near" });
    for (const value of [800, 801]) assert.deepEqual(co2(value, always), { value: 800, state: "high" });
  }
  assert.equal(chartThreshold("humidity", 65, [[end, 59.9]], false), undefined);
  assert.deepEqual(chartThreshold("humidity", 65, [[end, 60]], false), { value: 65, state: "near" });
});

test("La borne de proximité reste incluse lorsque le seuil personnalisé est décimal", () => {
  for (const [key, limit, value] of [
    ["humidity", 20.1, 15.1],
    ["temperature", 4.4, 3.4],
    ["ikeaTemp", 1.1, 0.1],
  ]) {
    assert.deepEqual(chartThreshold(key, limit, [[end, value]], false), { value: limit, state: "near" }, key);
    assert.equal(chartThreshold(key, limit, [[end, value - 0.01]], false), undefined, key);
  }
});

test("Un seuil bas limite la proximité à mi-chemin entre le minimum et le seuil personnel", () => {
  const light = (value) => chartThreshold("light", 5.5, [[end, value]], false);
  assert.equal(light(0), undefined);
  assert.equal(light(2.74), undefined);
  assert.deepEqual(light(2.75), { value: 5.5, state: "near" });
  assert.deepEqual(light(5.5), { value: 5.5, state: "high" });
  assert.equal(chartThreshold("distance", 11, [[end, 5]], false), undefined);
  assert.deepEqual(chartThreshold("distance", 11, [[end, 6]], false), { value: 11, state: "near" });
});

test("Un pic plus ancien reste pris en compte tant qu’il appartient à la fenêtre visible", () => {
  const points = Object.freeze([
    [end - 20_000, 900],
    [end - 10_000, 720],
    [end, 630],
  ]);
  assert.deepEqual(chartThreshold("co2", 800, points, false), { value: 800, state: "high" });
  assert.deepEqual(chartThreshold("co2", 800, points.slice(1), false), { value: 800, state: "near" });
  assert.equal(chartThreshold("co2", 800, points.slice(2), false), undefined);
});

test("Un intervalle agrégé contribue par son maximum, même si sa dernière mesure est basse", () => {
  // Temps, dernière valeur, minimum, maximum, somme et nombre de relevés.
  const series = (max) => [
    [end - 60_000, 580, 510, max, 1090 + max, 3],
    [end, 550],
  ];
  assert.equal(chartThreshold("co2", 800, series(699), false), undefined);
  assert.deepEqual(chartThreshold("co2", 800, series(700), false), { value: 800, state: "near" });
  assert.deepEqual(chartThreshold("co2", 800, series(800), false), { value: 800, state: "high" });
});

test("En dBFS la valeur la plus proche de zéro est la plus élevée, zéro reste un seuil valide", () => {
  const peak = (limit, value) => chartThreshold("peak", limit, [[end, value]], false);
  assert.equal(peak(-3, -6.1), undefined);
  assert.deepEqual(peak(-3, -6), { value: -3, state: "near" });
  assert.deepEqual(peak(-3, -3), { value: -3, state: "high" });
  assert.deepEqual(peak(0, -3), { value: 0, state: "near" });
  assert.deepEqual(peak(0, 0), { value: 0, state: "high" });
  assert.deepEqual(chartThreshold("peak", 0, [[end, -28, -35, 0, -63, 3]], false), {
    value: 0,
    state: "high",
  });
});

test("L’affichage permanent exige toujours des données et un seuil numérique valide", () => {
  const unavailable = [
    [end - 10_000, NaN],
    [end, Infinity],
  ];
  for (const always of [false, true]) {
    assert.equal(chartThreshold("co2", 800, [], always), undefined);
    assert.equal(chartThreshold("co2", 800, unavailable, always), undefined);
    for (const key of ["presence", "moving", "still"]) {
      assert.equal(chartThreshold(key, 1, [[end, 1]], always), undefined);
    }
    for (const invalid of [null, undefined, NaN, Infinity, -1, 800.5]) {
      assert.equal(chartThreshold("co2", invalid, [[end, 950]], always), undefined);
    }
  }
});

test("Le domaine vertical conserve les mesures et ménage un espace de part et d’autre de la ligne", () => {
  const original = Object.freeze([-10, -2]);
  assert.deepEqual(thresholdDomain(original, undefined), original);
  assert.deepEqual(thresholdDomain(original, -6), original);
  for (const limit of [-20, -10, -2, 0, 3]) {
    const [min, max] = thresholdDomain(original, limit);
    assert.ok(Number.isFinite(min) && Number.isFinite(max));
    assert.ok(min <= original[0] && max >= original[1]);
    assert.ok(min < limit && limit < max);
  }
});
