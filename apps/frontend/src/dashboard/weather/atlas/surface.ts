import { getGrid, type Field, type Band, type Grid, type Patch } from "./fields";

const models = {
  meteofrance_arome_france0025: "AROME",
  meteofrance_arome_france_hd_15min: "AROME HD",
  meteofrance_arpege_world025: "ARPÈGE",
  cams_europe: "CAMS Europe",
  cams_global: "CAMS Monde",
  ncep_gfs025: "GFS",
  ecmwf_ifs025: "IFS",
  ecmwf_ifs025_ensemble: "IFS ENS",
};
type Domain = keyof typeof models;
const france = new Set([
  "temperature_2m",
  "relative_humidity_2m",
  "pressure_msl",
  "wind_speed_10m",
  "wind_gusts_10m",
  "cloud_cover",
  "cloud_cover_low",
  "cloud_cover_mid",
  "cloud_cover_high",
  "cape",
  "shortwave_radiation",
]);

export function domains({ id, group }: Field): Domain[] {
  if (france.has(id)) return ["meteofrance_arome_france0025", "meteofrance_arpege_world025"];
  if (group === "Pollens" || id === "ammonia") return ["cams_europe"];
  if (id === "aerosol_optical_depth" || id === "uv_index") return ["cams_global"];
  if (group === "Air" && id !== "european_aqi") return ["cams_europe", "cams_global"];
  if (id === "visibility" || id === "freezing_level_height") return ["ncep_gfs025"];
  if (id === "soil_temperature_0cm" || id === "snow_depth") return ["ecmwf_ifs025"];
  if (id === "precipitation_probability") return ["ecmwf_ifs025_ensemble"];
  if (["precipitation", "snowfall", "rain"].includes(id)) return ["meteofrance_arome_france_hd_15min"];
  return [];
}

async function read(domain: Domain, id: string, signal: AbortSignal): Promise<Band> {
  const res = await fetch("/api/atlas/" + domain + "/" + id, { signal });
  if (!res.ok || !res.headers.has("X-Atlas-Grid")) throw Error("Grille " + models[domain] + " indisponible");
  const meta = JSON.parse(res.headers.get("X-Atlas-Grid")!);
  const { width, height, west, east, north, south, time } = meta;
  if (
    ![width, height].every(Number.isInteger) ||
    width < 2 ||
    height < 2 ||
    width * height > 5100000 ||
    typeof meta.northFirst !== "boolean" ||
    ![west, east, north, south, time].every(Number.isFinite) ||
    west < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90 ||
    !(west < east && south < north)
  )
    throw Error("Grille invalide");
  const data = new Float32Array(await res.arrayBuffer());
  if (data.length !== width * height) throw Error("Grille incomplète");
  const factor = id === "wind_gusts_10m" ? 3.6 : id === "visibility" ? 0.001 : id === "snow_depth" ? 100 : 1;
  if (factor !== 1) for (let i = 0; i < data.length; i++) data[i] *= factor;
  return { ...meta, model: models[domain], data };
}

async function native(domain: Domain, field: Field, signal: AbortSignal) {
  // Conversions du modèle Météo-France, https://open-meteo.com/en/docs/meteofrance-api
  if (field.id === "snowfall") {
    const snow = await read(domain, "snowfall_water_equivalent", signal);
    for (let i = 0; i < snow.data.length; i++) snow.data[i] *= 0.7;
    return snow;
  }
  const rain = field.id === "rain";
  if (!rain && field.id !== "wind_speed_10m")
    return read(domain, field.id === "soil_temperature_0cm" ? "surface_temperature" : field.id, signal);
  const [u, v] = await Promise.all([
    read(domain, rain ? "precipitation" : "wind_u_component_10m", signal),
    read(domain, rain ? "snowfall_water_equivalent" : "wind_v_component_10m", signal),
  ]);
  if (
    u.time !== v.time ||
    u.width !== v.width ||
    u.height !== v.height ||
    u.northFirst !== v.northFirst ||
    u.south !== v.south ||
    u.north !== v.north ||
    u.west !== v.west ||
    u.east !== v.east
  )
    throw Error("Grilles de modèle désynchronisées");
  if (rain) {
    for (let i = 0; i < u.data.length; i++) u.data[i] = Math.max(0, u.data[i] - v.data[i]);
    return u;
  }
  return { ...u, v: v.data };
}

// La couverture et la priorité des modèles sont des propriétés de la variable.
// Ni l'emprise de la caméra ni le niveau des tuiles n'entrent dans la requête.
export async function surface(field: Field, lat: number, lon: number, signal: AbortSignal): Promise<Grid> {
  signal.throwIfAborted();
  const sources = domains(field);
  if (sources.length) {
    // Garder du temps pour les requêtes régionales (12 s) dans le délai global de 45 s.
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const results = await Promise.allSettled(sources.map((domain) => native(domain, field, deadline)));
    signal.throwIfAborted();
    // L'ordre des modèles prime sur leur ordre d'arrivée. Garder les vrais
    // zéros, mais ignorer un domaine sans aucune cellule exploitable.
    const bands: Band[] = [];
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const { data, v } = result.value;
      if (data.some((n, i) => Number.isFinite(n) && (!v || Number.isFinite(v[i])))) bands.push(result.value);
    }
    if (bands.length) return { bands, time: bands[0].time };
  }
  // Sans domaine natif valide, le type « patches » signale explicitement
  // l'estimation régionale. Les paliers sont fixes autour de la ville.
  // Les pollens et l'air s'arrêtent au niveau 10. Les UV sont aussi
  // disponibles dans le groupe Ciel de l'API météo.
  const air = field.group === "Air" || field.group === "Pollens";
  const levels = air ? [10, 9, 7, 5] : [13, 11, 9, 7, 5];
  const results = await Promise.allSettled(levels.map((level) => getGrid(field, lat, lon, level)));
  signal.throwIfAborted();
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
  const time = ok[0].time;
  const patches: Patch[] = ok.filter((p) => p.time === time);
  return { patches, time };
}
