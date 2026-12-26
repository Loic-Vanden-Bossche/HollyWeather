import type { AlertPlace, AlertSettings, WeatherNotice } from "@hollyweather/shared";

// Carte départementale publique de Météo-France, produit CDP_CARTE_EXTERNE.
// https://www.data.gouv.fr/datasets/vigilance-meteorologique
const archive = "https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/";
const minute = 60_000;
const day = 24 * 60 * minute;
const paris = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const hazards = [
  "",
  "Vent",
  "Pluie-inondation",
  "Orages",
  "Crues",
  "Neige-verglas",
  "Canicule",
  "Grand froid",
  "Avalanches",
  "Vagues-submersion",
];
const colors = ["", "verte", "jaune", "orange", "rouge"];
type Department = { code: string; nom: string };
type Slot = { hazard: number; level: number; start: number; end: number; undated: boolean };
type Episode = { start: number; end: number; prefix: string };
type Data = Record<string, unknown>;

function check(test: unknown): asserts test {
  if (!test) throw Error("Données de vigilance incomplètes ou périmées");
}
function object(value: unknown): Data {
  check(value && typeof value === "object" && !Array.isArray(value));
  return value as Data;
}
function rows(value: unknown) {
  check(Array.isArray(value));
  return value.map(object);
}
function timestamp(value: unknown) {
  check(typeof value === "string" && /(?:Z|\+00:00)$/.test(value));
  const time = Date.parse(value);
  check(Number.isFinite(time));
  return time;
}
function number(value: unknown, max: number) {
  check((typeof value === "string" || typeof value === "number") && /^[1-9]$/.test(String(value)));
  const n = Number(value);
  check(n <= max);
  return n;
}

function details(department: Department) {
  // La petite couronne partage le bulletin de Paris.
  const names: Record<string, string> = {
    "83": "rivage-var",
    "90": "terr-de-belfort",
    "92": "paris",
    "93": "paris",
    "94": "paris",
  };
  const slug =
    names[department.code] ??
    department.nom
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, "-");
  return "https://vigilance.meteofrance.fr/fr/" + slug;
}

function timeline(product: Data, code: string, now: number) {
  const issued = timestamp(product.update_time);
  // Deux diffusions planifiées à 6 h et 16 h à Paris. L'intervalle de nuit
  // peut durer 15 h au changement d'heure. Refuser une ancienne archive.
  check(issued <= now + 5 * minute && now - issued < 16 * 60 * minute);
  check(product.domain_id === "FRA" && product.type_cdp === "cdp_carte_externe");
  let valid = false;
  const slots: Slot[] = [];
  for (const period of rows(product.periods)) {
    const start = timestamp(period.begin_validity_time);
    const end = timestamp(period.end_validity_time);
    check(end > start && end - start <= 25 * 60 * minute);
    if (end <= now) continue;
    if (start <= now) valid = true;
    const areas = rows(object(period.timelaps).domain_ids);
    // dd = département, dd10 = son littoral. Ne jamais utiliser le maximum national.
    check(areas.some((area) => area.domain_id === code));
    for (const area of areas) {
      if (area.domain_id !== code && area.domain_id !== code + "10") continue;
      const phenomena = rows(area.phenomenon_items);
      check(phenomena.length);
      let areaMax = 1;
      for (const item of phenomena) {
        const hazard = number(item.phenomenon_id, 9);
        const max = number(item.phenomenon_max_color_id, 4);
        areaMax = Math.max(areaMax, max);
        const spans = rows(item.timelaps_items);
        // Météo-France ne précise pas les créneaux des crues. Leur couleur
        // est annoncée pour toute l'échéance, sans inventer d'heure de début.
        if (!spans.length && hazard === 4) {
          if (max > 1) slots.push({ hazard, start, end, level: max, undated: true });
          continue;
        }
        let highest = 1;
        for (const span of spans) {
          const level = number(span.color_id, 4);
          const from = Math.max(start, timestamp(span.begin_time));
          const until = Math.min(end, timestamp(span.end_time));
          check(until > from);
          highest = Math.max(highest, level);
          if (level > 1 && until > now)
            slots.push({ hazard, start: from, end: until, level, undated: false });
        }
        check(highest === max);
      }
      check(number(area.max_color_id, 4) === areaMax);
    }
  }
  check(valid);
  return { issued, slots };
}

// Conserver le créneau exact du niveau le plus fort de chaque épisode continu,
// même lorsqu'il se prolonge après minuit dans le bloc J+1.
function peaks(slots: Slot[]) {
  const ordered = slots.sort((a, b) => a.hazard - b.hazard || a.start - b.start);
  const merged: Slot[] = [];
  for (const slot of ordered) {
    const last = merged.at(-1);
    if (last && last.hazard === slot.hazard && last.level === slot.level && slot.start <= last.end)
      last.end = Math.max(last.end, slot.end);
    else merged.push(slot);
  }
  const result: Slot[] = [];
  let previous: Slot | undefined;
  for (const slot of merged) {
    if (!previous || previous.hazard !== slot.hazard || previous.end < slot.start) result.push(slot);
    else if (result[result.length - 1].level < slot.level) result[result.length - 1] = slot;
    previous = slot;
  }
  return result.sort((a, b) => b.level - a.level || a.start - b.start);
}

