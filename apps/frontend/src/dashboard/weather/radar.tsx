"use client";

import type { ImageOverlay, Map as LeafletMap } from "leaflet";
import {
  Box,
  ChevronLast,
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Radar,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { api, browserDevice, type DeviceState } from "../alerts/browser";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import "leaflet/dist/leaflet.css";
import "./radar.css";

const Atlas = dynamic(() => import("./atlas/atlas"), {
  ssr: false,
  loading: () => (
    <div className="hw-radar-wait" role="status">
      Ouverture de la carte 3D…
    </div>
  ),
});
export type Place = { name: string; lat: number; lon: number; timezone?: string };
export type Frame = { time: number; path: string };
type Manifest = { host: string; radar: { past: Frame[] } };
type Camera = { center: [number, number]; zoom: number };
type Leaflet = typeof import("leaflet");

function useRadar() {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [delayed, setDelayed] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: number;
    const refresh = async () => {
      try {
        const response = await fetch("https://api.rainviewer.com/public/weather-maps.json", {
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error();
        const { host, radar }: Manifest = await response.json();
        const past = radar.past
          .filter(({ time, path }) => Number.isFinite(time) && /^\/v2\/radar\/[\w-]+$/.test(path))
          .map(({ time, path }) => ({ time, path: host + path }));
        const latest = past.at(-1);
        if (!latest || !/^https:\/\/[\w-]+\.rainviewer\.com$/.test(host)) throw new Error();
        if (!active) return;
        setFrames(past);
        setDelayed(Date.now() - latest.time * 1000 > 30 * 60_000);
      } catch {
        if (active) setDelayed(true);
      }
      if (active) timer = window.setTimeout(refresh, 5 * 60_000);
    };
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  return { frames, delayed };
}

// Une image centrée RainViewer couvre une tuile Web Mercator. Le centre arrondi
// au 1/8 de tuile garde la position exacte du lieu privée. Les 224 px utiles
// sur 256 compensent le décalage d'au plus 16 px sur chaque axe.
function radarArea(map: LeafletMap, L: Leaflet) {
  const { x, y } = map.getSize();
  const z = Math.max(0, Math.min(7, Math.floor(map.getZoom() - Math.log2(Math.max(x, y) / 224))));
  const center = map.project(map.wrapLatLng(map.getCenter()), z).divideBy(32).round().multiplyBy(32);
  // Ne pas étirer l'image si son bord franchit la limite de la projection.
  const max = 256 * 2 ** z - 128;
  center.x = Math.min(max, Math.max(128, center.x));
  center.y = Math.min(max, Math.max(128, center.y));
  const { lat, lng } = map.unproject(center, z);
  const extent = L.latLngBounds(
    map.unproject(center.subtract([128, 128]), z),
    map.unproject(center.add([128, 128]), z),
  );
  const path = "/512/" + z + "/" + lat.toFixed(5) + "/" + lng.toFixed(5);
  const overlay = (url: string, pane = "radarRain") =>
    L.imageOverlay(url, extent, { pane, opacity: 0, crossOrigin: true, className: "hw-radar-layer" }).addTo(
      map,
    );
  return { path, overlay, map };
}

function useMap(
  root: RefObject<HTMLDivElement | null>,
  camera: RefObject<Camera>,
  { lat, lon, name }: Place,
  passive: boolean,
  animate: boolean,
  expanded: boolean,
) {
  const map = useRef<LeafletMap | null>(null);
  const [area, setArea] = useState<ReturnType<typeof radarArea>>();
  const [mapError, setMapError] = useState(false);
  const [zoom, setZoom] = useState(camera.current.zoom);

  useEffect(() => {
    let active = true;
    let resize: ResizeObserver;
    let timer: number;
    void import("leaflet")
      .then((L) => {
        if (!active || !root.current) return;
        const instance = L.map(root.current, {
          zoomControl: false,
          attributionControl: false,
          minZoom: 4,
          maxZoom: 11,
          zoomAnimation: animate,
          fadeAnimation: animate,
          markerZoomAnimation: animate,
          inertia: animate,
          dragging: !passive,
          doubleClickZoom: !passive,
          keyboard: !passive,
          touchZoom: !passive,
          boxZoom: !passive,
          scrollWheelZoom: expanded,
          maxBounds: [
            [-85, -180],
            [85, 180],
          ],
          maxBoundsViscosity: 1,
        }).setView(camera.current.center, camera.current.zoom);
        map.current = instance;
        // Isoler le mélange des images de pluie de la carte et du masque de couverture.
        instance.createPane("radarRain").classList.add("hw-radar-rain");
        const base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          referrerPolicy: "strict-origin-when-cross-origin",
          noWrap: true,
          updateWhenIdle: true,
        });
        let failed = false;
        base.on("loading", () => {
          failed = false;
        });
        base.on("tileerror", () => {
          failed = true;
        });
        base.on("load", () => setMapError(failed));
        base.addTo(instance);
        L.marker([lat, lon], {
          icon: L.divIcon({ className: "hw-radar-pin", iconSize: [14, 14] }),
          title: name,
          keyboard: false,
          interactive: false,
        }).addTo(instance);
        const update = () => {
          const { lat, lng } = instance.getCenter();
          const zoom = instance.getZoom();
          camera.current = { center: [lat, lng], zoom };
          setZoom(zoom);
          const next = radarArea(instance, L);
          setArea((prev) => (prev?.map === instance && prev.path === next.path ? prev : next));
        };
        instance.on("moveend", () => {
          clearTimeout(timer);
          timer = window.setTimeout(update, 220);
        });
        resize = new ResizeObserver(() => instance.invalidateSize({ animate: false }));
        resize.observe(root.current);
        update();
      })
      .catch(() => {
        if (active) setMapError(true);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, [root, camera, lat, lon, name, passive, animate, expanded]);

  return { map, mapError, zoom, area };
}

function useOverlay(area: ReturnType<typeof radarArea> | undefined, frame?: Frame, next?: Frame) {
  const [shown, setShown] = useState<{ time: number; url: string }>();
  const [failed, setFailed] = useState(false);
  const [coverage, setCoverage] = useState("");
  const images = useRef(new Map<string, ImageOverlay>());
  const queued = useRef<{ url: string; layer: ImageOverlay } | null>(null);

  const host = frame && new URL(frame.path).origin;
  const url = area && frame && frame.path + area.path + "/2/1_0.png";
  const ready = !!shown && shown.url === url;
  useEffect(() => {
    if (!area || !host) return;
    const mask = area.overlay(host + "/v2/coverage/0" + area.path + "/0/0_0.png", "overlayPane");
    // L'absence de pluie et l'absence de couverture ne sont pas équivalentes.
    const check = () => {
      const image = mask.getElement();
      const context = document.createElement("canvas").getContext("2d");
      if (!image?.naturalWidth || !context) return;
      const point = area.map
        .latLngToLayerPoint(area.map.getCenter())
        .subtract(area.map.latLngToLayerPoint(mask.getBounds().getNorthWest()));
      context.drawImage(
        image,
        (point.x * 512) / image.width,
        (point.y * 512) / image.height,
        1,
        1,
        0,
        0,
        1,
        1,
      );
      setCoverage(context.getImageData(0, 0, 1, 1).data[3] > 128 ? "Hors couverture radar" : "");
    };
    mask.on("load", () => {
      mask.setOpacity(0.5);
      check();
    });
    mask.on("error", () => setCoverage("Couverture inconnue"));
    area.map.on("moveend", check);
    return () => {
      area.map.off("moveend", check);
      mask.off("load error").setOpacity(0);
      const fade = mask
        .getElement()
        ?.getAnimations?.()
        .find((a) => "transitionProperty" in a && a.transitionProperty === "opacity");
      if (fade)
        void fade.finished.then(
          () => mask.remove(),
          () => mask.remove(),
        );
      else mask.remove();
    };
  }, [area, host]);

  useEffect(() => {
    if (!area || !frame || !url) return;
    const cache = images.current;
    let layer: ImageOverlay;
    let timer: number;
    const failure = () => {
      window.clearTimeout(timer);
      layer.off("load error").remove();
      setFailed(true);
      timer = window.setTimeout(load, 60_000);
    };
    const show = () => {
      window.clearTimeout(timer);
      setFailed(false);
      setShown({ time: frame.time, url });
      // Garder uniquement la dernière séquence en mémoire, y compris si le
      // navigateur a désactivé son cache. Aucun nouvel appel à chaque boucle.
      cache.delete(url);
      cache.forEach((image) => image.setOpacity(0));
      cache.set(url, layer);
      layer.setOpacity(0.84);
      const oldest = cache.keys().next().value;
      if (cache.size > 13 && oldest) {
        cache.get(oldest)?.remove();
        cache.delete(oldest);
      }
    };
    const load = () => {
      const cached = cache.get(url);
      if (cached) {
        layer = cached;
        layer.addTo(area.map);
        show();
        return;
      }
      // Si le réseau est lent, réutiliser aussi le téléchargement en cours.
      if (queued.current?.url === url) {
        layer = queued.current.layer;
        queued.current = null;
        const image = layer.getElement();
        if (image?.complete) {
          if (image.naturalWidth) return show();
          layer.remove();
          layer = area.overlay(url);
        }
      } else layer = area.overlay(url);
      timer = window.setTimeout(failure, 12_000);
      layer.on("error", failure);
      layer.on("load", show);
    };
    load();
    return () => {
      window.clearTimeout(timer);
      layer.off("load error");
      if (!cache.has(url)) layer.remove();
    };
  }, [area, frame, url]);
  // Préparer une seule image d'avance pendant la lecture. Le masque et la
  // dernière observation restent visibles jusqu'au chargement de la suivante.
  useEffect(() => {
    const upcoming = area && next && ready && !failed ? next.path + area.path + "/2/1_0.png" : undefined;
    if (queued.current?.url === upcoming) return;
    queued.current?.layer.remove();
    queued.current =
      area && upcoming && !images.current.has(upcoming)
        ? { url: upcoming, layer: area.overlay(upcoming) }
        : null;
  }, [area, next, ready, failed]);
  return { shown: shown?.time, ready, failed, coverage };
}

type Props = { place: Place; passive?: boolean; animate?: boolean; light?: boolean };

function RadarView({
  place,
  passive = false,
  animate = true,
  light = false,
  camera,
  expanded,
  toggle,
  frames,
  delayed,
  playing,
  setPlaying,
  selected,
  select,
}: Props & {
  camera: RefObject<Camera>;
  expanded: boolean;
  toggle: () => void;
  frames: Frame[];
  delayed: boolean;
  playing: boolean;
  setPlaying: (value: boolean) => void;
  selected: number | null;
  select: (time: number | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const { map, mapError, zoom, area } = useMap(root, camera, place, passive, animate, expanded);
  const target = frames.find((entry) => entry.time === selected) ?? frames.at(-1);
  const latest = frames.at(-1)?.time;
  const index = Math.max(
    0,
    frames.findIndex((entry) => entry === target),
  );
  const next = frames[index + 1] ?? frames[0];
  const { shown, ready, failed, coverage } = useOverlay(area, target, visible && playing ? next : undefined);
  const formatter = useMemo(
    () =>
      new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: place.timezone || undefined,
      }),
    [place.timezone],
  );
  const clock = (time?: number) => (time ? formatter.format(time * 1000) : "––:––");

  useEffect(() => {
    let intersects = false;
    const update = () => setVisible(intersects && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      update();
    });
    if (root.current) observer.observe(root.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (!visible || !playing || failed || !ready || !next || frames.length < 2) return;
    const timer = window.setTimeout(() => select(next.time), shown === latest ? 2800 : 680);
    return () => window.clearTimeout(timer);
  }, [visible, playing, failed, ready, shown, next, latest, frames.length, select]);

  const status = mapError
    ? "Carte indisponible"
    : failed || (!latest && delayed)
      ? "Radar indisponible"
      : delayed
        ? "Images anciennes"
        : coverage;
  const label = expanded ? "Réduire la carte" : "Agrandir la carte";
  const running = visible && playing && !!shown && !status;
  // En lecture automatique, attendre le chargement effectif de la nouvelle
  // image avant de déplacer le curseur. Le déplacement manuel reste immédiat.
  const shownIndex = frames.findIndex((entry) => entry.time === shown);
  const position = playing && shownIndex >= 0 ? shownIndex : index;
  const steps = Math.max(1, frames.length - 1);
  return (
    <div
      className="hw-radar"
      data-light={light}
      data-passive={passive}
      data-animate={animate}
      data-running={running}
      inert={passive}
    >
      <div className="hw-radar-map" ref={root} aria-label={"Radar autour de " + place.name} />
      <div className="hw-radar-top">
        <div className="hw-radar-stamp" title="Heure de l’image radar">
          <span aria-hidden="true" />
          <time key={shown} dateTime={shown ? new Date(shown * 1000).toISOString() : undefined}>
            {clock(shown)}
          </time>
          {shown && latest && shown < latest && <small>−{Math.round((latest - shown) / 60)} min</small>}
        </div>
        {status && (
          <span className="hw-radar-warning" role="status">
            {status}
          </span>
        )}
      </div>
      {!passive && (
        <div className="hw-radar-tools">
          <button type="button" onClick={toggle} title={label} aria-label={label}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            type="button"
            onClick={() => map.current?.zoomIn()}
            disabled={zoom >= 11}
            title="Zoom avant"
            aria-label="Zoom avant"
          >
            <Plus />
          </button>
          <button
            type="button"
            onClick={() => map.current?.zoomOut()}
            disabled={zoom <= 4}
            title="Zoom arrière"
            aria-label="Zoom arrière"
          >
            <Minus />
          </button>
          <button
            type="button"
            onClick={() => {
              const center: [number, number] = [place.lat, place.lon];
              const view = map.current;
              if (!view) return;
              if (animate && !view.getCenter().equals(center)) view.flyTo(center, 8, { duration: 0.85 });
              else view.setView(center, 8, { animate });
            }}
            title="Recentrer"
            aria-label="Recentrer"
          >
            <LocateFixed />
          </button>
        </div>
      )}
      <div className="hw-radar-bottom">
        <div className="hw-radar-key">
          <span title="Réflectivité radar de 15 à 60 dBZ. Les zones assombries sont hors couverture.">
            Faible <i /> Forte
          </span>
          <span className="hw-radar-credit">
            <a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">
              RainViewer
            </a>{" "}
            ·{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap
            </a>
          </span>
        </div>
        {!passive && (
          <div className="hw-radar-playback">
            <button
              type="button"
              aria-label={playing ? "Suspendre le radar" : "Animer le radar"}
              disabled={frames.length < 2}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <span>{clock(frames[0]?.time)}</span>
            <div
              className="hw-radar-slider"
              data-forward={playing && !!shown}
              style={
                {
                  "--hw-radar-fraction": position / steps,
                  "--hw-radar-step": 100 / steps + "%",
                } as CSSProperties
              }
            >
              <span aria-hidden="true" />
              <input
                type="range"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={position}
                disabled={!frames.length}
                aria-label="Heure de l’image radar"
                aria-valuetext={clock(frames[position]?.time)}
                onChange={(event) => {
                  setPlaying(false);
                  select(frames[event.currentTarget.valueAsNumber].time);
                }}
              />
            </div>
            <span>{clock(latest)}</span>
            <button
              type="button"
              aria-label="Dernière image"
              title="Dernière image"
              disabled={!latest}
              onClick={() => {
                setPlaying(false);
                select(null);
              }}
            >
              <ChevronLast />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function openDialog(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
}

function RadarPanel(props: Props) {
  const { place, animate = true } = props;
  const { frames, delayed } = useRadar();
  const camera = useRef<Camera>({ center: [place.lat, place.lon], zoom: 8 });
  const [expanded, setExpanded] = useState(false);
  const [atlas, setAtlas] = useState(false);
  const [fallback, setFallback] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [mount, setMount] = useState<HTMLDivElement>();
  // Le même canevas WebGL change de conteneur. Garder la caméra, le curseur
  // de lecture et les tuiles en cours de chargement lors de l’agrandissement.
  useLayoutEffect(() => {
    const node = document.createElement("div");
    node.className = "hw-atlas-mounted";
    setMount(node);
    return () => node.remove();
  }, []);
  useLayoutEffect(() => {
    if (!mount || fallback) return;
    const target = atlas ? dialog.current : slot.current;
    if (!target) return;
    target.appendChild(mount);
    if (atlas && dialog.current && !dialog.current.open) dialog.current.showModal();
    return () => {
      mount.remove();
    };
  }, [mount, atlas, fallback]);
  const [monitored, setMonitored] = useState<Place>();
  useEffect(() => {
    const url = new URL(location.href);
    if (!props.passive && url.searchParams.get("radar") === "1") {
      if (url.searchParams.get("monitored") === "1") {
        void browserDevice()
          .then(async (subscription) => {
            if (!subscription) return;
            const device = await api<DeviceState>("/state", { subscription });
            if (device.active) setMonitored(device.settings.place);
          })
          .catch(() => {})
          .finally(() => setAtlas(true));
      } else setAtlas(true);
      url.searchParams.delete("monitored");
      url.searchParams.delete("radar");
      history.replaceState(history.state, "", url);
    }
  }, [props.passive]);
  const close = () => {
    setAtlas(false);
    setMonitored(undefined);
  };
  const open = () => {
    if (fallback) setExpanded(true);
    else setAtlas(true);
  };
  const classic = () => {
    setFallback(true);
    setExpanded(atlas);
    close();
  };
  const [playing, setPlaying] = useState(animate);
  const [selected, select] = useState<number | null>(null);
  const view = (
    <RadarView
      {...props}
      camera={camera}
      frames={frames}
      delayed={delayed}
      expanded={expanded}
      toggle={() => (expanded ? setExpanded(false) : open())}
      playing={playing}
      setPlaying={setPlaying}
      selected={selected}
      select={select}
    />
  );
  return (
    <>
      <h2>
        <Radar size={19} />
        {props.passive ? (
          <>
            {fallback ? "Radar des précipitations" : "Radar météo"}{" "}
            <small>{fallback ? "2 dernières heures" : "Carte 3D"}</small>
          </>
        ) : (
          <>
            <span>
              Radar <span className="hw-radar-long">{fallback ? "des précipitations" : "météo"}</span>
            </span>
            <button className="hw-atlas-launch" onClick={open} aria-haspopup="dialog">
              {fallback ? <Maximize2 size={16} /> : <Box size={16} />}
              {fallback ? "Agrandir" : "Radar 3D"}
            </button>
          </>
        )}
      </h2>
      <div className="hw-radar-slot">
        {!fallback && <div ref={slot} className="hw-atlas-inline" inert={!!props.passive} />}
        {!fallback &&
          mount &&
          createPortal(
            <Atlas
              key={[monitored?.lat, monitored?.lon, props.light].join("/")}
              place={monitored ?? place}
              animate={animate}
              light={!!props.light}
              frames={frames}
              delayed={delayed}
              preview={!atlas}
              passive={!!props.passive}
              expand={open}
              classic={classic}
            />,
            mount,
          )}
        {!fallback && atlas && (
          <dialog
            className="hw-radar-dialog hw-atlas-dialog"
            ref={dialog}
            aria-label="Radar 3D"
            onCancel={close}
          >
            <button
              className="hw-atlas-close"
              type="button"
              aria-label="Fermer le radar"
              title="Fermer le radar"
              onClick={close}
            >
              <X size={20} />
            </button>
          </dialog>
        )}
        {fallback &&
          (expanded ? (
            <dialog
              className="hw-radar-dialog"
              ref={openDialog}
              aria-label="Radar de précipitations"
              onCancel={() => setExpanded(false)}
            >
              {view}
            </dialog>
          ) : (
            view
          ))}
      </div>
    </>
  );
}

export function RadarMap(props: Props) {
  const { place, animate = true, passive = false } = props;
  return <RadarPanel key={[place.lat, place.lon, animate, passive].join("/")} {...props} />;
}
