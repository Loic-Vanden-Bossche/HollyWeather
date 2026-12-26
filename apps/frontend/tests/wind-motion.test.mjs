import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, anchor, projector, seed, usable } from "../src/dashboard/weather/atlas/wind-motion.ts";

const world = 512 * 2 ** 7;
const east = { u: 4, v: 0 };
const north = { u: 0, v: 4 };
const origin = () => ({ x: 0.5, y: 0.5, z: 0 });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);

function run(p, seconds, wind = east, fps = 60) {
  for (let i = 0; i < seconds * fps; i++) {
    if (!advance(p, wind, world, 1 / fps)) return false;
  }
  return true;
}

test("La vitesse dépend du vent, indépendamment de la fréquence de rendu", () => {
  for (const fps of [20, 60, 120]) {
    const p = seed(origin(), north);
    run(p, 1, north, fps);
    near(p.path[0].x, 0.5);
    near((0.5 - p.path[0].y) * world, 40);
    for (let i = 1; i < p.path.length; i++) assert.ok(p.path[i].y > p.path[i - 1].y);
  }
});

test("Une nouvelle grille conserve la trajectoire, puis réoriente progressivement le vent", () => {
  const p = seed(origin(), east);
  run(p, 1);
  const before = structuredClone(p.path);
  advance(p, north, world, 0);
  assert.deepEqual(p.path, before);
  advance(p, north, world, 1 / 60);
  assert.ok(p.u > p.v && p.v > 0);
  assert.ok(p.path[0].x > before[0].x && p.path[0].y < before[0].y);
  run(p, 1, north);
  assert.ok(p.v > 3.9 && p.u < 0.1);
});

test("Apparition, interruption courte, reprise et disparition sans données inventées", () => {
  const p = seed(origin(), east);
  assert.equal(p.alpha, 0);
  run(p, 0.2);
  assert.ok(p.alpha > 0 && p.alpha < 1);
  run(p, 0.4);
  assert.equal(p.alpha, 1);
  assert.ok(run(p, 0.25, null));
  near(p.alpha, 0.5);
  run(p, 0.3);
  assert.equal(p.alpha, 1);
  assert.equal(run(p, 0.6, null), false);
  assert.equal(p.alpha, 0);
  for (const wind of [null, { u: 0, v: 0 }, { u: NaN, v: 1 }, { u: 1, v: Infinity }]) {
    assert.equal(usable(wind), false);
  }
});

test("La caméra reprojette tous les points de la même trace pendant un zoom, une translation et une rotation", () => {
  const p = seed(origin(), east);
  run(p, 1);
  const previous = structuredClone(p.path);
  const matrix = new Float64Array(16);
  matrix[0] = 1 / 400;
  matrix[5] = -1 / 300;
  matrix[12] = -world / 800;
  matrix[13] = world / 600;
  matrix[15] = 1;
  const flat = projector(matrix, world, 800, 600);
  const rotated = new Float64Array(16);
  rotated[1] = 1 / 300;
  rotated[4] = 1 / 400;
  rotated[12] = -(world + 25) / 400;
  rotated[13] = -world / 300;
  rotated[15] = 1;
  const zoomed = projector(rotated, 2 * world, 800, 600);
  for (const point of p.path) {
    const a = flat(point, 0),
      b = zoomed(point, 0);
    near(a.y, 300);
    near(b.x, 375);
    near(300 - b.y, 2 * (a.x - 400));
  }
  assert.deepEqual(p.path, previous);
});

test("La projection tient compte du relief, de la perspective et de la copie du monde", () => {
  const m = new Float64Array(16);
  m[0] = 1 / 100;
  m[9] = 1 / 100;
  m[7] = 1 / 100;
  m[15] = 1;
  const project = projector(m, 200, 200, 200);
  assert.deepEqual(project({ x: 1.25, y: 0.5, z: 100 }, -1), { x: 125, y: 50 });
  assert.equal(project({ x: 0, y: -0.5, z: 1 }, 0), null);
});

test("En mouvement réduit les flèches restent ancrées à la même grille géographique", () => {
  const p = anchor(0.5, 0.5, world);
  assert.deepEqual(p, anchor(0.5 + 15 / world, 0.5 - 8 / world, world));
  assert.notDeepEqual(p, anchor(0.5 + 80 / world, 0.5, world));
});
