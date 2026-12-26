import test from "node:test";
import assert from "node:assert/strict";
import { precipitation } from "../src/dashboard/weather/atlas/precipitation.ts";

const frame = (time) => ({ time, path: "https://tilecache.rainviewer.com/v2/radar/" + time });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const wrap = (lon) => ((lon + 540) % 360) - 180;

// Conserver les opérations de composition et les vrais coins de la mosaïque
// pour pouvoir contrôler le fondu sans demander de tuiles au fournisseur.
function canvas() {
  const image = { draws: [], getContext: () => ctx };
  for (const key of ["width", "height"]) {
    let value;
    Object.defineProperty(image, key, {
      get: () => value,
      set: (v) => {
        value = v;
        image.draws = [];
      },
    });
  }
  const ctx = {
    canvas: image,
    globalAlpha: 1,
    clearRect() {
      image.draws = [];
    },
    drawImage(input, x, y, w, h) {
      image.draws.push({ input, x, y, w, h, alpha: this.globalAlpha });
    },
    getImageData(x) {
      return { data: [0, 0, 0, x < 512 ? 255 : 0] };
    },
  };
  return image;
}

function setup(t, lng, lat, delay = () => false) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0,
    id = 0;
  t.mock.method(performance, "now", () => now);
  const listeners = new Map(),
    callbacks = new Map(),
    pending = [],
    urls = [],
    updates = [];
  const map = {
    style: {},
    center: { lng, lat },
    span: 0.1,
    getCenter: () => map.center,
    unproject: () => ({ lng: wrap(map.center.lng - map.span), lat: map.center.lat + map.span }),
    getBounds: () => ({
      getWest: () => wrap(map.center.lng - map.span),
      getEast: () => wrap(map.center.lng + map.span),
      getNorth: () => map.center.lat + map.span,
      getSouth: () => map.center.lat - map.span,
    }),
    terrain: { tileManager: { freeRtt: t.mock.fn() } },
    on: (type, f) => listeners.set(type, f),
    off: (type) => listeners.delete(type),
    addSource(_, spec) {
      map.source = {
        ...spec,
        play() {},
        pause() {},
        setCoordinates(c) {
          this.coordinates = c;
        },
      };
    },
    addLayer(layer) {
      map.layer = layer;
    },
    getSource: () => map.source,
    getLayer: () => map.layer,
    removeLayer: () => delete map.layer,
    removeSource: () => delete map.source,
    setPaintProperty(_, key, value) {
      map.layer.paint[key] = value;
    },
    triggerRepaint() {},
  };
  const globals = {
    window: globalThis,
    document: { createElement: canvas },
    requestAnimationFrame(fn) {
      callbacks.set(++id, fn);
      return id;
    },
    cancelAnimationFrame(key) {
      callbacks.delete(key);
    },
    createImageBitmap: async (blob) => blob,
    fetch: async (url) => {
      urls.push(url);
      if (delay(url)) await new Promise((resolve) => pending.push(resolve));
      return { ok: true, blob: async () => ({ url }) };
    },
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const controller = precipitation(map, "", (s) => updates.push(s));
  t.after(() => {
    controller.dispose();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else delete globalThis[key];
    }
  });
  return {
    map,
    urls,
    callbacks,
    status: () => updates.at(-1),
    advance(ms) {
      now += ms;
      const current = [...callbacks.values()];
      callbacks.clear();
      current.forEach((f) => f(now));
    },
    async release() {
      pending.splice(0).forEach((resolve) => resolve());
      await flush();
    },
    async show(time, motion = true, alpha = 0.86, next = undefined) {
      controller.update(time ? frame(time) : undefined, alpha, motion, next ? frame(next) : undefined);
      t.mock.timers.tick(1);
      await flush();
    },
    async move(event = "moveend") {
      listeners.get(event)();
      t.mock.timers.tick(181);
      await flush();
    },
  };
}

