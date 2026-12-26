import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { activate, api, ExpiredSubscription } from "../src/dashboard/alerts/browser.ts";

test("Une réactivation remplace l’adresse expirée, une mise à jour conserve l’abonnement valide", async (t) => {
  const original = globalThis.Notification;
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => {
    if (original) globalThis.Notification = original;
    else delete globalThis.Notification;
    if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator);
    else delete globalThis.navigator;
  });
  let stale = true;
  const calls = [];
  const pushManager = {
    getSubscription: async () => ({
      endpoint: "existing",
      unsubscribe: async () => {
        calls.push("unsubscribe");
        return true;
      },
    }),
    subscribe: async () => {
      calls.push("subscribe");
      return { endpoint: "new" };
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { serviceWorker: { getRegistration: async () => ({ active: true, pushManager }) } },
  });
  globalThis.Notification = { requestPermission: async () => "granted" };
  t.mock.method(globalThis, "fetch", async (url, req) => {
    if (url.endsWith("/test")) return new Response(null, { status: 410 });
    if (url.endsWith("/state")) return Response.json({ active: !stale });
    calls.push(JSON.parse(req.body).subscription.endpoint);
    return Response.json({ active: true });
  });
  await assert.rejects(api("/test", {}), ExpiredSubscription);
  await activate("AA", {});
  stale = false;
  await activate("AA", {});
  assert.deepEqual(calls, ["unsubscribe", "subscribe", "new", "existing"]);
});

const file = (name) => readFileSync(new URL("../public/" + name, import.meta.url));
function worker(windows = []) {
  const handlers = {};
  const actions = [];
  const self = {
    addEventListener: (name, fn) => {
      handlers[name] = fn;
    },
    registration: { showNotification: (title, details) => actions.push({ title, details }) },
    location: { origin: "https://example.test" },
    clients: {
      matchAll: async () => windows,
      openWindow: (url) => actions.push(url),
    },
  };
  runInNewContext(file("sw.js").toString(), { self, URL });
  async function fire(name, data) {
    let result;
    handlers[name]({
      ...data,
      waitUntil: (p) => {
        result = p;
      },
    });
    await result;
    return actions;
  }
  return fire;
}
test("Le manifeste autonome fournit les icônes normales et maskable aux dimensions déclarées", () => {
  const app = JSON.parse(file("manifest.webmanifest").toString());
  assert.equal(app.start_url, "/");
  assert.equal(app.display, "standalone");
  assert.ok(app.icons.some((i) => i.purpose === "maskable"));
  assert.ok(app.icons.some((i) => i.purpose === "any" && i.sizes === "512x512"));
  for (const i of [...app.icons, ...app.shortcuts.flatMap((s) => s.icons)]) {
    const b = file(i.src.slice(1));
    assert.equal(b.readUInt32BE(16) + "x" + b.readUInt32BE(20), i.sizes);
  }
});
test("Le worker ne répond jamais aux requêtes privées, à OAuth ou aux origines tierces", async () => {
  const fire = worker();
  for (const url of [
    "https://example.test/api/status",
    "https://example.test/oauth2/sign_in",
    "https://other.test/",
    "https://example.test/api/alerts",
  ]) {
    await fire("fetch", {
      request: { method: "GET", mode: "navigate", url },
      respondWith: () => assert.fail(),
    });
  }
});
test("Une pluie ouvre le radar du lieu surveillé, sans détourner le plein écran de la station", async () => {
  const fire = worker([{ url: "https://example.test/?mode=station", focus: () => assert.fail() }]);
  const [notification] = await fire("push", {
    data: { json: () => ({ title: "Pluie", kind: "rain", tag: "r", body: "Dans 15 min" }) },
  });
  assert.equal(notification.details.actions[0].action, "radar");
  const actions = await fire("notificationclick", { notification: { close() {} }, action: "radar" });
  assert.equal(actions[1], "https://example.test/?radar=1&monitored=1");
});
test("Un avis périmé n'est pas présenté comme actuel, un clic ouvre le suivi dans la fenêtre existante", async () => {
  let url;
  const fire = worker([
    { url: "https://example.test/", focus: async () => {}, navigate: async (path) => (url = path) },
  ]);
  const [notification] = await fire("push", {
    data: { json: () => ({ expires: 1, title: "Alerte", body: "En cours" }) },
  });
  assert.match(notification.details.body, /retard/);
  await fire("notificationclick", { notification: { close() {} } });
  assert.equal(url, "https://example.test/?alerts=1&history=1");
});
