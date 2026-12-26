import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { LruBlockCache, OmDataType, OmHttpBackendPool, type OmFileReader } from "@openmeteo/file-reader";
import { endianness } from "node:os";
import { finished } from "node:stream/promises";
import { createGzip } from "node:zlib";

// https://github.com/open-meteo/open-data — un fichier spatial OM par échéance.
const origin = "https://openmeteo.s3.amazonaws.com/data_spatial/";
const hd = "meteofrance_arome_france_hd_15min";
const ttl = 15 * 60_000;
const byteLimit = 12 * 1024 * 1024;
type Shape = { width: number; height: number; step: number };
const global025 = { width: 1440, height: 721, step: 0.25 };
const models = new Map<string, Shape>([
  ["meteofrance_arome_france0025", { width: 1121, height: 717, step: 0.025 }],
  ["meteofrance_arpege_world025", global025],
  ["cams_global", { width: 900, height: 451, step: 0.4 }],
  ["cams_europe", { width: 700, height: 420, step: 0.1 }],
  ["ncep_gfs025", global025],
  ["ecmwf_ifs025", global025],
  ["ecmwf_ifs025_ensemble", global025],
  [hd, { width: 2801, height: 1791, step: 0.01 }],
]);
const accumulations = new Set(["precipitation", "snowfall_water_equivalent"]);
const fields = new Set([
  ...accumulations,
  ...`temperature_2m apparent_temperature relative_humidity_2m dew_point_2m pressure_msl surface_pressure
  wind_speed_10m wind_gusts_10m wind_u_component_10m wind_v_component_10m rain showers snowfall
  precipitation_probability snow_depth freezing_level_height cape cloud_cover cloud_cover_low cloud_cover_mid
  cloud_cover_high visibility uv_index shortwave_radiation direct_radiation surface_temperature
  soil_temperature_0cm soil_temperature_6cm soil_temperature_18cm soil_temperature_54cm soil_moisture_0_to_1cm
  soil_moisture_3_to_9cm soil_moisture_27_to_81cm evapotranspiration european_aqi pm2_5 pm10 ozone
  nitrogen_dioxide sulphur_dioxide carbon_monoxide dust aerosol_optical_depth ammonia alder_pollen
  birch_pollen grass_pollen mugwort_pollen olive_pollen ragweed_pollen`.split(/\s+/),
]);

type Metadata = {
  width: number;
  height: number;
  south: number;
  west: number;
  north: number;
  east: number;
  northFirst: boolean;
  time: number;
};
type Grid = { meta: Metadata; bytes: Buffer; expires: number };
type Manifest = {
  reference_time: string;
  valid_times: string[];
  variables: string[];
  completed: boolean;
  crs_wkt: string;
};

function iso(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::00)?Z$/.test(value) || !Number.isFinite(Date.parse(value)))
    throw Error("Échéance invalide");
  return Date.parse(value);
}

function parseRun(run: Manifest, shape: Shape) {
  if (
    run.completed !== true ||
    !Array.isArray(run.valid_times) ||
    !run.valid_times.length ||
    !Array.isArray(run.variables)
  )
    throw Error("Modèle incomplet");
  const { width, height, step } = shape;
  const wkt = run.crs_wkt.replace(/\s/g, "");
  const bbox = /BBOX\[([\d.,-]+)\]/.exec(wkt)?.[1].split(",").map(Number);
  if (
    !wkt.startsWith('GEOGCRS["WGS84"') ||
    !wkt.includes('AXIS["latitude",north],AXIS["longitude",east]') ||
    !bbox ||
    bbox.length !== 4 ||
    !bbox.every(Number.isFinite)
  )
    throw Error("Projection incompatible");
  // Les extrêmes de BBOX sont les centres des cellules extrêmes. CAMS Europe
  // est livré dans le sens nord-sud. Conserver l'ordre des valeurs d'origine.
  const [first, west, last, east] = bbox;
  const north = Math.max(first, last),
    south = Math.min(first, last);
  if (
    south < -90 ||
    north > 90 ||
    west < -180 ||
    east > 180 ||
    Math.abs(east - west - (width - 1) * step) > 0.0001 ||
    Math.abs(north - south - (height - 1) * step) > 0.0001
  )
    throw Error("Emprise incompatible");
  const reference = new Date(iso(run.reference_time)).toISOString();
  const directory =
    reference.slice(0, 10).replaceAll("-", "/") + "/" + reference.slice(11, 16).replace(":", "") + "Z/";
  return {
    directory,
    times: run.valid_times.map(iso).sort((a, b) => a - b),
    variables: new Set(run.variables),
    missing: new Set<string>(),
    meta: { width, height, north, south, west, east, northFirst: first > last },
  };
}
type Run = ReturnType<typeof parseRun>;

