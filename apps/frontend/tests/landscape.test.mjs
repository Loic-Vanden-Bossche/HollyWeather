import { test } from "node:test";
import assert from "node:assert/strict";
import { landscape } from "../src/dashboard/weather/landscape.ts";
import { solarPosition } from "../src/dashboard/weather/solar.ts";

const conflans = (hour) => solarPosition(Date.parse(`2026-12-26T${hour}:00+01:00`), 49.00158, 2.09694);
const covered = {
  weather_code: 3,
  cloud_cover: 97,
  cloud_cover_low: 95,
  visibility: 39220,
  shortwave_radiation: 88,
};
function brightness(color) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)
    .map((hex) => Number.parseInt(hex, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("À 15 h 05 sous un ciel couvert, Conflans reste clair et toutes les lampes sont éteintes", () => {
  const day = landscape(conflans("15:05"), { ...covered, is_day: 0 });
  const night = landscape(conflans("22:00"), { ...covered, is_day: 1 });
  assert.equal(day.bright, true);
  assert.equal(day.lamps, 0);
  assert.equal(day.stars, 0);
  assert.equal(night.bright, false);
  assert.equal(night.lamps, 1);
  assert.equal(night.stars, 0);
  assert.ok(day.sky.every((color) => brightness(color) > 145));
  for (const key of ["bank", "woods", "town", "bridge", "river"]) {
    assert.ok(brightness(day[key]) > brightness(night[key]) + 35, key);
  }
  assert.ok(brightness(day.sky[1]) > brightness(night.sky[1]) + 120);
});

test("Soleil rasant et crépuscule suivent la ville même sans nouveau bulletin", () => {
  const am = landscape(conflans("08:50"));
  const pm = landscape(conflans("16:55"));
  assert.ok(am.glowX < 380 && pm.glowX > 380);
  assert.notDeepEqual(am.sky, pm.sky);
  assert.ok(am.glowY > landscape(conflans("12:50")).glowY);
  const levels = ["16:59", "17:10", "17:22", "17:55", "19:30"].map((h) => landscape(conflans(h)));
  assert.equal(levels[0].lamps, 0);
  assert.ok(levels[1].lamps > 0 && levels[1].lamps < levels[2].lamps);
  assert.ok(levels[2].lamps < 1);
  assert.equal(levels[3].lamps, 1);
  assert.ok(levels[3].stars > 0 && levels[3].stars < levels[4].stars);
  assert.equal(levels[4].stars, 1);
  assert.ok(levels.every((s, i) => i === 0 || brightness(s.sky[1]) < brightness(levels[i - 1].sky[1])));
});

test("Les couches nuageuses, le vent, la brume et le rayonnement modulent la scène séparément", () => {
  const sun = conflans("11:30");
  const clear = landscape(sun, { weather_code: 0, wind_speed_10m: 0, shortwave_radiation: 0 });
  assert.equal(clear.gusts, 0);
  assert.ok(landscape(sun, { wind_speed_10m: 31 }).cloudSpeed > clear.cloudSpeed);
  assert.ok(landscape(sun, { shortwave_radiation: 460 }).glowOpacity > clear.glowOpacity);
  assert.ok(landscape(sun, { cloud_cover_high: 90 }).cirrus > clear.cirrus);
  assert.ok(landscape(sun, { cloud_cover_low: 90 }).cumulus > clear.cumulus);
  assert.ok(landscape(sun, { visibility: 300 }).haze > clear.haze);
  for (const weather_code of [0, 1, 2, 3, 45, 48, 51, 65, 66, 73, 77, 80, 85, 96, 99]) {
    const scene = landscape(sun, { weather_code });
    assert.equal(scene.snow, [73, 77, 85].includes(weather_code));
    assert.equal(scene.wet, weather_code >= 51);
    assert.ok(scene.bright && !scene.lamps && !scene.stars);
  }
});

test("Couleurs définies du nadir au zénith et fondu continu aux changements de palette", () => {
  for (const elevation of [-90, -18, -12, -6, -0.833, 0, 5, 13, 35, 80, 90]) {
    const colorAt = (height) => landscape({ ...conflans("12:00"), elevation: height }, covered).sky;
    for (const [i, color] of colorAt(elevation).entries()) {
      assert.match(color, /^#[0-9a-f]{6}$/);
      assert.ok(
        Math.abs(brightness(colorAt(elevation - 0.001)[i]) - brightness(colorAt(elevation + 0.001)[i])) < 3,
      );
    }
  }
});
