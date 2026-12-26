"use client";
import { useRef, useState, useEffect, type ReactNode } from "react";
import {
  Box,
  Camera,
  Compass,
  Layers,
  LocateFixed,
  Maximize2,
  MapPin,
  Minus,
  Pause,
  Plus,
  Radar,
  Search,
  X,
} from "lucide-react";
import type { Frame, Place } from "../radar";
import { searchPlaces, type Place as City } from "../data";
import { useAtlas, useStyle, useTarget } from "./engine";
import { fields } from "./fields";
import { useSettings } from "./preferences";
import { useModel } from "./model";
import { Panel } from "./panel";
import { Playback } from "./playback";
import { Credits, Legend, Readout } from "./readout";
import { WindFlow } from "./wind";
import "maplibre-gl/dist/maplibre-gl.css";
import "./atlas.css";
import "./preview.css";

type Props = {
  place: Place;
  animate: boolean;
  light: boolean;
  frames: Frame[];
  delayed: boolean;
  classic: () => void;
  preview: boolean;
  passive: boolean;
  expand: () => void;
};
const scales = [
  ["Continent", 3.9],
  ["Pays", 5.5],
  ["Région", 7.6],
  ["Ville", 11.6],
  ["Quartier", 15.6],
] as const;
function Tool({
  name,
  click,
  children,
  pressed,
  disabled,
}: {
  name: string;
  click: () => void;
  children: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button aria-pressed={pressed} aria-label={name} title={name} onClick={click} disabled={disabled}>
      {children}
    </button>
  );
}
function Find({ go, close }: { go: (p: City) => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, set] = useState("");
  const [places, list] = useState<City[]>([]);
  const [busy, wait] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    list([]);
    if (q.trim().length < 2) {
      wait("");
      return;
    }
    const c = new AbortController();
    wait("Recherche…");
    const t = setTimeout(async () => {
      try {
        const results = await searchPlaces(q.trim(), c.signal);
        if (!c.signal.aborted) {
          list(results);
          wait(results.length ? "" : "Aucun lieu trouvé.");
        }
      } catch {
        if (!c.signal.aborted) wait("Recherche indisponible");
      }
    }, 350);
    return () => {
      c.abort();
      clearTimeout(t);
    };
  }, [q]);
  return (
    <dialog ref={ref} className="at-find at-glass" onCancel={close} aria-label="Explorer une ville">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (places[0]) go(places[0]);
        }}
      >
        <Search size={19} />
        <input
          autoFocus
          aria-label="Rechercher une ville"
          placeholder="Rechercher une ville"
          value={q}
          maxLength={100}
          onChange={(e) => set(e.target.value)}
        />
        <button type="button" aria-label="Annuler" onClick={close}>
          <X size={20} />
        </button>
      </form>
      <p>{busy || "Exploration de la carte · La ville du tableau de bord reste inchangée."}</p>
      {places.map((p, i) => (
        <button key={i} onClick={() => go(p)}>
          <MapPin size={16} />
          {p.name} <small>{[p.region, p.country].filter(Boolean).join(" · ")}</small>
        </button>
      ))}
    </dialog>
  );
}

