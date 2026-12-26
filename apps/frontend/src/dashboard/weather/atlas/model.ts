import type { Map as LibreMap } from "maplibre-gl";
import { useEffect, useState, useRef } from "react";
import { fields, type Field } from "./fields";
import { MODEL_BEFORE } from "./engine";
import { domains, surface } from "./surface";
import { tiles } from "./tiles";
import { colorLayers, type Loaded } from "./color-layers";

const windField = fields.find((f) => f.id === "wind_speed_10m")!;

type State = { field: Field; loaded?: Loaded; error?: string; busy: boolean };
type City = { lat: number; lon: number };

function useGrid(map: LibreMap | null, focus: City, field?: Field) {
  const [result, set] = useState<State>();
  const { lat, lon } = focus;
  useEffect(() => {
    if (!map || !field) {
      set(undefined);
      return;
    }
    let current: AbortController | undefined;
    let timer = 0;
    let retry = 0;
    const refresh = () => {
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      current?.abort();
      if (document.hidden) return;
      const task = new AbortController();
      current = task;
      set((prev) => ({ field, busy: true, loaded: prev?.field === field ? prev.loaded : undefined }));
      timer = window.setTimeout(async () => {
        try {
          const grid = await surface(
            field,
            lat,
            lon,
            AbortSignal.any([task.signal, AbortSignal.timeout(45000)]),
          );
          if (task.signal.aborted) return;
          set({ field, busy: false, loaded: { field, grid } });
          if (("bands" in grid ? grid.bands.length : 0) < domains(field).length)
            retry = window.setTimeout(refresh, 120_000);
        } catch (e) {
          if (!task.signal.aborted) {
            retry = window.setTimeout(refresh, 120_000);
            set((prev) => ({
              field,
              busy: false,
              loaded: prev?.loaded,
              error: e instanceof Error && e.name === "Error" ? e.message : "Modèle indisponible",
            }));
          }
        }
      }, 130);
    };
    refresh();
    const repeat = window.setInterval(refresh, 15 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current?.abort();
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      window.clearInterval(repeat);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [map, field, lat, lon]);
  return field && result?.field === field ? result : undefined;
}

export function useModel(
  map: LibreMap | null,
  field: Field | undefined,
  wind: boolean,
  opacity: number,
  animate: boolean,
  focus: City,
) {
  const needWind = wind || field === windField;
  const scalar = useGrid(map, focus, field === windField ? undefined : field);
  const vectors = useGrid(map, focus, needWind ? windField : undefined);
  const model = field === windField ? vectors : scalar;
  const [shown, show] = useState<Loaded>();
  const renderer = useRef<ReturnType<typeof colorLayers>>(undefined);
  useEffect(() => {
    if (!map) return;
    const active = colorLayers(map, show, tiles, MODEL_BEFORE);
    renderer.current = active;
    show(undefined);
    return () => {
      active.close();
      renderer.current = undefined;
    };
  }, [map]);
  const loaded = !field ? null : (model?.loaded ?? (model?.error ? null : undefined));
  useEffect(() => renderer.current?.select(loaded, opacity / 100, animate), [map, loaded, opacity, animate]);
  return {
    grid: shown?.grid,
    visible: shown?.field,
    flow: wind ? vectors?.loaded?.grid : undefined,
    busy: model?.busy || vectors?.busy || (!!loaded && shown !== loaded),
    error: model?.error || (vectors?.error && "Vent · " + vectors.error),
  };
}