export function createVigilance(request: typeof fetch) {
  const places = new Map<string, { until: number; result: Promise<Department | null> }>();
  const missing = new Map<string, number>();
  const episodes: Episode[] = [];
  let current: { at: number; result: Promise<Data> } | undefined;
  let edition: { url: string; product: Data } | undefined;

  async function get(url: string, allowMissing = false) {
    const response = await request(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) {
      await response.body?.cancel();
      if (allowMissing && response.status === 404) return null;
      throw Error("Source de vigilance indisponible");
    }
    return response;
  }
  async function locate(lat: number, lon: number) {
    const response = await get(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=departement`);
    const communes = rows(await response!.json());
    if (!communes.length) return null;
    const { code, nom } = object(communes[0].departement);
    check(typeof code === "string" && typeof nom === "string" && nom);
    check(communes.every((item) => object(item.departement).code === code));
    return /^(?:\d{2}|2[AB])$/.test(code) ? { code, nom } : null;
  }
  function department({ lat, lon, country }: AlertPlace, now: number) {
    if (
      lat < 41 ||
      lat > 51.3 ||
      lon < -5.5 ||
      lon > 10 ||
      (country && !/^(?:France|FR|FRA)$/i.test(country))
    )
      return null;
    const key = lat + "," + lon;
    const cached = places.get(key);
    if (cached && cached.until > now) return cached.result;
    const result = locate(lat, lon).catch((error) => {
      places.delete(key);
      throw error;
    });
    const oldest = places.keys().next().value;
    if (oldest && places.size >= 128) places.delete(oldest);
    places.set(key, { until: now + 7 * day, result });
    return result;
  }
  async function latest(now: number) {
    for (const [url, until] of missing) if (until <= now) missing.delete(url);
    let attempts = 0;
    // L'index et ses dossiers HHMMSS sont en UTC. Avant la première mise
    // à jour du jour, le J+1 du dernier bulletin de la veille reste valable.
    for (const date of [now, now - day]) {
      const iso = new Date(date).toISOString().slice(0, 10);
      const base = archive + iso.replaceAll("-", "/") + "/";
      const page = await get(base, true);
      if (!page) continue;
      const links = (await page.text()).matchAll(/href=["'](?:[^"']*\/)?(\d{6})\/["']/g);
      // Les bulletins de suivi intermédiaires peuvent ne contenir que du
      // texte. Remonter aux dossiers contenant effectivement une carte.
      for (const time of Array.from(links, (match) => match[1])
        .sort()
        .reverse()) {
        const url = base + time + "/CDP_CARTE_EXTERNE.json";
        if (edition?.url === url) return edition.product;
        if (missing.has(url)) continue;
        if (++attempts > 10) throw Error("Carte de vigilance introuvable");
        const response = await get(url, true);
        if (!response) {
          const created = Date.parse(iso + "T" + time.replace(/(..)(..)(..)/, "$1:$2:$3Z"));
          if (now - created > 10 * minute) missing.set(url, now + 60 * minute);
          continue;
        }
        const product = object(object(await response.json()).product);
        edition = { url, product };
        return product;
      }
    }
    throw Error("Aucune carte de vigilance disponible");
  }

  return async function vigilance(settings: AlertSettings, now: number): Promise<WeatherNotice[] | null> {
    const dep = await department(settings.place, now);
    if (!dep) return null;
    // Tous les lieux partagent un seul index national et une seule lecture par édition.
    if (!current || now < current.at || now - current.at >= 4 * minute)
      current = { at: now, result: latest(now) };
    const product = await current.result;
    let data: ReturnType<typeof timeline>;
    try {
      data = timeline(product, dep.code, now);
    } catch (error) {
      // Une carte publiée partiellement doit être relue au prochain contrôle,
      // même si le nom du dossier de l'édition n'a pas changé.
      if (edition?.product === product) edition = undefined;
      throw error;
    }
    const { issued, slots } = data;
    for (let i = episodes.length - 1; i >= 0; i--) {
      if (episodes[i].end < now) episodes.splice(i, 1);
    }
    return peaks(slots)
      .filter((slot) => slot.level >= settings.level)
      .map((slot) => {
        const prefix = `vigilance:${dep.code}:${slot.hazard}:${slot.level}`;
        const prior = episodes.find((e) => e.prefix === prefix && e.end >= slot.start && e.start <= slot.end);
        if (prior) prior.end = slot.end;
        else episodes.push({ prefix, start: slot.start, end: slot.end });
        const place = (slot.hazard === 9 ? "Littoral · " : "") + dep.nom + " (" + dep.code + ")";
        const days = new Set([paris.format(slot.start).slice(0, 5), paris.format(slot.end - 1).slice(0, 5)]);
        const window = slot.undated
          ? [...days].join(" et ") + " · horaires non précisés"
          : slot.start <= now
            ? "En cours jusqu’au " + paris.format(slot.end)
            : "Du " + paris.format(slot.start) + " au " + paris.format(slot.end);
        return {
          kind: "vigilance" as const,
          key: prefix + ":" + (prior?.start ?? slot.start),
          title: `Vigilance ${colors[slot.level]} · ${hazards[slot.hazard]}`,
          body: `${place} · ${window}. Bulletin Météo-France du ${paris.format(issued)}.`,
          expires: slot.end,
          level: slot.level,
          url: details(dep),
        };
      });
  };
}

export const vigilance = createVigilance(fetch);
