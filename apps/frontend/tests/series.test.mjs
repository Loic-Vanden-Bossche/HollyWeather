import { test } from "node:test";
import assert from "node:assert/strict";
import {
  project,
  invert,
  lowerBound,
  merge,
  segments,
  nearest,
  limits,
  reduceColumns,
  forViewport,
  withAnchor,
  progress,
  playback,
} from "../src/dashboard/plot/series.ts";

const end = 1_800_000_000_000;
const frame = { end, span: 60_000 };

test("À 60 Hz le point parcourt tout l’intervalle de chaque sonde, sans palier ni saut", () => {
  for (const ms of [1000, 2000, 5000, 9904, 15000]) {
    const play = playback(ms === 9904 ? 10000 : ms);
    const points = Object.freeze([
      [end - 2 * ms, 0],
      [end - ms, 10],
      [end, 20],
    ]);
    let last = 10;
    for (let i = 0; i <= (60 * ms) / 1000; i++) {
      const t = (i * 1000) / 60;
      const current = play(points, 0, end + 60 + t, t);
      assert.ok(Math.abs(current.end - (end - ms + t)) < 0.01);
      assert.ok(i === 0 || current.value > last);
      assert.ok(current.value - last < 0.26);
      last = current.value;
    }
    assert.ok(last > 19.99);
    assert.equal(points.length, 3);
  }
});

test("Une rafale ne fait pas reculer l'horloge ni sauter le chiffre vers le dernier point", () => {
  const play = playback(2000);
  const samples = [
    [end - 4000, 0],
    [end - 2000, 10],
    [end, 20],
  ];
  const before = play(samples, 0, end + 1000, 1000);
  const after = play([...samples, [end + 1001, 21], [end + 1002, 22]], 0, end + 1070, 1016);
  assert.ok(after.end > before.end && after.end - before.end < 18);
  assert.ok(after.value > before.value && after.value < before.value + 0.2);
  assert.equal(nearest(segments(samples, 2, 0, [], true), end - 20, false, 0, end - 10), samples[1]);
});

test("Reprise sans interpolation au travers d’une coupure, ni extrapolation si la suite tarde", () => {
  const play = playback(1000);
  const points = [
    [end - 2000, 0],
    [end - 1000, 22],
    [end, 9],
  ];
  assert.deepEqual(play(points, end - 500, end, 0), { end, value: 9 });
  assert.equal(play(points, 0, end + 20000, 20000).value, 9);
  const resume = [...points, [end + 21000, 4]];
  assert.equal(play(resume, 0, end + 21000, 21000).value, 4);
});

test("Les fenêtres retardées restent couvertes à gauche et la décimation garde les points animés", () => {
  const points = Array.from({ length: 400 }, (_, i) => [end - (399 - i) * 15000, i]);
  const delayed = { end: end - 15060, span: 60000 };
  const buffered = withAnchor(points, end - 60000 - 3.5 * 15000);
  const [short] = forViewport(segments(buffered, 15, 0, [], true), delayed, 400, false);
  assert.ok(short.points[0][0] <= delayed.end - delayed.span);
  const [long] = forViewport(segments(points, 15, 0, [], true), { end, span: 86400000 }, 100, false);
  assert.deepEqual(long.points.slice(-12), points.slice(-12));
});
test("Luminosité sur 1 min : la courbe couvre le bord gauche entre deux messages", () => {
  const data = Array.from({ length: 16 }, (_, i) => [end - 70000 + 5000 * i, i]);
  for (let elapsed = 0; elapsed <= 5000; elapsed += 100) {
    const now = end + elapsed;
    const start = now - frame.span;
    const points = withAnchor(
      data.filter(([at]) => at <= now),
      start,
    );
    const runs = segments(points, 5, 0, [], false);
    const [run] = forViewport(runs, { ...frame, end: now }, 360, false);
    assert.ok(run.points[0][0] <= start && run.points[1][0] >= start);
    assert.deepEqual(
      points.slice(lowerBound(points, start)),
      data.filter(([at]) => at >= start && at <= now),
    );
  }
  const gap = [
    [end - 65000, 6],
    [end - 40000, 7],
  ];
  assert.deepEqual(forViewport(segments(gap, 5, 0, [], false), frame, 360, false)[0].points, [gap[1]]);
});

test("L'arrivée d'une mesure démarre et s'arrête progressivement, sans dépassement", () => {
  const frames = Array.from({ length: 28 }, (_, i) => progress(i / 27));
  assert.equal(progress(-1), 0);
  assert.equal(progress(2), 1);
  assert.equal(progress(0.5), 0.5);
  assert.ok(frames[1] < 0.01 && frames.at(-2) > 0.99);
  assert.ok(frames.slice(1).every((v, i) => v > frames[i] && v - frames[i] < 0.06));
});

