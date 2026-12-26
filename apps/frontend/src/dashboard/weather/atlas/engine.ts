import { useEffect, useRef, useState, type RefObject } from "react";
import { Map as LibreMap, Marker, type MapMouseEvent, type LngLat } from "maplibre-gl";
import type { Place } from "../radar";
import { atlasFades, atlasStyle, DEM_SOURCE, OVERLAY_BEFORE } from "./style";
import { ring } from "./geometry";
import type { Settings } from "./preferences";

export const MODEL_BEFORE = "atlas-model-limit";
const ringLayers = [
  { id: "atlas-range", source: "atlas-rings" },
  { id: "atlas-range-alt", source: "atlas-rings-alt" },
];
const ringColor = "#7ef4ff";
const radius = (zoom: number) =>
  zoom < 5 ? 250 : zoom < 7 ? 100 : zoom < 9 ? 25 : zoom < 11 ? 10 : zoom < 13 ? 2 : zoom < 15 ? 0.5 : 0.1;
function circles(place: Place, km: number) {
  return {
    type: "FeatureCollection" as const,
    features: [km, km * 2, km * 3].map((distance) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: ring(place.lon, place.lat, distance) },
    })),
  };
}
function sources(map: LibreMap, place: Place, animate: boolean) {
  // Mosaïque optique annuelle. Le modèle passe sous les observations RainViewer.
  map.addSource("atlas-sentinel", {
    type: "raster",
    tileSize: 256,
    maxzoom: 13,
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"],
  });
  map.addLayer(
    {
      id: "atlas-photo",
      source: "atlas-sentinel",
      type: "raster",
      layout: { visibility: "none" },
      paint: {
        "raster-opacity": 0.93,
        "raster-saturation": -0.18,
        "raster-brightness-max": 0.82,
        "raster-fade-duration": animate ? 300 : 0,
      },
    },
    OVERLAY_BEFORE,
  );
  map.addLayer({ id: MODEL_BEFORE, type: "background", paint: { "background-opacity": 0 } }, OVERLAY_BEFORE);
  for (const [index, layer] of ringLayers.entries()) {
    map.addSource(layer.source, {
      type: "geojson",
      data: index ? { type: "FeatureCollection", features: [] } : circles(place, radius(map.getZoom())),
    });
    map.addLayer(
      {
        ...layer,
        type: "line",
        paint: {
          // La couleur gère le changement de distance. L'opacité reste
          // disponible pour masquer les deux tracés à tout moment.
          "line-color": index ? "transparent" : ringColor,
          "line-color-transition": { duration: animate ? 300 : 0 },
          "line-width": 1,
          "line-opacity": 0.44,
          "line-dasharray": [4, 5],
        },
      },
      OVERLAY_BEFORE,
    );
  }
}
const wrap = (deg: number) => ((deg + 540) % 360) - 180;

