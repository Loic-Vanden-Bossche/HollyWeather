import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultAlerts } from "@hollyweather/shared";
import { createVigilance } from "../alerts/vigilance";

const place = { name: "Conflans-Sainte-Honorine", lat: 49.00158, lon: 2.09694, country: "France" };
const settings = { ...defaultAlerts, place };
const start = Date.parse("2026-12-25T15:00:00Z");
const hour = 3600_000;
const time = (h: number) => new Date(start + h * hour).toISOString();
const dep = { code: "78", nom: "Yvelines" };
function hazard(id: number, ...spans: [number, number, number][]) {
  return {
    phenomenon_id: String(id),
    phenomenon_max_color_id: Math.max(...spans.map((s) => s[2])),
    timelaps_items: spans.map(([from, to, color_id]) => ({
      begin_time: time(from),
      end_time: time(to),
      color_id,
    })),
  };
}
function zone(domain_id: string, ...phenomenon_items: ReturnType<typeof hazard>[]) {
  return {
    domain_id,
    phenomenon_items,
    max_color_id: Math.max(...phenomenon_items.map((p) => p.phenomenon_max_color_id)),
  };
}
function period(from: number, to: number, ...domain_ids: ReturnType<typeof zone>[]) {
  return {
    begin_validity_time: time(from),
    end_validity_time: time(to),
    timelaps: { domain_ids },
  };
}
function bulletin(issued: number, ...periods: ReturnType<typeof period>[]) {
  return { product: { type_cdp: "cdp_carte_externe", domain_id: "FRA", update_time: time(issued), periods } };
}

// Les heures des jeux d'essai sont en UTC. L'heure 8 correspond à minuit à Paris.
function fixture(data: unknown, department: typeof dep | null = dep) {
  const calls: string[] = [];
  const files = new Map<string, unknown>([["150000", data]]);
  const check = createVigilance(async (input) => {
    const url = new URL(String(input));
    calls.push(url.href);
    if (url.hostname === "geo.api.gouv.fr") {
      assert.equal(url.searchParams.get("lat"), String(place.lat));
      assert.equal(url.searchParams.get("lon"), String(place.lon));
      return Response.json(department ? [{ departement: department }] : []);
    }
    assert.equal(url.hostname, "files.data.gouv.fr");
    const folder = "/meteofrance/data/vigilance/metropole/2026/12/25/";
    if (url.pathname === folder)
      return new Response(
        [...files.keys()]
          .reverse()
          .map((key) => `<a href="${folder}${key}/">${key}</a>`)
          .join(""),
      );
    const file = files.get(url.pathname.split("/").at(-2) ?? "");
    if (file && url.pathname.endsWith("/CDP_CARTE_EXTERNE.json")) return Response.json(file);
    return new Response(null, { status: 404 });
  });
  return { check, calls, files };
}

test("La carte nationale est partagée et filtrée par département, créneau et seuil", async () => {
  const { check, calls } = fixture(
    bulletin(
      0,
      period(
        0,
        8,
        zone("FRA", hazard(3, [0, 8, 4])),
        zone("75", hazard(3, [0, 8, 4])),
        zone("78", hazard(3, [0, 1, 4], [1, 8, 1]), hazard(1, [0, 8, 2])),
      ),
      period(8, 32, zone("78", hazard(1, [8, 11, 2], [11, 32, 1]))),
    ),
  );
  const now = start + hour;
  const yellow = { ...settings, level: 2 };
  const [normal, all] = await Promise.all([check(settings, now), check(yellow, now)]);
  assert.deepEqual(normal, []);
  assert.equal(all?.length, 1);
  const notice = all![0];
  assert.equal(notice.title, "Vigilance jaune · Vent");
  assert.equal(notice.url, "https://vigilance.meteofrance.fr/fr/yvelines");
  assert.match(notice.body, /Yvelines \(78\).*26\/12 03:00.*Météo-France du 25\/12 16:00/);
  assert.equal(notice.expires, start + 11 * hour);
  assert.equal(notice.level, 2);
  assert.equal(calls.length, 3);
  await check(yellow, now + 60_000);
  assert.equal(calls.length, 3);
  await check(yellow, now + 300_000);
  assert.equal(calls.length, 4);
  assert.deepEqual(await check(yellow, start + 11 * hour), []);
});

