"use client";

import type { CanvasSource, CanvasSourceSpecification, Map as WeatherMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

type Frame = { path: string; time: number; host?: string };
type Status = { shown: number | null; error: boolean; loading: boolean; coverage: string; paused: boolean };
const idle: Status = { shown: null, error: false, loading: false, coverage: "", paused: false };
const layer = "hw-atlas-rain";
const size = 512;
const limit = 85.0511287798066;
const xAt = (lon: number) => (lon + 180) / 360;
const yAt = (lat: number) =>
  Math.max(
    0,
    Math.min(
      1 - Number.EPSILON,
      (1 - Math.asinh(Math.tan((Math.min(limit, Math.max(-limit, lat)) * Math.PI) / 180)) / Math.PI) / 2,
    ),
  );
const latAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const wrap = (n: number, period: number) => ((n % period) + period) % period;

// Une rotation ne change pas la distance au coin le plus éloigné. Cadrer ce
// disque évite de recharger les tuiles à chaque changement de cap en survol.
// Les bornes réelles complètent ce calcul à proximité de l'horizon.
function view(map: WeatherMap) {
  const center = map.getCenter();
  const corner = map.unproject([0, 0]);
  const bounds = map.getBounds();
  const cx = xAt(center.lng);
  const cy = yAt(center.lat);
  // Les coins, le centre et les bornes peuvent provenir de copies du monde
  // différentes, en particulier lors du franchissement de l'antiméridien.
  const delta = (x: number) => x - cx - Math.round(x - cx);
  const west = xAt(bounds.getWest());
  const east = xAt(bounds.getEast());
  const span = east < west ? east + 1 - west : east - west;
  const radius = Math.max(
    Math.hypot(delta(xAt(corner.lng)), yAt(corner.lat) - cy),
    Math.abs(delta(west + span / 2)) + span / 2,
    cy - yAt(bounds.getNorth()),
    yAt(bounds.getSouth()) - cy,
  );
  // RainViewer propose des images jusqu'au zoom 7. Maximum quatre tuiles
  // par instant, même sur une grande carte fortement inclinée.
  let z = 7;
  while (true) {
    const n = 2 ** z;
    const left = Math.floor((cx - radius) * n);
    const right = Math.ceil((cx + radius) * n);
    const top = Math.max(0, Math.floor((cy - radius) * n));
    const bottom = Math.min(n, Math.ceil((cy + radius) * n));
    const width = Math.max(1, Math.min(n, right - left));
    const height = Math.max(1, bottom - top);
    if (z > 0 && (width > 2 || height > 2)) {
      z--;
      continue;
    }
    // Garder le centre de la mosaïque dans le monde canonique de MapLibre.
    const x = width === n ? 0 : wrap(left + width / 2, n) - width / 2;
    const west = (x / n) * 360 - 180;
    const east = ((x + width) / n) * 360 - 180;
    const north = latAt(top / n);
    const south = latAt((top + height) / n);
    const coordinates: CanvasSourceSpecification["coordinates"] = [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ];
    const tiles = Array.from({ length: width * height }, (_, i) =>
      [size, z, wrap(x + (i % width), n), top + Math.floor(i / width)].join("/"),
    );
    return { tiles, coordinates, x, top, n, width, height };
  }
}

type Area = ReturnType<typeof view>;
type Mosaic = { area: Area; images: ImageBitmap[]; mask?: HTMLCanvasElement; time: number };
type Context = CanvasRenderingContext2D;

function draw(context: Context, area: Area, tiles: ImageBitmap[]) {
  tiles.forEach((image, i) => {
    context.drawImage(image, (i % area.width) * size, Math.floor(i / area.width) * size, size, size);
  });
}

function surface(area: Area, willReadFrequently = false) {
  const canvas = document.createElement("canvas");
  canvas.width = area.width * size;
  canvas.height = area.height * size;
  return canvas.getContext("2d", { willReadFrequently })!;
}

function reset(context: Context, area: Area) {
  const canvas = context.canvas;
  if (canvas.width !== area.width * size || canvas.height !== area.height * size) {
    canvas.width = area.width * size;
    canvas.height = area.height * size;
  } else {
    context.clearRect(0, 0, canvas.width, canvas.height);
  }
}

// Recopier l'image effectivement affichée dans le repère des nouvelles tuiles
// XYZ, y compris les portions qui traversent la date. Ne jamais étirer l'ancien
// cadre sur le nouveau ni utiliser les pixels de l'écran (perspective, relief).
function project(context: Context, target: Area, image: HTMLCanvasElement, from: Area) {
  const scale = target.n / from.n;
  const left = from.x * scale - target.x;
  const top = from.top * scale - target.top;
  const width = from.width * scale;
  const height = from.height * scale;
  for (const x of [left - target.n, left, left + target.n]) {
    if (x + width <= 0 || x >= target.width) continue;
    context.drawImage(image, x * size, top * size, width * size, height * size);
  }
}

function coverage(map: WeatherMap, { area, mask }: Mosaic) {
  if (!mask) return "Couverture inconnue";
  const center = map.getCenter();
  const x = wrap(xAt(center.lng) * area.n - area.x, area.n);
  const y = yAt(center.lat) * area.n - area.top;
  if (x >= area.width || y < 0 || y >= area.height) return "Couverture inconnue";
  const alpha = mask.getContext("2d")!.getImageData(Math.floor(x * size), Math.floor(y * size), 1, 1).data[3];
  return alpha > 128 ? "Hors couverture radar" : "";
}

// https://www.rainviewer.com/api/transition-faq.html — 100 requêtes/min/IP.
// Partager le compteur entre ouvertures, garder une marge pour le radar compact.
const calls: number[] = [];
// Réserver deux recadrages (image et masque) aux gestes de l'utilisateur.
const gestureBudget = 16;
class BudgetPause extends Error {}
let cooldown = 0;
function remaining() {
  const now = Date.now();
  while (calls.length && now - calls[0] > 60_000) calls.shift();
  return now < cooldown ? 0 : 76 - calls.length;
}

function tileStore() {
  const cache = new Map<string, Promise<ImageBitmap>>();
  let expires: number;
  function get(url: string) {
    const known = cache.get(url);
    if (known) {
      cache.delete(url);
      cache.set(url, known);
      return known;
    }
    calls.push(Date.now());
    const result = fetch(url, { signal: AbortSignal.timeout(12_000) })
      .then(async (response) => {
        if (response.status === 429) cooldown = Date.now() + 60_000;
        if (!response.ok) throw Error("Tuile indisponible");
        return createImageBitmap(await response.blob());
      })
      .catch((error) => {
        cache.delete(url);
        throw error;
      });
    cache.set(url, result);
    const oldest = cache.keys().next().value;
    if (cache.size > 60 && oldest) cache.delete(oldest);
    return result;
  }
  return async (area: Area, frame: Frame, mask = false, reserve = 0) => {
    // Un aller-retour sur une autre couche ne doit pas télécharger à nouveau
    // la boucle. Libérer les images décodées après une minute d'inactivité.
    clearTimeout(expires);
    expires = window.setTimeout(() => cache.clear(), 60_000);
    const path = new URL(frame.path, frame.host);
    if (!/^https:\/\/[\w-]+\.rainviewer\.com$/.test(path.origin)) throw Error("Source radar invalide");
    const base = mask ? path.origin + "/v2/coverage/0" : path.href;
    const urls = area.tiles.map((tile) => base + "/" + tile + (mask ? "/0/0_0.png" : "/2/1_0.png"));
    // Réserver la mosaïque entière avant de lancer les requêtes.
    const needed = urls.filter((url) => !cache.has(url)).length;
    if (needed && needed + reserve > remaining()) throw new BudgetPause();
    return Promise.all(urls.map(get));
  };
}
const load = tileStore();

export function precipitation(map: WeatherMap, beforeId: string, report: (state: Status) => void) {
  let area = view(map);
  const context = surface(area);
  const from = surface(area);
  const to = surface(area);
  let current: Mosaic | undefined;
  let standby: Mosaic | undefined;
  let standbyExpiry = 0;
  let source: CanvasSource | undefined;
  let request: Frame | undefined;
  let next: Frame | undefined;
  let opacity = 1;
  let animate = false;
  let disposed = false;
  let animation = 0;
  let finish: (() => void) | undefined;
  let scheduled = 0;
  let movement = 0;
  let sample = 0;
  let ticket = 0;
  let mask: HTMLCanvasElement | undefined;
  let masking = false;
  let retryMask = 0;
  let state = idle;

  function publish(patch: Partial<Status>) {
    const updated = { ...state, ...patch };
    if (
      state.shown !== updated.shown ||
      state.paused !== updated.paused ||
      state.loading !== updated.loading ||
      state.error !== updated.error ||
      state.coverage !== updated.coverage
    )
      report(updated);
    state = updated;
  }

  // MapLibre réutilise ses textures de relief tant que les ID des tuiles
  // ne changent pas, même si les pixels ou l’opacité ont été modifiés.
  function invalidate() {
    map.terrain?.tileManager.freeRtt();
    map.triggerRepaint();
  }
  function remove() {
    current = undefined;
    if (!source) return;
    source = undefined;
    if (!map.style) return;
    if (map.getLayer(layer)) map.removeLayer(layer);
    if (map.getSource(layer)) map.removeSource(layer);
    invalidate();
  }
  function paint(mosaic?: Mosaic) {
    cancelAnimationFrame(animation);
    finish = undefined;
    if (!mosaic && (!current || !animate)) return remove();
    const previous = current;
    const target = mosaic?.area ?? previous!.area;
    if (animate) {
      reset(from, target);
      if (previous) project(from, target, context.canvas, previous.area);
    }
    reset(to, target);
    if (mosaic) {
      draw(to, target, mosaic.images);
      if (mosaic.mask) {
        to.globalAlpha = 0.45;
        to.drawImage(mosaic.mask, 0, 0);
        to.globalAlpha = 1;
      }
      current = mosaic;
    }
    reset(context, target);
    if (!source) {
      map.addSource(layer, {
        type: "canvas",
        canvas: context.canvas,
        coordinates: target.coordinates,
        animate: false,
      });
      source = map.getSource<CanvasSource>(layer)!;
      map.addLayer(
        {
          id: layer,
          type: "raster",
          source: layer,
          paint: {
            "raster-opacity": opacity,
            "raster-opacity-transition": { duration: 0 },
            "raster-fade-duration": 0,
          },
        },
        beforeId && map.getLayer(beforeId) ? beforeId : undefined,
      );
    } else if (target !== previous?.area) {
      source.setCoordinates(target.coordinates);
    }

    // Le mélange additif des pixels prémultipliés conserve l'intensité des
    // échos communs aux deux vues, sans assombrissement au milieu du fondu.
    const blend = (t: number) => {
      context.clearRect(0, 0, context.canvas.width, context.canvas.height);
      if (previous && t < 1) {
        context.globalAlpha = 1 - t;
        context.drawImage(from.canvas, 0, 0);
        context.globalCompositeOperation = "lighter";
      }
      if (mosaic && t > 0) {
        context.globalAlpha = t;
        context.drawImage(to.canvas, 0, 0);
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
      source?.play();
      source?.pause();
      invalidate();
    };
    finish = () => {
      cancelAnimationFrame(animation);
      finish = undefined;
      if (mosaic) blend(1);
      else remove();
    };
    if (!animate) return finish();
    const start = performance.now();
    const duration = !mosaic ? 220 : previous ? 310 : 380;
    let last = start;
    const tick = (now: number) => {
      const t = Math.max(0, now - start) / duration;
      if (t >= 1) return finish?.();
      animation = requestAnimationFrame(tick);
      if (now - last < (map.terrain ? 32 : 15)) return;
      last = now;
      blend(t * t * (3 - 2 * t));
    };
    blend(0);
    animation = requestAnimationFrame(tick);
  }

  function preload() {
    if (
      next &&
      !document.hidden &&
      remaining() >= gestureBudget + 4 &&
      current?.area === area &&
      !state.loading &&
      !movement
    )
      void load(area, next, false, gestureBudget).catch(() => undefined);
  }

  // Une couverture lente ne doit bloquer ni la pluie ni la lecture. Son
  // résultat reste utile aux instants suivants tant que l'emprise est la même.
  async function loadMask(target: Area, frame: Frame) {
    if (mask || masking || retryMask) return;
    masking = true;
    try {
      const tiles = await load(target, frame, true);
      if (disposed || target !== area || !request) return;
      const shade = surface(target, true);
      draw(shade, target, tiles);
      mask = shade.canvas;
      if (current?.area === target) {
        paint({ ...current, mask });
        publish({ coverage: coverage(map, current) });
      }
    } catch {
      if (disposed || target !== area || !request) return;
      retryMask = window.setTimeout(() => {
        retryMask = 0;
        if (request) void loadMask(area, request);
      }, 60_000);
    } finally {
      if (target === area) masking = false;
    }
  }

  async function refresh() {
    clearTimeout(scheduled);
    if (!request || disposed) return;
    const id = ++ticket;
    const target = area;
    const frame = request;
    const reserve = next && current?.area === target ? gestureBudget : 0;
    publish({ loading: true, error: false, paused: false });
    try {
      const result = load(target, frame, false, reserve);
      void loadMask(target, frame);
      const images = await result;
      if (disposed || id !== ticket) return;
      const mosaic = { area: target, images, mask, time: frame.time };
      paint(mosaic);
      publish({ shown: frame.time, loading: false, error: false, coverage: coverage(map, mosaic) });
      scheduled = window.setTimeout(preload, 100);
    } catch (error) {
      if (disposed || id !== ticket) return;
      const paused = error instanceof BudgetPause;
      publish({ loading: false, error: !paused, paused });
      const retryAt = Math.max(cooldown, paused && calls.length ? calls[0] + 60_100 : 0);
      scheduled = window.setTimeout(refresh, Math.max(5000, retryAt - Date.now()));
    }
  }

  function sampleCenter() {
    if (request && current) publish({ coverage: coverage(map, current) });
  }
  function moving() {
    if (!request || !current || sample) return;
    sample = window.setTimeout(() => {
      sample = 0;
      sampleCenter();
    }, 100);
  }
  function setArea(target: Area) {
    if (target.tiles.every((tile) => area.tiles.includes(tile))) return false;
    area = target;
    mask = undefined;
    masking = false;
    window.clearTimeout(retryMask);
    retryMask = 0;
    return true;
  }
  function moved() {
    if (!request || disposed) return;
    sampleCenter();
    // Invalider les réponses obsolètes dès la fin du geste. L’ancienne
    // couche reste à ses coordonnées originales pendant les téléchargements.
    if (!setArea(view(map))) return;
    ++ticket;
    clearTimeout(scheduled);
    clearTimeout(movement);
    publish({ loading: true, error: false, paused: false });
    movement = window.setTimeout(() => {
      movement = 0;
      void refresh();
    }, 180);
  }
  function stop() {
    ++ticket;
    request = next = undefined;
    window.clearTimeout(scheduled);
    window.clearTimeout(movement);
    window.clearTimeout(sample);
    window.clearTimeout(retryMask);
    movement = sample = retryMask = 0;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    standby = undefined;
    clearTimeout(standbyExpiry);
    stop();
    cancelAnimationFrame(animation);
    map.off("move", moving);
    map.off("moveend", moved);
    map.off("resize", moved);
    map.off("terrain", moved);
    map.off("remove", dispose);
    remove();
  }
  map.on("move", moving);
  map.on("moveend", moved);
  map.on("resize", moved);
  map.on("terrain", moved);
  map.on("remove", dispose);
  return {
    dispose,
    update(frame: Frame | undefined, alpha: number, motion: boolean, after?: Frame) {
      if (disposed) return;
      animate = motion;
      if (!animate) finish?.();
      if (!frame) {
        if (request) {
          standby = current;
          clearTimeout(standbyExpiry);
          standbyExpiry = window.setTimeout(() => {
            standby = undefined;
          }, 60_000);
          stop();
          publish(idle);
          paint();
        }
        return;
      }
      if (source && opacity !== alpha) {
        map.setPaintProperty(layer, "raster-opacity", alpha);
        invalidate();
      }
      opacity = alpha;
      const changed = next?.path !== after?.path;
      next = after;
      if (request?.path === frame.path && !(state.paused && !after)) {
        if (changed) preload();
        return;
      }
      if (!request) {
        setArea(view(map));
        clearTimeout(standbyExpiry);
        // Réafficher au même endroit et à l'heure d'origine, jamais étirer
        // la dernière image sur une zone différente après une désactivation.
        if (standby?.area === area) {
          paint(standby);
          publish({ shown: standby.time, coverage: coverage(map, standby) });
        }
        standby = undefined;
      }
      request = frame;
      window.clearTimeout(scheduled);
      ticket++;
      if (!movement) scheduled = window.setTimeout(refresh, 0);
    },
  };
}

export function usePrecipitation(
  map: WeatherMap | null,
  beforeId: string,
  frame: Frame | undefined,
  opacity: number,
  animate: boolean,
  nextFrame?: Frame,
): Status {
  const active = !!map && !!frame;
  const radar = useRef<ReturnType<typeof precipitation>>(null);
  const [status, setStatus] = useState(idle);
  useEffect(() => {
    setStatus(idle);
    if (!map) return;
    radar.current = precipitation(map, beforeId, setStatus);
    return () => {
      radar.current?.dispose();
      radar.current = null;
    };
  }, [map, beforeId]);
  useEffect(() => {
    radar.current?.update(frame, opacity, animate, nextFrame);
  }, [map, beforeId, frame, opacity, animate, nextFrame]);
  return active ? status : idle;
}