export function useAtlas(
  container: RefObject<HTMLDivElement | null>,
  place: Place,
  light: boolean,
  tilt: boolean,
  animate: boolean,
  passive: boolean,
) {
  const [map, setMap] = useState<LibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [warning, warn] = useState("");
  const [point, setPoint] = useState<LngLat | null>(null);
  const [camera, setCamera] = useState({ angle: 0, zoom: 7.6, pitch: 0 });
  const [orbit, spin] = useState(false);
  const initialTilt = useRef(tilt);
  useEffect(() => {
    let instance: LibreMap;
    const start = 7.6;
    try {
      instance = new LibreMap({
        container: container.current!,
        style: atlasStyle(light),
        interactive: !passive,
        center: [place.lon, place.lat],
        zoom: start,
        pitch: initialTilt.current ? 46 : 0,
        bearing: initialTilt.current ? -20 : 0,
        attributionControl: false,
        renderWorldCopies: true,
        minZoom: 2.4,
        maxZoom: 17.5,
        maxPitch: 70,
        fadeDuration: animate ? 230 : 0,
        pixelRatio: Math.min(devicePixelRatio, 1.65),
        maxTileCacheSize: 160,
        canvasContextAttributes: { antialias: false, preserveDrawingBuffer: false },
      });
    } catch {
      setFailed(true);
      return;
    }
    let alive = true,
      stamp = 0,
      ready = false;
    const slow = window.setTimeout(() => {
      if (!ready) setFailed(true);
    }, 18000);
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(container.current!);
    const update = () => {
      const now = performance.now();
      if (instance.isMoving() && now - stamp < 90) return;
      stamp = now;
      const zoom = instance.getZoom();
      setCamera({ angle: wrap(instance.getBearing()), zoom, pitch: Math.round(instance.getPitch()) });
    };
    const cancel = () => spin(false);
    instance.on("move", update);
    instance.on("moveend", update);
    instance.on("mousedown", cancel);
    instance.on("touchstart", cancel);
    instance.on("wheel", cancel);
    instance.on("click", (e: MapMouseEvent) => setPoint(e.lngLat.wrap()));
    instance.on("webglcontextlost", () => setFailed(true));
    instance.on("error", (e) => {
      if (!alive || !("sourceId" in e) || typeof e.sourceId !== "string") return;
      if (e.sourceId === "atlas-sentinel") warn("Mosaïque satellite indisponible");
      else if (e.sourceId === DEM_SOURCE || e.sourceId === "atlas-shading")
        warn("Relief partiellement indisponible");
      else if (!e.sourceId.startsWith("hw-")) warn("Fond de carte partiellement indisponible");
    });
    instance.once("load", () => {
      if (!alive) return;
      ready = true;
      window.clearTimeout(slow);
      sources(instance, place, animate);
      update();
      setMap(instance);
    });
    return () => {
      alive = false;
      clearTimeout(slow);
      resize.disconnect();
      instance.remove();
    };
  }, [container, place.lat, place.lon, place.name, light, animate, passive]);

  useEffect(() => {
    if (!map || !orbit || !animate) return;
    // Une trajectoire continue autour de la cible. Les tuiles restent en cache.
    let active = true;
    function turn() {
      if (!active || !map) return;
      map.easeTo({ bearing: map.getBearing() + 120, duration: 28000, easing: (t) => t });
      map.once("moveend", again);
    }
    function again() {
      if (active) requestAnimationFrame(turn);
    }
    map.easeTo({ bearing: map.getBearing() + 7, pitch: Math.max(58, map.getPitch()), duration: 1700 });
    map.once("moveend", again);
    return () => {
      active = false;
      map.off("moveend", again);
      if (map.style) map.stop();
    };
  }, [orbit, map, animate]);
  useEffect(() => {
    if (!map || !point) return;
    const obj = document.createElement("div");
    obj.className = "at-sample";
    const marker = new Marker({ element: obj, opacityWhenCovered: 0.9 }).setLngLat(point).addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, point]);
  useEffect(() => {
    if (!warning) return;
    const t = window.setTimeout(() => warn(""), 6000);
    return () => clearTimeout(t);
  }, [warning]);
  return { map, failed, warning, point, setPoint, camera, ringSize: radius(camera.zoom), orbit, spin };
}

export function useTarget(map: LibreMap | null, focus: Place, ringSize: number, animate: boolean) {
  const rings = useRef<{ map: LibreMap; slot: number; key: string } | null>(null);
  useEffect(() => {
    if (!map) return;
    const pin = document.createElement("div");
    pin.className = "at-pin";
    const name = document.createElement("span");
    name.textContent = focus.name;
    pin.appendChild(name);
    // Les repères de la sonde et de la ville restent lisibles sur le relief.
    const marker = new Marker({ element: pin, opacityWhenCovered: 0.9 })
      .setLngLat([focus.lon, focus.lat])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, focus]);
  useEffect(() => {
    if (!map?.style) return;
    const key = [focus.lon, focus.lat, ringSize].join("/");
    const current = rings.current;
    const update = (slot: number) =>
      map
        .getSource<import("maplibre-gl").GeoJSONSource>(ringLayers[slot].source)
        ?.setData(circles(focus, ringSize));
    if (!current || current.map !== map || !animate) {
      const slot = current?.map === map ? current.slot : 0;
      update(slot);
      rings.current = { map, slot, key };
      return;
    }

    // Deux tracés aux distances exactes. Pendant un zoom rapide, seul le
    // dernier rayon demandé remplace le tracé devenu entièrement invisible.
    const slot = 1 - current.slot;
    let pending = false;
    let last = 0;
    const render = () => {
      const moving = ringLayers.some(({ id }) => map.getLayer(id)?.hasTransition());
      const now = performance.now();
      if (map.terrain && (moving ? now - last >= 32 : last > 0)) {
        map.terrain.tileManager.freeRtt();
        if (!moving) map.triggerRepaint();
        last = moving ? now : 0;
      }
      if (moving) return;
      if (current.key === key) {
        map.off("render", render);
        return;
      }
      if (!pending) {
        pending = true;
        update(slot);
        return;
      }
      if (!map.isSourceLoaded(ringLayers[slot].source)) return;
      map.setPaintProperty(ringLayers[current.slot].id, "line-color", "transparent");
      map.setPaintProperty(ringLayers[slot].id, "line-color", ringColor);
      current.slot = slot;
      current.key = key;
    };
    map.on("render", render);
    map.triggerRepaint();
    return () => {
      map.off("render", render);
    };
  }, [map, focus, ringSize, animate]);
}

function mapLayers(map: LibreMap) {
  return map.getLayersOrder().flatMap((id) => {
    const fade = atlasFades.find(([prefix]) => id.startsWith(prefix));
    if (!fade) return [];
    const [, key, property, duration] = fade;
    return [
      {
        id,
        key,
        property,
        duration,
        // Garder les expressions de zoom des bâtiments et de l'ombrage.
        value: map.getPaintProperty(id, property) ?? 1,
        enabled: undefined as boolean | undefined,
        running: false,
        waiting: 0,
      },
    ];
  });
}