test("La fenêtre est en ms et avance sans ajouter un relevé", () => {
  const data = [-48, -33, -18, -3].map((s, i) => [end + s * 1000, i]);
  const later = { ...frame, end: end + 10_000 };
  for (const p of data) {
    const x = project(p[0], frame, 600);
    assert.equal(invert(x, frame, 600), p[0]);
    assert.ok(Math.abs(project(p[0], later, 600) - x + 100) < 1e-8);
  }
  const runs = segments(data, 15, 0, [], false);
  assert.equal(forViewport(runs, later, 600, false)[0].points.length, 4);
  assert.equal(nearest(runs, end, false), undefined);
  assert.equal(lowerBound(data, end - 33_000), 1);
});

test("CO₂ en direct : le bord droit renvoie le vrai relevé, sans prolonger les coupures", () => {
  const data = Object.freeze([
    [1000, 1279],
    [11000, 1282],
    [61000, 1280],
  ]);
  const live = segments(data, 10, 0, [], true);
  assert.equal(live.length, 2);
  assert.equal(live[0].until, 11000);
  assert.equal(live[1].until, Infinity);
  assert.equal(nearest(live, 23000, false), undefined);
  assert.equal(nearest(live, 70000, false), data[2]);
  assert.deepEqual(
    live.flatMap((run) => run.points),
    data,
  );
  const offline = segments(data, 10, 0, [], false);
  assert.equal(nearest(offline, 70000, false), undefined);
  const interrupted = segments(data, 10, 0, [[62000, Infinity]], true);
  assert.equal(nearest(interrupted, 70000, false), undefined);
});

test("Rupture au-delà de 3,5 intervalles et sélection du seul point réellement reçu", () => {
  const a = [
    [0, -40],
    [7000, -28],
    [14001, -70],
    [15500, -57],
  ];
  const runs = segments(a, 2, 0, [], false);
  assert.equal(runs.length, 2);
  assert.equal(nearest(runs, 5000, false), a[1]);
  assert.equal(nearest(runs, 8000, false), undefined);
  assert.equal(nearest(runs, 15000, false), a[3]);
  assert.equal(segments(a, 2, 0, [[1000, 2000]], false).length, 3);
  assert.deepEqual(segments([], 2, 0, [], false), []);
  assert.deepEqual(limits([a[0]], 1, false), [-40.3, -39.7]);
});

test("Les états durent jusqu'au changement, sans anticiper la reprise", () => {
  const data = [
    [400, 0],
    [900, 1],
    [500000, 0],
    [550000, 1],
  ];
  const runs = segments(data, 0, 0, [[300000, 400000]], true);
  assert.equal(nearest(runs, 399, true), undefined);
  assert.equal(nearest(runs, 899, true), data[0]);
  assert.equal(nearest(runs, 900, true), data[1]);
  assert.equal(nearest(runs, 299999, true), data[1]);
  assert.equal(nearest(runs, 350000, true), undefined);
  assert.equal(nearest(runs, 499999, true), undefined);
  assert.equal(nearest(runs, 800000, true), data[3]);
  assert.equal(nearest(segments(data, 0, 0, [], false), 600000, true), undefined);
  assert.equal(forViewport(runs, { end: 800000, span: 800000 }, 1, true).flatMap((r) => r.points).length, 4);
});

test("Décimation par colonne en ordre temporel, sans altérer la source ni combler les trous", () => {
  const data = Object.freeze([-35, -12, -30, -90, -50, -55, -80, -31, -10, -44].map((v, i) => [i, v]));
  const reduced = reduceColumns(data, 5);
  assert.deepEqual(
    reduced.map((p) => p[0]),
    [0, 1, 3, 4, 5, 6, 8, 9],
  );
  const runs = segments([...data, [100, -44]], 0.001, 0, [], false);
  assert.equal(forViewport(runs, { end: 100, span: 100 }, 1, false).length, 2);
  assert.equal(data.length, 10);
  const sound = Array.from({ length: 43200 }, (_, i) => [
    i * 2000,
    i === 31000 ? -1 : i === 31001 ? -95 : -60,
  ]);
  const pixels = reduceColumns(sound, 86400000 / 360);
  assert.ok(pixels.length <= 360 * 4);
  assert.ok(pixels.includes(sound[31000]) && pixels.includes(sound[31001]));
});

test("Fusion SSE et historique, sans perdre les arrivées concurrentes ni dupliquer les horodatages", () => {
  assert.deepEqual(
    merge(
      [
        [1, 10],
        [3, 12],
        [4, 13],
      ],
      [
        [2, 11],
        [4, 14],
        [5, 15],
      ],
    ),
    [
      [1, 10],
      [2, 11],
      [3, 12],
      [4, 14],
      [5, 15],
    ],
  );
});
