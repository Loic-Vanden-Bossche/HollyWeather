import type { Map as LibreMap } from "maplibre-gl";
import type { Field, Grid } from "./fields";
import type { tiles } from "./tiles";

export type Loaded = { field: Field; grid: Grid };
type Layer = ReturnType<typeof tiles> & { loaded: Loaded; weight: number; from: number; opacity: number };

export function colorLayers(
  map: LibreMap,
  show: (layer?: Loaded) => void,
  createTiles: typeof tiles,
  before: string,
) {
  const layers: Layer[] = [];
  let pending: Layer | undefined;
  let target: Layer | undefined;
  let start = 0,
    duration = 0,
    waiting = 0,
    animate = true,
    alpha = 0;
  const drop = (item: Layer) => {
    if (map.style) {
      if (map.getLayer(item.name)) map.removeLayer(item.name);
      if (map.getSource(item.name)) map.removeSource(item.name);
    }
    item.close();
    layers.splice(layers.indexOf(item), 1);
  };
  const fade = (next?: Layer) => {
    target = next;
    start = performance.now();
    duration = next ? 520 : 320;
    for (const l of layers) l.from = l.weight;
    map.triggerRepaint();
  };
  const draw = () => {
    if (!map.style || !layers.length) return;
    const now = performance.now();
    if (
      pending &&
      map.style.tileManagers[pending.name]?.getRenderableIds().length &&
      (map.isSourceLoaded(pending.name) || now - waiting > 1500)
    ) {
      fade(pending);
      pending = undefined;
    }
    if (!duration) return;
    const progress = animate ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
    const t = progress * progress * (3 - 2 * progress);
    let remaining = 1;
    // Le calque supérieur masque une partie du précédent. Corriger le poids
    // du dessous pour conserver l'opacité totale pendant le fondu.
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (l === pending) continue;
      l.weight = l.from * (1 - t) + (l === target ? alpha * t : 0);
      const opacity = Math.min(1, l.weight / Math.max(0.001, remaining));
      remaining -= l.weight;
      if (opacity !== l.opacity) {
        map.setPaintProperty(l.name, "raster-opacity", opacity);
        l.opacity = opacity;
      }
    }
    if (progress >= 0.5) show(target?.loaded);
    if (progress >= 1) {
      duration = 0;
      for (const l of [...layers]) if (l !== target && l !== pending) drop(l);
    }
    map.terrain?.tileManager.freeRtt();
    map.triggerRepaint();
  };
  map.on("render", draw);
  return {
    select(loaded: Loaded | null | undefined, opacity: number, motion: boolean) {
      const changed = alpha !== opacity;
      alpha = opacity;
      animate = motion;
      if (pending && pending.loaded !== loaded) {
        drop(pending);
        pending = undefined;
      }
      // undefined = chargement. null = désactivation explicite.
      if (loaded && loaded !== pending?.loaded && loaded !== target?.loaded) {
        const provider = createTiles(loaded.grid, loaded.field);
        const id = provider.name;
        map.addSource(id, { type: "raster", tiles: [id + "://grid/{z}/{x}/{y}"], tileSize: 256, maxzoom: 9 });
        map.addLayer(
          {
            id,
            type: "raster",
            source: id,
            paint: {
              "raster-opacity": 0.0001,
              "raster-opacity-transition": { duration: 0 },
              "raster-fade-duration": motion ? 260 : 0,
              "raster-resampling": "linear",
            },
          },
          before,
        );
        pending = { ...provider, loaded, from: 0, weight: 0, opacity: 0.0001 };
        layers.push(pending);
        waiting = performance.now();
      } else if (loaded === null && target) fade();
      else if (changed && target) {
        fade(target);
        duration = 135;
      }
      if (!motion && duration) draw();
    },
    close() {
      map.off("render", draw);
      for (const l of [...layers]) drop(l);
    },
  };
}