function relief(map: LibreMap, show: boolean, animate: boolean) {
  const target = show ? 1.55 : 0;
  const from = map.terrain?.exaggeration ?? 0;
  if (!animate || from === target) {
    if (show && !map.terrain) map.setTerrain({ source: DEM_SOURCE, exaggeration: target });
    else if (show) map.terrain.exaggeration = map.terrain.options.exaggeration = target;
    else if (map.terrain) map.setTerrain(null);
    map.triggerRepaint();
    return;
  }
  // setTerrain reconstruit tout le maillage. Animer son facteur vertical en place
  // conserve les tuiles en cache et ne coupe pas la navigation de la caméra.
  if (!map.terrain) map.setTerrain({ source: DEM_SOURCE, exaggeration: 0 });
  const mesh = map.terrain;
  let start = 0;
  const requested = performance.now();
  const frame = () => {
    const now = performance.now();
    if (!start && show && now - requested < 1200 && !map.isSourceLoaded(DEM_SOURCE)) return;
    start ||= now;
    const t = Math.min(1, (now - start) / 680);
    mesh.exaggeration = mesh.options.exaggeration = from + (target - from) * t * t * (3 - 2 * t);
    if (t === 1) {
      map.off("render", frame);
      if (!show) map.setTerrain(null);
    }
    map.triggerRepaint();
  };
  map.on("render", frame);
  map.triggerRepaint();
  return () => {
    map.off("render", frame);
  };
}

export function useStyle(map: LibreMap | null, s: Settings, animate: boolean) {
  const { terrain, photo, roads, borders, buildings, labels, rings } = s;
  const layers = useRef<ReturnType<typeof mapLayers>>([]);
  useEffect(() => {
    if (!map?.style) return;
    layers.current = mapLayers(map);
    return () => {
      layers.current = [];
    };
  }, [map]);

  useEffect(() => {
    if (!map?.style) return;
    return relief(map, terrain, animate);
  }, [map, terrain, animate]);

  useEffect(() => {
    if (!map?.style) return;
    const flags = { terrain, photo, roads, borders, buildings, labels, rings };
    for (const layer of layers.current) {
      const { id, key, property, duration, value } = layer;
      const on = flags[key] && (id !== "atlas-label-street" || roads);
      if (on === layer.enabled && (animate || !layer.running)) continue;
      const tiled = key === "photo" || key === "terrain";
      const initial = layer.enabled === undefined;
      const fade = animate && !initial;
      layer.enabled = on;
      layer.running = fade && (tiled || property === "line-opacity");
      layer.waiting = 0;
      const hidden = tiled && map.getLayoutProperty(id, "visibility") === "none";
      if (initial && on && !hidden) continue;
      // Les calques vectoriels partagent la même source. Modifier leur
      // visibilité forcerait MapLibre à recalculer toutes les tuiles.
      if (on && hidden) {
        map.setLayoutProperty(id, "visibility", "visible");
        // Attendre les images avant de faire apparaître la mosaïque ou l'ombrage.
        if (fade) {
          layer.waiting = performance.now();
          continue;
        }
      }
      map.setPaintProperty(id, property + "-transition", { duration: fade ? duration : 0 });
      map.setPaintProperty(id, property, on ? value : 0);
      if (!fade && tiled && !on && !hidden) map.setLayoutProperty(id, "visibility", "none");
    }
    const draped = layers.current.filter((layer) => layer.running);
    if (!draped.length) return;
    let last = 0;
    const refresh = () => {
      const now = performance.now();
      let moving = false;
      let finished = false;
      for (const layer of draped) {
        if (!layer.running) continue;
        const { id, key, property } = layer;
        if (layer.waiting) {
          const source = key === "photo" ? "atlas-sentinel" : "atlas-shading";
          if (now - layer.waiting < 1200 && !map.isSourceLoaded(source)) continue;
          layer.waiting = 0;
          map.setPaintProperty(id, property + "-transition", { duration: layer.duration });
          map.setPaintProperty(id, property, layer.value);
          moving = true;
        } else if (map.getLayer(id)?.hasTransition()) moving = true;
        else {
          layer.running = false;
          finished = true;
          if (!layer.enabled && (key === "photo" || key === "terrain"))
            map.setLayoutProperty(id, "visibility", "none");
        }
      }
      // Les textures projetées sur le relief sont réutilisées entre deux
      // images. Les rafraîchir seulement pendant le fondu, à 30 Hz maximum.
      if (map.terrain && (finished || (moving && now - last >= 32))) {
        map.terrain.tileManager.freeRtt();
        if (finished) map.triggerRepaint();
        last = now;
      }
      if (!draped.some((layer) => layer.running)) map.off("render", refresh);
    };
    map.on("render", refresh);
    return () => {
      map.off("render", refresh);
    };
  }, [map, terrain, photo, roads, borders, buildings, labels, rings, animate]);
}
