import { randomBytes } from "node:crypto";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ConflictException, HttpException } from "@nestjs/common";
import { generateVAPIDKeys } from "web-push";
import { defaultAlerts, type AlertSettings, type WeatherNotice } from "@hollyweather/shared";
import { Scheduler, status } from "../alerts/alerts.service";
import { Registry } from "../alerts/registry";
import { canSend, settingsOf, subscriptionOf } from "../alerts/rules";

const now = Date.UTC(2026, 11, 25, 12);
const minute = 60_000;
const place = {
  name: "Conflans-Sainte-Honorine",
  country: "France",
  lat: 49,
  lon: 2,
  timezone: "Europe/Paris",
};
const other = { ...place, name: "Bordeaux", lat: 44.84, lon: -0.58 };
const config = (patch: Partial<AlertSettings> = {}) => settingsOf({ ...defaultAlerts, place, ...patch });
const rain: WeatherNotice = {
  kind: "rain",
  key: "rain-1",
  title: "Pluie prévue",
  body: "1 mm",
  expires: now + 24 * 60 * minute,
};
const warning = (level: number, start = now): WeatherNotice => ({
  ...rain,
  kind: "vigilance",
  level,
  key: "vigilance:78:3:" + level + ":" + start,
});
const report = (at: number, ...notices: WeatherNotice[]) => ({
  check: { at, forecast: "ok" as const, vigilance: "ok" as const },
  notices,
});
const http = (code: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === code;

// Origines conformes aux navigateurs, identifiants fictifs. L’ordonnanceur reçoit toujours deux doublures.
function subscription(endpoint = "https://fcm.googleapis.com/fcm/send/test") {
  const keys = { auth: randomBytes(16).toString("base64url"), p256dh: generateVAPIDKeys().publicKey };
  return subscriptionOf({ endpoint, keys });
}

function setup(t: TestContext, settings = config()) {
  let at = now;
  t.mock.method(Date, "now", () => at);
  const registry = new Registry(":memory:");
  t.after(() => registry.close());
  const sub = subscription();
  const device = registry.register(sub, settings);
  return { registry, sub, device, advance: (ms: number) => (at += ms) };
}

test("Les réglages sont normalisés et les valeurs hors des plages admises sont refusées", () => {
  const valid = config({ enabled: ["rain", "rain", "vigilance"] });
  assert.deepEqual(valid.enabled, ["rain", "vigilance"]);
  assert.ok(!("extra" in settingsOf({ ...valid, extra: true })));
  for (const patch of [
    { enabled: [] },
    { enabled: ["inconnue"] },
    { lead: 1440 },
    { rainMm: -1 },
    { level: 8 },
    { heat: "32" },
    { gust: null },
    { uv: 15 },
    { dailyHour: 24 },
    { urgent: 1 },
    { quiet: true, fromHour: 9, toHour: 9 },
    { place: { ...place, lat: 91 } },
    { place: { ...place, timezone: "Europe/Inconnue" } },
    { place: { ...place, name: "  " } },
  ])
    assert.throws(() => settingsOf({ ...valid, ...patch }), BadRequestException);
});

test("L’abonnement accepte les fournisseurs de navigateur et exige des clés bien formées", () => {
  for (const endpoint of [
    "https://fcm.googleapis.com/fcm/send/test",
    "https://updates.push.services.mozilla.com/wpush/v2/test",
    "https://web.push.apple.com/test",
    "https://wns2.notify.windows.com/w?token=test",
  ])
    assert.equal(subscription(endpoint).endpoint, endpoint);
  const valid = subscription();
  for (const patch of [
    { endpoint: "https://exemple.invalid/test" },
    { endpoint: "http://fcm.googleapis.com/fcm/send/test" },
    { endpoint: "https://web.push.apple.com:8080/test" },
    { keys: { ...valid.keys, auth: "" } },
    { keys: { ...valid.keys, p256dh: "a".repeat(87) } },
  ])
    assert.throws(() => subscriptionOf({ ...valid, ...patch }), BadRequestException);
});

test("Le registre ne duplique pas un appareil et protège son état et ses clés", (t) => {
  const { registry, sub } = setup(t);
  registry.register(sub, config({ lead: 90 }));
  assert.equal(registry.list().length, 1);
  assert.equal(registry.find(sub)?.settings.lead, 90);
  const invalid = subscription(sub.endpoint);
  assert.throws(() => registry.find(invalid), ConflictException);
  assert.throws(() => registry.remove(invalid), ConflictException);
  const view = JSON.stringify(status(registry.find(sub)));
  assert.ok(!view.includes(sub.endpoint) && !view.includes(sub.keys.auth) && !view.includes(sub.keys.p256dh));
  assert.ok(!view.includes(registry.keys.privateKey));
  registry.remove(sub);
  assert.deepEqual(status(registry.find(sub)), { active: false });
});

test("Le silence suit l’heure de la ville, début inclus et fin exclue, même à minuit", () => {
  const overnight = config({ quiet: true, fromHour: 22, toHour: 7 });
  // En décembre à Paris, 22 h et 7 h locales correspondent à 21 h et 6 h UTC.
  const start = Date.UTC(2026, 11, 25, 21);
  const end = Date.UTC(2026, 11, 26, 6);
  assert.equal(canSend(rain, overnight, [], start - 1), true);
  assert.equal(canSend(rain, overnight, [], start), false);
  assert.equal(canSend(rain, overnight, [], end - 1), false);
  assert.equal(canSend(rain, overnight, [], end), true);
  const afternoon = config({ quiet: true, fromHour: 13, toHour: 15 });
  assert.equal(canSend(rain, afternoon, [], now), false);
  assert.equal(canSend(rain, afternoon, [], now + 120 * minute), true);
});

test("Pendant le silence, seule une vigilance orange ou rouge peut passer sur option", async (t) => {
  const settings = config({ quiet: true, fromHour: 12, toHour: 14, urgent: true, level: 2 });
  const { registry, sub } = setup(t, settings);
  const sent: string[] = [];
  const scheduler = new Scheduler(
    registry,
    async (_, at) => report(at, rain, warning(2), warning(3)),
    async (_, __, city, notice) => {
      sent.push(city + "/" + notice?.key);
    },
  );
  await scheduler.tick();
  assert.deepEqual(sent, [place.name + "/" + warning(3).key]);
  assert.equal(registry.find(sub)?.history.length, 1);
  assert.equal(canSend(warning(4), { ...settings, urgent: false }, [], now), false);
});

test("Deux contrôles simultanés et les révisions d’un épisode ne dupliquent pas l’envoi", async (t) => {
  const { registry, sub, advance } = setup(t);
  const sent: string[] = [];
  const check = t.mock.fn(async (_: AlertSettings, at: number) =>
    report(at, { ...rain, expires: at }, { ...rain, kind: "heat", key: "heat" }, rain, rain, {
      ...rain,
      key: "rain-2",
    }),
  );
  const scheduler = new Scheduler(registry, check, async (_, __, ___, notice) => {
    sent.push(notice!.key);
  });
  await Promise.all([scheduler.tick(), scheduler.tick()]);
  assert.equal(check.mock.callCount(), 1);
  assert.deepEqual(sent, ["rain-1"]);
  advance(59 * minute);
  await scheduler.tick();
  assert.equal(sent.length, 1);
  advance(minute);
  await scheduler.tick();
  assert.deepEqual(sent, ["rain-1", "rain-2"]);
  assert.equal(registry.find(sub)?.history[0].notice.key, "rain-2");
});

test("Une révision de début de vigilance reste silencieuse, une élévation au rouge est transmise", async (t) => {
  const { registry, advance } = setup(t);
  const levels: number[] = [];
  let level = 3;
  const scheduler = new Scheduler(
    registry,
    async (_, at) => report(at, warning(level, at)),
    async (_, __, ___, notice) => {
      levels.push(notice!.level!);
    },
  );
  await scheduler.tick();
  advance(5 * minute);
  await scheduler.tick();
  level = 4;
  advance(5 * minute);
  await scheduler.tick();
  await scheduler.tick();
  assert.deepEqual(levels, [3, 4]);
});

test("Changer de ville annule le calcul en cours et efface les doublons de la ville précédente", async (t) => {
  const { registry, sub } = setup(t);
  const cities: string[] = [];
  const scheduler = new Scheduler(
    registry,
    async (_, at) => report(at, rain),
    async (_, __, city) => {
      cities.push(city);
    },
  );
  await scheduler.tick();
  assert.equal(registry.register(sub, config({ lead: 30 })).history.length, 1);
  const pending = scheduler.tick();
  assert.equal(registry.register(sub, config({ place: other })).history.length, 0);
  await pending;
  assert.equal(registry.find(sub)?.check, undefined);
  await scheduler.tick();
  assert.deepEqual(cities, [place.name, other.name]);
  assert.equal(registry.find(sub)?.check?.at, now);
});

test("La suppression en cours de calcul ou d’envoi ne réinscrit jamais l’appareil", async (t) => {
  const { registry, sub } = setup(t);
  const push = t.mock.fn(async () => registry.remove(sub));
  const scheduler = new Scheduler(registry, async (_, at) => report(at, rain), push);
  const pending = scheduler.tick();
  registry.remove(sub);
  await pending;
  assert.equal(push.mock.callCount(), 0);
  registry.register(sub, config());
  await scheduler.tick();
  assert.equal(push.mock.callCount(), 1);
  assert.equal(registry.find(sub), undefined);
});

test("Enregistrer une nouvelle ville pendant le contrôle relance la dernière ville sans attendre le prochain cycle", async (t) => {
  const { registry, sub } = setup(t);
  const sent: string[] = [];
  const worker = new Scheduler(
    registry,
    async (_, at) => report(at, rain),
    async (_, __, city) => {
      sent.push(city);
    },
  );
  const pending = worker.tick();
  await worker.refresh(registry.register(sub, config({ place: other })), true);
  await pending;
  assert.deepEqual(sent, [other.name]);
});

test("Une réponse HTTP 410 retire uniquement l’abonnement expiré, une panne temporaire permet un nouvel essai", async (t) => {
  const { registry, sub } = setup(t);
  const active = subscription("https://web.push.apple.com/actif");
  registry.register(active, config());
  let outage = true;
  const scheduler = new Scheduler(
    registry,
    async (_, at) => report(at, rain),
    async (device) => {
      if (device.endpoint === sub.endpoint) throw { statusCode: 410 };
      if (outage) throw { statusCode: 503 };
    },
  );
  await scheduler.tick();
  assert.equal(registry.find(sub), undefined);
  assert.equal(registry.find(active)?.failed, now);
  assert.equal(registry.find(active)?.history.length, 0);
  outage = false;
  await scheduler.tick();
  assert.equal(registry.find(active)?.failed, undefined);
  assert.equal(registry.find(active)?.history.length, 1);
});

test("L’envoi de test est limité par appareil et ne consomme aucune alerte météo", async (t) => {
  const { registry, sub, advance } = setup(t);
  const push = t.mock.fn(async () => {});
  const scheduler = new Scheduler(registry, async (_, at) => report(at), push);
  await scheduler.test(sub);
  await assert.rejects(scheduler.test(sub), http(429));
  advance(30_000);
  await scheduler.test(sub);
  assert.equal(push.mock.callCount(), 2);
  assert.equal(registry.find(sub)?.history.length, 0);
});