function candidates(run: Run, domain: string, now: number) {
  // Le manifeste CAMS Monde énumère l'union des champs du cycle. Les PM,
  // UV et AOD sont horaires, les gaz et poussières généralement trihoraires.
  // Vérifier leur présence dans les fichiers réels, du plus proche au plus
  // éloigné. À égalité, préférer le plus ancien. Les cumuls restent stricts.
  const times = run.times
    .filter((time) => Math.abs(time - now) <= 3 * 3600_000)
    .sort((a, b) => Math.abs(a - now) - Math.abs(b - now) || a - b);
  if (!times.length) throw Error("Prévision trop ancienne");
  return times.slice(0, domain === "cams_global" ? 7 : 1);
}

// Une grille HD brute dépasse 20 Mo. Un seul tampon réutilisé après chaque
// écriture limite la mémoire de sortie à 128 lignes et au résultat compressé.
export async function encode(
  layer: Pick<OmFileReader, "getDimensions" | "readInto">,
  { width, height }: Pick<Shape, "width" | "height">,
) {
  const dims = layer.getDimensions();
  if (dims.length !== 2 || dims[0] !== height || dims[1] !== width) throw Error("Dimensions incompatibles");
  const buffer = new Float32Array(128 * width);
  const zip = createGzip({ level: 3 });
  const chunks: Buffer[] = [];
  zip.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = finished(zip);
  const signal = AbortSignal.timeout(20_000);
  let hasValue = false;
  try {
    for (let start = 0; start < height; start += 128) {
      const end = Math.min(start + 128, height);
      const output = buffer.subarray(0, (end - start) * width);
      await layer.readInto({
        type: OmDataType.FloatArray,
        output,
        ranges: [
          { start, end },
          { start: 0, end: width },
        ],
        ioSizeMax: 1048576n,
        prefetchConcurrency: 2,
        signal,
      });
      hasValue ||= output.some(Number.isFinite);
      const bytes = Buffer.from(output.buffer, output.byteOffset, output.byteLength);
      if (endianness() === "BE") bytes.swap32();
      await new Promise<void>((resolve, reject) =>
        zip.write(bytes, (err) => (err ? reject(err) : resolve())),
      );
    }
    zip.end();
    await done;
    if (!hasValue) throw new NotFoundException("Grille sans données à cette échéance");
    return Buffer.concat(chunks);
  } finally {
    zip.destroy();
    await done.catch(() => undefined);
  }
}

@Injectable()
export class AtlasService {
  private readonly pool = new OmHttpBackendPool({
    maxBackends: 10,
    backendOptions: { timeoutMs: 8000, retries: 2 },
  });
  private readonly blocks = new LruBlockCache(524288, 12);
  private readonly runs = new Map<string, { expires: number; task: Promise<Run> }>();
  private readonly pending = new Map<string, Promise<Grid>>();
  private readonly ready = new Map<string, Grid>();
  private readonly waiting: { cost: number; resolve: () => void }[] = [];
  private busy = 0;

