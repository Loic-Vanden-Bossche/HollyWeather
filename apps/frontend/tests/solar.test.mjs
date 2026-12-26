import { test } from "node:test";
import assert from "node:assert/strict";
import { solarPosition } from "../src/dashboard/weather/solar.ts";

const conflans = (date) => solarPosition(Date.parse(date), 49.00158, 2.09694);

// Repères indépendants NASA/JPL Horizons, cible Soleil (10), observateur
// terrestre, quantité 4, APPARENT=AIRLESS. https://ssd-api.jpl.nasa.gov/doc/horizons.html
function check(position, elevation, azimuth) {
  assert.ok(Math.abs(position.elevation - elevation) < 0.03, `hauteur ${position.elevation}°`);
  assert.ok(Math.abs(position.azimuth - azimuth) < 0.03, `azimut ${position.azimuth}°`);
}

test("Conflans, 26 décembre à 15 h 05, le Soleil descend en plein jour", () => {
  const position = conflans("2026-12-26T15:05+01:00");
  check(position, 11.818, 210.906);
  assert.equal(position.day, true);
  assert.equal(position.rising, false);
});

test("Le jour commence et finit au passage du bord supérieur du Soleil à l’horizon", () => {
  const sunrise = conflans("2026-12-26T07:45Z");
  check(sunrise, -0.824, 126.012);
  assert.equal(sunrise.rising, true);
  assert.equal(conflans("2026-12-26T07:44Z").day, false);
  assert.equal(sunrise.day, true);
  assert.equal(conflans("2026-12-26T15:59Z").day, true);
  assert.equal(conflans("2026-12-26T16:00Z").day, false);
});

test("La longitude et la date locale suivent la ville même au passage de minuit UTC", () => {
  const sydney = (date) => solarPosition(Date.parse(date), -33.8688, 151.2093);
  check(sydney("2026-06-20T23:59Z"), 26.204, 30.202);
  check(sydney("2026-06-21T00:00Z"), 26.308, 29.974);
  check(solarPosition(Date.parse("2026-03-20T18:00Z"), 37.7749, -122.4194), 40.831, 131.925);
});

test("La trajectoire reste continue pendant les deux changements d’heure à Paris", () => {
  for (const [before, after] of [
    ["2026-03-29T01:59+01:00", "2026-03-29T03:00+02:00"],
    ["2026-10-25T02:59+02:00", "2026-10-25T02:00+01:00"],
  ]) {
    const a = conflans(before);
    const b = conflans(after);
    assert.ok(Math.abs(a.elevation - b.elevation) < 0.26);
    assert.ok(Math.abs(a.azimuth - b.azimuth) < 0.5);
  }
});

test("Longyearbyen conserve le soleil de minuit en juin et la nuit polaire en décembre", () => {
  const summer = solarPosition(Date.parse("2026-06-21T00:00Z"), 78.2232, 15.6267);
  const winter = solarPosition(Date.parse("2026-12-21T12:00Z"), 78.2232, 15.6267);
  check(summer, 12.042, 14.24);
  check(winter, -12.093, 195.092);
  assert.equal(summer.day, true);
  assert.equal(winter.day, false);
});