test("L’antiméridien conserve le zoom, la couverture tardive ne bloque pas la pluie", async (t) => {
  const radar = setup(t, -179.95, 0, (url) => url.includes("/coverage/"));
  const { map } = radar;
  await radar.show(10);
  assert.equal(radar.status().shown, 10);
  assert.equal(radar.status().coverage, "Couverture inconnue");
  assert.equal(radar.urls.length, 8);
  assert.ok(radar.urls.every((url) => /\/512\/7\/(127|0)\/(63|64)\//.test(url)));
  radar.advance(190);
  assert.equal(map.source.canvas.draws.at(-1).alpha, 0.5);
  radar.advance(190);
  await radar.release();
  assert.equal(radar.status().coverage, "");
  map.center.lng = 179.95;
  await radar.move("move");
  assert.equal(radar.status().coverage, "Hors couverture radar");
  await radar.move();
  assert.equal(radar.urls.length, 8);
  radar.advance(320);
  assert.equal(map.source.canvas.draws[0].input.draws.at(-1).alpha, 0.45);
});

test("Au zoom, la mosaïque reste fixe jusqu’au chargement puis son contenu est reprojeté", async (t) => {
  let wait = false;
  const radar = setup(t, 1.35, 0.31, (url) => wait && url.includes("/radar/"));
  const { map } = radar;
  await radar.show(20);
  radar.advance(400);
  const before = map.source.coordinates;
  const oldWidth = map.source.canvas.width;
  wait = true;
  map.span = 10;
  await radar.move();
  assert.equal(map.source.coordinates, before);
  assert.equal(radar.status().loading, true);
  await radar.release();
  const after = map.source.coordinates;
  assert.notDeepEqual(after, before);
  const pixels = map.source.canvas.width / (after[1][0] - after[0][0]);
  const copy = map.source.canvas.draws[0].input.draws[0];
  assert.equal(copy.x, (before[0][0] - after[0][0]) * pixels);
  assert.equal(copy.w, (before[1][0] - before[0][0]) * pixels);
  assert.ok(copy.w < oldWidth);
  radar.advance(400);
  assert.equal(radar.status().loading, false);
  assert.ok(map.terrain.tileManager.freeRtt.mock.callCount() > 0);
});

test("Les changements d’heure et la sortie se fondent, les réponses dépassées sont ignorées", async (t) => {
  const radar = setup(t, 20, 30, (url) => url.includes("/radar/31/"));
  const { map } = radar;
  await radar.show(30);
  radar.advance(400);
  await radar.show(31);
  assert.equal(radar.status().shown, 30);
  await radar.show(32);
  radar.advance(155);
  assert.deepEqual(
    map.source.canvas.draws.map((d) => d.alpha),
    [0.5, 0.5],
  );
  await radar.release();
  assert.equal(radar.status().shown, 32);
  await radar.show(null);
  assert.equal(radar.status().shown, null);
  radar.advance(110);
  assert.equal(map.source.canvas.draws[0].alpha, 0.5);
  radar.advance(110);
  assert.equal(map.source, undefined);
  assert.equal(map.layer, undefined);
  assert.equal(radar.callbacks.size, 0);
});

test("Sans animations, le remplacement et le retrait sont immédiats, même sur le relief", async (t) => {
  const radar = setup(t, 2, 49);
  const { map } = radar;
  await radar.show(40, false);
  assert.equal(radar.callbacks.size, 0);
  await radar.show(41);
  assert.equal(radar.callbacks.size, 1);
  await radar.show(41, false, 0.3);
  assert.equal(map.layer.paint["raster-opacity"], 0.3);
  assert.equal(radar.callbacks.size, 0);
  assert.equal(map.source.canvas.draws.at(-1).alpha, 1);
  await radar.show(null, false);
  assert.equal(map.source, undefined);
});

test("La réactivation conserve l’heure et la position de la dernière image pendant le chargement", async (t) => {
  const radar = setup(t, 2, 49, (url) => url.includes("/radar/52/"));
  await radar.show(51);
  radar.advance(400);
  const coordinates = radar.map.source.coordinates;
  await radar.show(null);
  radar.advance(300);
  await radar.show(52);
  assert.equal(radar.status().shown, 51);
  assert.equal(radar.status().loading, true);
  assert.deepEqual(radar.map.source.coordinates, coordinates);
  await radar.release();
  assert.equal(radar.status().shown, 52);
});

test("La boucle laisse des requêtes disponibles pour les déplacements et le masque", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2041-01-01T12:00Z"));
  const radar = setup(t, 0, 0);
  for (let i = 100; i < 120 && !radar.status()?.paused; i++) await radar.show(i, false, 0.8, i + 1);
  assert.equal(radar.status().paused, true);
  // Une partie du masque peut déjà être en cache.
  assert.ok(radar.urls.length >= 57 && radar.urls.length <= 60);
  assert.equal(radar.status().error, false);
  radar.map.span = 12;
  await radar.move();
  assert.equal(radar.status().paused, false);
  assert.ok(radar.urls.length > 60 && radar.urls.length <= 68);
});
