import { test } from "node:test";
import assert from "node:assert/strict";
import { colorLayers } from "../src/dashboard/weather/atlas/color-layers.ts";

function setup(t) {
  let now = 0,
    render,
    visible;
  const opacity = new Map(),
    ready = new Set(),
    removed = [];
  t.mock.method(performance, "now", () => now);
  const map = {
    style: { tileManagers: {} },
    on(name, cb) {
      assert.equal(name, "render");
      render = cb;
    },
    off() {
      render = null;
    },
    triggerRepaint() {},
    addSource(id, source) {
      assert.deepEqual(source.tiles, [id + "://grid/{z}/{x}/{y}"]);
      map.style.tileManagers[id] = { getRenderableIds: () => (ready.has(id) ? [1] : []) };
    },
    getLayer: (id) => opacity.has(id),
    getSource: (id) => map.style.tileManagers[id],
    removeLayer: (id) => opacity.delete(id),
    removeSource(id) {
      delete map.style.tileManagers[id];
    },
    addLayer({ id, paint }) {
      opacity.set(id, paint["raster-opacity"]);
    },
    setPaintProperty(id, p, v) {
      assert.equal(p, "raster-opacity");
      opacity.set(id, v);
    },
    isSourceLoaded: (id) => ready.has(id),
  };
  const layers = colorLayers(
    map,
    (l) => {
      visible = l?.field.id;
    },
    (_, field) => ({ name: field.id, close: () => removed.push(field.id) }),
    "rain",
  );
  t.after(() => layers.close());
  function tick(ms = 0) {
    now += ms;
    render();
    return visible;
  }
  return { layers, opacity, ready, removed, tick };
}

const a = { field: { id: "a" }, grid: {} },
  b = { field: { id: "b" }, grid: {} },
  c = { field: { id: "c" }, grid: {} };

test("La carte conserve les anciennes tuiles jusqu’au chargement puis fond les deux modèles à opacité constante", (t) => {
  const { layers, opacity, ready, removed, tick } = setup(t);
  layers.select(a, 0.6, true);
  ready.add("a");
  tick();
  tick(260);
  assert.ok(Math.abs(opacity.get("a") - 0.3) < 1e-6);
  assert.equal(tick(260), "a");
  layers.select(undefined, 0.6, true);
  tick(1000);
  layers.select(b, 0.6, true);
  assert.equal(tick(2000), "a");
  assert.equal(opacity.get("a"), 0.6);
  ready.add("b");
  tick();
  for (let i = 1; i <= 9; i++) {
    tick(52);
    const upper = opacity.get("b"),
      lower = opacity.get("a");
    assert.ok(upper > 0 && lower > 0);
    assert.ok(Math.abs(upper + (1 - upper) * lower - 0.6) < 1e-6);
  }
  assert.equal(tick(52), "b");
  assert.deepEqual(removed, ["a"]);
  layers.select(null, 0.6, true);
  tick(160);
  assert.ok(Math.abs(opacity.get("b") - 0.3) < 1e-6);
  assert.equal(tick(160), undefined);
  assert.equal(opacity.size, 0);
});

test("Une sélection rapide annule la couche obsolète et respecte la réduction des animations", (t) => {
  const { layers, opacity, ready, removed, tick } = setup(t);
  layers.select(a, 0.7, false);
  ready.add("a");
  assert.equal(tick(), "a");
  layers.select(b, 0.7, true);
  tick(40);
  layers.select(c, 0.7, true);
  ready.add("b");
  assert.equal(tick(400), "a");
  assert.deepEqual(removed, ["b"]);
  ready.add("c");
  tick();
  tick(100);
  layers.select(c, 0.7, false);
  assert.equal(tick(), "c");
  assert.deepEqual(removed, ["b", "a"]);
  assert.equal(opacity.get("c"), 0.7);
  layers.select(c, 0.3, false);
  assert.equal(opacity.get("c"), 0.3);
  layers.select(null, 0.3, false);
  assert.equal(opacity.size, 0);
});