  private latest(domain: string, shape: Shape, now: number) {
    const cached = this.runs.get(domain);
    if (cached && cached.expires > now) return cached;
    const task = fetch(origin + domain + "/latest.json", { signal: AbortSignal.timeout(8000) })
      .then(async (response) => {
        if (!response.ok) throw Error("Modèle indisponible");
        return parseRun((await response.json()) as Manifest, shape);
      })
      .catch((error) => {
        this.runs.delete(domain);
        throw error;
      });
    const run = { task, expires: now + ttl };
    this.runs.set(domain, run);
    return run;
  }
  private pump() {
    while (this.waiting.length && this.busy + this.waiting[0].cost <= 2) {
      const job = this.waiting.shift()!;
      this.busy += job.cost;
      job.resolve();
    }
  }
  // Deux décodages au maximum. Un cumul haute résolution occupe les deux places.
  private async schedule(cost: number, fn: () => Promise<Grid>) {
    if (this.waiting.length >= 12) throw new ServiceUnavailableException("Atlas occupé");
    await new Promise<void>((resolve) => {
      this.waiting.push({ cost, resolve });
      this.pump();
    });
    try {
      return await fn();
    } finally {
      this.busy -= cost;
      this.pump();
    }
  }

  protected decode(url: string, variable: string, meta: Metadata) {
    return this.pool.withReader(url, this.blocks, async (root) => {
      const child = await root.getChildByName(variable);
      if (!child) throw new NotFoundException("Variable absente de cette échéance");
      try {
        return await encode(child, meta);
      } finally {
        child.dispose();
      }
    });
  }

  private cache(key: string, grid: Grid) {
    this.ready.set(key, grid);
    let total = 0;
    for (const [k, v] of [...this.ready].reverse()) {
      if (v.expires <= Date.now() || total + v.bytes.length > byteLimit) this.ready.delete(k);
      else total += v.bytes.length;
    }
    return grid;
  }

  private at(url: string, variable: string, meta: Metadata, cost: number, now: number, expires: number) {
    const key = url + ":" + variable;
    const cached = this.ready.get(key);
    if (cached && cached.expires > now) {
      this.ready.delete(key);
      this.ready.set(key, cached);
      return cached;
    }
    const pending = this.pending.get(key);
    if (pending) return pending;
    const task = this.schedule(cost, async () => {
      const bytes = await this.decode(url, variable, meta);
      return this.cache(key, { meta, bytes, expires });
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, task);
    return task;
  }

  async grid(domain: string, variable: string): Promise<Grid> {
    const shape = models.get(domain);
    if (!shape || !(domain === hd ? accumulations : fields).has(variable))
      throw new BadRequestException("Modèle ou variable non pris en charge");
    try {
      const now = Date.now();
      const latest = this.latest(domain, shape, now);
      const run = await latest.task;
      if (!run.variables.has(variable)) throw new NotFoundException("Variable absente du modèle");
      for (const time of candidates(run, domain, now)) {
        const key = time + ":" + variable;
        if (run.missing.has(key)) continue;
        const file = new Date(time).toISOString().slice(0, 16).replace(":", "") + ".om";
        const url = origin + domain + "/" + run.directory + file;
        // À la prochaine bascule possible, réévaluer les distances même si
        // des échéances intermédiaires ne contenaient pas cette variable.
        const next = run.times.find((t) => t > time && (time + t) / 2 >= now);
        const expires = Math.min(latest.expires, time + 3 * 3600_000, next ? (time + next) / 2 : Infinity);
        try {
          return await this.at(url, variable, { ...run.meta, time }, domain === hd ? 2 : 1, now, expires);
        } catch (error) {
          // Une panne de réseau ou un changement de format restent des erreurs.
          const absent =
            error instanceof NotFoundException || (error as { statusCode?: number })?.statusCode === 404;
          if (domain !== "cams_global" || !absent) throw error;
          run.missing.add(key);
        }
      }
      throw new NotFoundException("Variable absente des échéances proches");
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadGatewayException("Grille Open-Meteo indisponible");
    }
  }
}