test("Le pic orange garde ses heures exactes et une aggravation n'est pas dédupliquée", async () => {
  const { check, files } = fixture(
    bulletin(0, period(0, 8, zone("78", hazard(3, [0, 2, 2], [2, 6, 3], [6, 8, 2])))),
  );
  const first = (await check(settings, start + hour))![0];
  assert.match(first.body, /Du 25\/12 18:00 au 25\/12 22:00/);
  assert.equal(first.expires, start + 6 * hour);
  assert.equal(first.key, "vigilance:78:3:3:" + (start + 2 * hour));
  files.set("180000", bulletin(3, period(3, 8, zone("78", hazard(3, [3, 7, 3])))));
  const updated = (await check(settings, start + 3 * hour))![0];
  assert.equal(updated.key, first.key);
  assert.equal(updated.expires, start + 7 * hour);
  files.set("190000", bulletin(4, period(4, 8, zone("78", hazard(3, [4, 7, 4])))));
  const red = (await check(settings, start + 4 * hour))![0];
  assert.equal(red.level, 4);
  assert.notEqual(red.key, updated.key);
});

test("À minuit UTC, le J+1 de la veille reste valable même si un dossier ne contient que du texte", async () => {
  const { check, files } = fixture(
    bulletin(
      0,
      period(0, 8, zone("78", hazard(1, [0, 8, 1]))),
      period(8, 32, zone("78", hazard(5, [8, 10, 1], [10, 14, 3], [14, 32, 1]))),
    ),
  );
  files.set("150200", null);
  const notices = await check(settings, start + 9 * hour);
  assert.equal(notices?.length, 1);
  assert.equal(notices![0].title, "Vigilance orange · Neige-verglas");
  assert.match(notices![0].body, /26\/12 02:00 au 26\/12 06:00/);
});

test("Les crues sans chronologie et les domaines littoraux sont distingués", async () => {
  const floods = { phenomenon_id: "4", phenomenon_max_color_id: 3, timelaps_items: [] };
  const { check } = fixture(
    bulletin(
      0,
      period(
        0,
        8,
        zone("2B", floods),
        zone("2B10", hazard(9, [0, 5, 4])),
        zone("2A10", hazard(9, [0, 7, 4])),
      ),
    ),
    { code: "2B", nom: "Haute-Corse" },
  );
  const notices = await check(settings, start + hour);
  assert.equal(notices?.length, 2);
  assert.match(notices![0].body, /Littoral · Haute-Corse/);
  assert.equal(notices![0].url, "https://vigilance.meteofrance.fr/fr/haute-corse");
  assert.equal(notices![1].title, "Vigilance orange · Crues");
  assert.match(notices![1].body, /25\/12 · horaires non précisés/);
});

test("Une zone hors couverture est distincte d'une carte verte", async () => {
  const { check, calls } = fixture(null, null);
  assert.equal(await check({ ...settings, place: { ...place, country: "Belgique" } }, start), null);
  assert.equal(await check({ ...settings, place: { ...place, lat: -21, lon: 55 } }, start), null);
  assert.equal(calls.length, 0);
  assert.equal(await check(settings, start), null);
  assert.equal(calls.length, 1);
  const green = fixture(bulletin(0, period(0, 8, zone("78", hazard(3, [0, 8, 1])))));
  assert.deepEqual(await green.check(settings, start), []);
});

test("Une publication partielle est relue au prochain contrôle, sans boucle de requêtes", async () => {
  const { check, files, calls } = fixture(bulletin(0, period(0, 8)));
  await assert.rejects(check(settings, start));
  files.set("150000", bulletin(0, period(0, 8, zone("78", hazard(3, [0, 5, 3])))));
  await assert.rejects(check(settings, start + 60_000));
  assert.equal(calls.length, 3);
  const notices = await check(settings, start + 300_000);
  assert.equal(notices?.[0].title, "Vigilance orange · Orages");
  assert.equal(calls.length, 5);
});

test("Une panne, une carte obsolète ou un département absent ne valent jamais un feu vert", async () => {
  const unavailable = createVigilance(async () => new Response(null, { status: 503 }));
  await assert.rejects(unavailable(settings, start));
  for (const data of [
    bulletin(-18, period(0, 8, zone("78", hazard(3, [0, 8, 1])))),
    bulletin(0, period(0, 8, zone("75", hazard(3, [0, 8, 1])))),
    bulletin(0, period(0, 8, zone("78", hazard(3, [0, 8, 7])))),
    bulletin(
      0,
      period(0, 8, zone("78", { phenomenon_id: "3", phenomenon_max_color_id: 3, timelaps_items: [] })),
    ),
    bulletin(0, period(8, 32, zone("78", hazard(3, [8, 32, 1])))),
    null,
  ])
    await assert.rejects(fixture(data).check(settings, start + hour));
});