export default function Atlas({
  place,
  light,
  animate,
  frames,
  delayed,
  classic,
  preview,
  passive,
  expand,
}: Props) {
  const node = useRef<HTMLDivElement>(null);
  const [cfg, patch] = useSettings();
  const { map, failed, warning, camera, ringSize, point, setPoint, orbit, spin } = useAtlas(
    node,
    place,
    light,
    cfg.tilt,
    animate,
    passive,
  );
  useStyle(map, cfg, animate);
  const [panel, show] = useState(() => window.innerWidth > 890 && window.innerHeight > 540);
  const [search, find] = useState(false);
  const [focus, center] = useState(place);
  useTarget(map, focus, ringSize, animate);
  const [outside, setOutside] = useState(false);
  const suspended = preview && outside;
  useEffect(() => {
    if (!node.current || !preview) return;
    const visibility = new IntersectionObserver(([entry]) => setOutside(!entry.isIntersecting));
    visibility.observe(node.current);
    return () => visibility.disconnect();
  }, [preview]);
  useEffect(() => {
    if (preview) {
      spin(false);
      find(false);
    }
    if (!map || passive) return;
    // Laisser le défilement de la page au navigateur dans la carte intégrée.
    if (preview) {
      map.scrollZoom.disable();
      map.touchZoomRotate.disable();
      map.touchPitch.disable();
      if (matchMedia("(pointer:coarse)").matches) map.dragPan.disable();
      map.doubleClickZoom.disable();
    } else {
      map.scrollZoom.enable();
      map.touchZoomRotate.enable();
      map.touchPitch.enable();
      map.dragPan.enable();
      map.doubleClickZoom.enable();
    }
  }, [map, preview, passive, spin]);
  useEffect(() => {
    if (failed && preview) classic();
  }, [failed, preview, classic]);
  const field = fields.find((f) => f.id === cfg.field);
  const { grid, flow, busy, error, visible } = useModel(map, field, cfg.wind, cfg.opacity, animate, focus);
  const zone = focus.timezone || place.timezone || "Europe/Paris";
  const floating =
    error || warning || (!map ? "Chargement de la carte…" : busy ? "Actualisation météo…" : "");
  const tilted = camera.pitch > 5;
  const [preset, choose] = useState("Région");
  const target = point ?? { lng: focus.lon, lat: focus.lat };
  function move(run: () => void) {
    if (orbit) {
      spin(false);
      requestAnimationFrame(run);
    } else run();
  }
  function fly(p: Place, zoom: number, preserveProbe = false) {
    move(() =>
      map?.flyTo({
        center: [p.lon, p.lat],
        zoom,
        bearing: cfg.tilt ? -20 : 0,
        pitch: cfg.tilt ? (zoom > 13 ? 60 : zoom < 6 ? 28 : 46) : 0,
        duration: animate ? 1950 : 0,
        curve: 1.35,
      }),
    );
    if (!preserveProbe) setPoint(null);
    center(p);
  }
  const credits = (
    <Credits
      photo={cfg.photo}
      model={!!visible || cfg.wind}
      cam={visible?.group === "Air" || visible?.group === "Pollens"}
      terrain={cfg.terrain}
      rain={cfg.rain}
    />
  );
  if (failed)
    return (
      <div className="at-failed">
        <Box size={38} />
        <strong>La carte 3D est indisponible</strong>
        <p>Vérifie la connexion et la prise en charge de WebGL 2.</p>
        <button onClick={classic}>Afficher le radar 2D</button>
      </div>
    );
  return (
    <div
      className="atlas"
      data-open={!preview && panel}
      data-preview={preview}
      data-passive={passive}
      data-light={light}
      data-orbit={orbit}
      data-photo={cfg.photo}
      data-animate={animate}
    >
      <div
        ref={node}
        className="at-map"
        aria-label={passive ? "Carte météo" : "Carte interactive · cliquer pour sonder la météo"}
      />
      {map && (
        <WindFlow
          map={map}
          grid={suspended ? undefined : flow}
          animate={animate}
          light={light && !cfg.photo}
        />
      )}
      <div className="at-shade" />
      {!preview && (
        <>
          <div className="at-head">
            <button
              className="at-location at-glass"
              onClick={() => find(true)}
              aria-label={"Explorer une ville · " + focus.name}
            >
              <span>
                <Radar size={24} />
              </span>
              <div>
                <small>Radar 3D</small>
                <strong>{focus.name}</strong>
              </div>
              <Search size={17} />
            </button>
            <div className="at-scales at-glass">
              {scales.map(([name, z]) => (
                <button
                  key={name}
                  aria-pressed={name === preset && Math.abs(camera.zoom - z) < 0.45}
                  onClick={() => {
                    choose(name);
                    fly(focus, z, true);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="at-actions">
              <button
                title={animate ? "Survol cinématique" : "Animations désactivées"}
                aria-label="Survol cinématique"
                disabled={!map || !animate}
                aria-pressed={orbit}
                className="at-flight at-glass"
                onClick={() => spin(!orbit)}
              >
                {orbit ? <Pause size={17} /> : <Camera size={18} />}
                <span>{orbit ? "Pause" : "Survol"}</span>
              </button>
            </div>
          </div>
          {panel && !orbit ? (
            <Panel
              cfg={cfg}
              patch={patch}
              field={field}
              close={() => show(false)}
              light={light}
              zoom={camera.zoom}
              ringSize={ringSize}
            />
          ) : (
            <button
              className="at-expand at-glass"
              onClick={() => {
                spin(false);
                show(true);
              }}
            >
              <Layers size={17} /> Couches <small>{fields.length}</small>
            </button>
          )}
        </>
      )}
      {!passive && (
        <div className={preview ? "at-preview-tools at-glass" : "at-toolbar at-glass"}>
          {preview ? (
            <Tool name="Agrandir la carte" click={expand}>
              <Maximize2 />
            </Tool>
          ) : (
            <>
              <Tool
                name="Orienter au nord"
                click={() => move(() => map?.resetNorth({ duration: animate ? 620 : 0 }))}
              >
                <Compass size={23} style={{ transform: "rotate(" + (-camera.angle - 45) + "deg)" }} />
              </Tool>
              <Tool
                name={tilted ? "Passer en 2D" : "Passer en 3D"}
                pressed={tilted}
                click={() => {
                  patch({ tilt: !tilted });
                  move(() =>
                    map?.easeTo({
                      pitch: tilted ? 0 : 52,
                      bearing: tilted ? 0 : -20,
                      duration: animate ? 870 : 0,
                    }),
                  );
                }}
              >
                <b>{tilted ? "3D" : "2D"}</b>
              </Tool>
            </>
          )}
          <Tool
            name="Zoom avant"
            disabled={camera.zoom >= 17.49}
            click={() => move(() => map?.zoomIn({ duration: animate ? 440 : 0 }))}
          >
            <Plus />
          </Tool>
          <Tool
            name="Zoom arrière"
            disabled={camera.zoom < 2.41}
            click={() => move(() => map?.zoomOut({ duration: animate ? 440 : 0 }))}
          >
            <Minus />
          </Tool>
          <Tool
            name={"Recentrer · " + place.name}
            click={() => {
              choose("Région");
              fly(place, 7.6);
            }}
          >
            <LocateFixed />
          </Tool>
        </div>
      )}
      {!preview && (
        <div className="at-pitch at-glass">
          <Box size={15} />
          <input
            type="range"
            min="0"
            max="70"
            value={camera.pitch}
            aria-label="Inclinaison de la carte"
            onChange={(e) => {
              const pitch = e.currentTarget.valueAsNumber;
              move(() => map?.setPitch(pitch));
              if (pitch > 5 !== cfg.tilt) patch({ tilt: pitch > 5 });
            }}
          />
          <span>{camera.pitch}°</span>
        </div>
      )}
      <section className={preview ? "at-preview-info" : "at-info"} aria-label="Sonde météo">
        {floating && (!preview || !!error || !!warning || (!grid && !flow)) && (
          <div className="at-alert at-glass" role="status" data-loading={!error && !warning}>
            {floating}
          </div>
        )}
        {(point || grid || flow) && (
          <Readout
            {...{ grid, flow, zone }}
            field={visible}
            preview={preview}
            point={target}
            onClose={point ? () => setPoint(null) : undefined}
          />
        )}
      </section>
      <div className={preview ? "at-preview-bottom" : "at-foot"}>
        {!preview && <Legend field={visible} grid={grid} rain={cfg.rain} zone={zone} />}
        <Playback {...{ frames, delayed, zone, animate, cfg, patch, map, preview, passive, suspended }} />
        {preview && credits}
      </div>
      {!preview && credits}
      {!preview && search && (
        <Find
          close={() => find(false)}
          go={(p) => {
            find(false);
            choose("Ville");
            fly(p, 11.6);
          }}
        />
      )}
    </div>
  );
}
