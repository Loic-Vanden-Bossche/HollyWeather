import test from "node:test";
import assert from "node:assert/strict";
import { gridArea, ring, coord } from "../src/dashboard/weather/atlas/geometry.ts";

test("Le cadrage tient compte de l’antiméridien et du centre en projection Mercator", () => {
  const a = gridArea(170, 20, -170, 60);
  assert.deepEqual(a, gridArea(170, 20, 190, 60));
  assert.equal(a.lon, -180);
  assert.ok(a.lat > 40 && a.lat < 45);
  assert.ok(a.zoom > 3 && a.zoom < 4);
  const b = gridArea(-5, 47, 5, 49);
  assert.equal(b.lon, 0);
  assert.ok(b.zoom > 6);
});
test("Les couronnes sont géodésiques et fermées", () => {
  const rad = Math.PI / 180;
  for (const km of [0.1, 25, 750]) {
    const points = ring(2, 49, km);
    for (const [lon, lat] of points) {
      const a =
        Math.sin(((49 - lat) * rad) / 2) ** 2 +
        Math.cos(49 * rad) * Math.cos(lat * rad) * Math.sin(((2 - lon) * rad) / 2) ** 2;
      assert.ok(Math.abs(km - 12742.018 * Math.asin(Math.sqrt(a))) < 1e-6);
    }
    assert.ok(Math.abs(points[0][0] - points.at(-1)[0]) < 1e-8);
    assert.ok(Math.abs(points[0][1] - points.at(-1)[1]) < 1e-8);
  }
  assert.equal(coord(-4.5, -32), "32.000° S  ·  4.500° O");
});
