import test from "node:test";
import assert from "node:assert/strict";
import { watchSession } from "../src/dashboard/session.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
const portal = "/oauth2/sign_in?rd=%2F%3Fmode%3Dstation%26test%3D1";
const logout = "/oauth2/sign_out?rd=%2F";

function browser(t, ...responses) {
  const calls = [],
    exits = [],
    redirects = [],
    messages = [],
    channels = [];
  const storage = new Map();
  const original = { window: globalThis.window, document: globalThis.document };
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = Object.assign(new EventTarget(), {
    location: {
      protocol: "https:",
      pathname: "/",
      search: "?mode=station&test=1",
      hash: "#ignore",
      replace: (url) => redirects.push(url),
    },
    setTimeout,
    clearTimeout,
    sessionStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    BroadcastChannel: class {
      constructor() {
        channels.push(this);
      }
      postMessage(data) {
        messages.push(data);
      }
      close() {
        this.closed = true;
      }
    },
    fetch: async (url, options) => {
      calls.push({ url, ...options });
      const next = responses.shift() ?? 202;
      if (next instanceof Error) throw next;
      return typeof next === "number" ? { status: next } : next;
    },
  });
  t.after(() => {
    for (const [key, value] of Object.entries(original))
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
  });
  return {
    calls,
    exits,
    redirects,
    messages,
    channels,
    storage,
    start: () =>
      watchSession(
        (exit) => exits.push(exit),
        (url) => messages.push({ ended: url }),
      ),
    tick: async (ms) => {
      t.mock.timers.tick(ms);
      await flush();
    },
    visibility: (hidden) => {
      document.hidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

test("La session reste active dix minutes entre deux contrôles visibles, même sans autre HTTP", async (t) => {
  const b = browser(t);
  const watcher = b.start();
  window.dispatchEvent(new Event("pageshow"));
  watcher.lost();
  await flush();
  assert.equal(b.calls.length, 1);
  const { signal, ...request } = b.calls[0];
  assert.deepEqual(request, {
    url: "/oauth2/auth",
    method: "GET",
    mode: "same-origin",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "manual",
  });
  assert.equal(signal.aborted, false);
  await b.tick(599_999);
  assert.equal(b.calls.length, 1);
  await b.tick(1);
  assert.equal(b.exits.length, 2);
  b.visibility(true);
  watcher.lost();
  window.dispatchEvent(new Event("online"));
  await b.tick(3_600_000);
  assert.equal(b.calls.length, 2);
  b.visibility(false);
  await flush();
  window.dispatchEvent(new Event("pageshow"));
  await flush();
  window.dispatchEvent(new Event("online"));
  await flush();
  assert.equal(b.exits.length, 5);
  watcher.close();
  await b.tick(600_000);
  assert.equal(b.calls.length, 5);
});

test("Une perte du flux déclenche une sonde, les erreurs rapprochées restent groupées", async (t) => {
  const b = browser(t);
  const watcher = b.start();
  await flush();
  watcher.lost();
  await flush();
  watcher.lost();
  await b.tick(1000);
  watcher.lost();
  await b.tick(28_999);
  assert.equal(b.calls.length, 2);
  await b.tick(1);
  assert.equal(b.exits.length, 3);
  watcher.lost();
  await b.tick(29_999);
  assert.equal(b.calls.length, 3);
  await b.tick(1);
  assert.equal(b.exits.length, 4);
});

test("Une panne ou une redirection du proxy ne ferme pas la session", async (t) => {
  const b = browser(t, 202, 503, new Error("Hors ligne"), { redirected: true, status: 401 }, 202);
  const watcher = b.start();
  await flush();
  watcher.lost();
  await flush();
  for (let i = 0; i < 3; i++) await b.tick(30_000);
  assert.equal(b.calls.length, 5);
  assert.equal(b.exits.length, 2);
  assert.deepEqual(b.redirects, []);
});

test("Une sonde expirée ou arrêtée ignore les réponses tardives", async (t) => {
  const slow = Promise.withResolvers();
  const stopped = Promise.withResolvers();
  const b = browser(t, slow.promise, stopped.promise);
  const watcher = b.start();
  await b.tick(12_000);
  assert.equal(b.calls[0].signal.aborted, true);
  slow.resolve({ status: 401 });
  await flush();
  await b.tick(30_000);
  watcher.close();
  assert.equal(b.calls[1].signal.aborted, true);
  stopped.resolve({ status: 202 });
  await flush();
  assert.deepEqual(b.redirects, []);
  assert.deepEqual(b.exits, []);
});

test("Une session refusée ouvre le portail une seule fois et conserve le mode station", async (t) => {
  const b = browser(t, 401, 403, 202, 403);
  const watcher = b.start();
  await flush();
  watcher.lost();
  window.dispatchEvent(new Event("pageshow"));
  // Retour du portail sans cookie valide. Un lien reste disponible, sans boucle.
  b.start();
  await flush();
  assert.deepEqual(b.redirects, [portal]);
  assert.deepEqual(b.messages, [{ ended: portal }, { ended: portal }]);
  const renewed = b.start();
  await flush();
  renewed.lost();
  await flush();
  assert.deepEqual(b.redirects, [portal, portal]);
});

test("La déconnexion avertit les autres onglets sans transmettre de données de session", async (t) => {
  const b = browser(t);
  b.start();
  b.start();
  await flush();
  b.exits[0]();
  b.exits[0]();
  assert.deepEqual(b.redirects, [logout]);
  assert.deepEqual(b.messages, ["sign-out", { ended: logout }]);
  assert.equal(b.storage.size, 0);
  assert.ok(b.channels[0].closed);
  b.channels[1].onmessage({ data: "autre" });
  assert.equal(b.redirects.length, 1);
  b.channels[1].onmessage({ data: "sign-out" });
  assert.deepEqual(b.redirects, [logout, portal]);
  assert.ok(b.channels[1].closed);
  await b.tick(600_000);
  assert.equal(b.calls.length, 2);
});

test("Sans BroadcastChannel, le signal temporaire est supprimé et le retour reste local", async (t) => {
  const b = browser(t);
  window.BroadcastChannel = undefined;
  const changes = [];
  window.localStorage = {
    setItem: (key, value) => changes.push([key, value]),
    removeItem: (key) => changes.push([key]),
  };
  window.location.pathname = "//example.test/";
  b.start();
  b.start();
  await flush();
  b.exits[0]();
  const [[key, newValue]] = changes;
  assert.deepEqual(changes, [[key, "sign-out"], [key]]);
  window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
  assert.deepEqual(b.redirects, [logout, "/oauth2/sign_in?rd=%2F"]);
});

test("Sans HTTPS ou sans proxy, aucune déconnexion ni contrôle récurrent", async (t) => {
  const b = browser(t, 404, 200);
  window.location.protocol = "http:";
  assert.equal(b.start(), undefined);
  window.location.protocol = "https:";
  b.start();
  b.start();
  await flush();
  await b.tick(600_000);
  window.dispatchEvent(new Event("online"));
  await flush();
  assert.equal(b.calls.length, 2);
  assert.deepEqual(b.exits, []);
  assert.deepEqual(b.redirects, []);
});
