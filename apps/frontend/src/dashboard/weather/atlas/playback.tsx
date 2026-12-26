import type { Map as LibreMap } from "maplibre-gl";
import { useEffect, useState, type CSSProperties } from "react";
import { ChevronFirst, ChevronLast, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import type { Frame } from "../radar";
import { local } from "../format";
import type { Patch, Settings } from "./preferences";
import { usePrecipitation } from "./precipitation";
import { OVERLAY_BEFORE } from "./style";
import "./playback-preview.css";

export function Playback({
  map,
  frames,
  delayed,
  zone,
  animate,
  cfg,
  patch,
  preview = false,
  passive = false,
  suspended = false,
}: {
  map: LibreMap | null;
  frames: Frame[];
  delayed: boolean;
  zone: string;
  animate: boolean;
  cfg: Settings;
  patch: Patch;
  preview?: boolean;
  passive?: boolean;
  suspended?: boolean;
}) {
  const [manual, set] = useState<number | null>(null);
  const [playing, play] = useState(animate);
  const [hidden, hide] = useState(() => typeof document !== "undefined" && document.hidden);
  const last = frames.length - 1;
  const i =
    manual == null
      ? last
      : Math.max(
          0,
          frames.findIndex((f) => f.time === manual),
        );
  const frame = frames[i],
    next = frames[i === last ? 0 : i + 1];
  const run = cfg.rain && playing && !hidden && !suspended && frames.length > 1;
  useEffect(() => {
    if (!animate) play(false);
  }, [animate]);
  const { shown, error, loading, coverage, paused } = usePrecipitation(
    map,
    OVERLAY_BEFORE,
    cfg.rain ? frame : undefined,
    cfg.rainOpacity / 100,
    animate,
    run ? next : undefined,
  );
  const pos =
    playing && shown
      ? Math.max(
          0,
          frames.findIndex((f) => f.time === shown),
        )
      : i;
  const clock = (sec?: number | null) => (sec ? local(sec * 1000, zone) : "––:––");
  const ratio = Math.max(0, pos / Math.max(1, last)) * 100;
  useEffect(() => {
    function change() {
      hide(document.hidden);
    }
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => {
    if (!run || !shown || error || frame?.time !== shown || !next) return;
    const timer = window.setTimeout(() => set(next.time), (i === last ? 2600 : 950) / cfg.speed);
    return () => window.clearTimeout(timer);
  }, [run, shown, error, frame, i, last, next, cfg.speed]);
  function seek(n: number) {
    play(false);
    set(frames[n]?.time ?? null);
  }
  if (!cfg.rain) return null;
  const status =
    !frames.length && delayed
      ? "Radar indisponible"
      : paused
        ? "En attente de tuiles"
        : error
          ? "Nouvel essai en cours"
          : delayed
            ? "Radar en retard"
            : coverage;
  if (preview || passive) {
    const age = shown && frames[last] ? Math.round((frames[last].time - shown) / 60) : 0;
    const notice = status || (!shown || (loading && !playing) ? "Chargement…" : "");
    const message = notice && (
      <span className="at-pv-notice" role="status" title={notice}>
        {notice}
      </span>
    );
    return (
      <div
        className="at-preview-playback"
        data-passive={passive}
        data-running={run}
        data-notice={!!notice}
        role="group"
        aria-label="Radar des précipitations"
      >
        {!passive && (
          <button
            type="button"
            className="at-pv-play"
            aria-label={playing ? "Suspendre le radar" : "Animer le radar"}
            disabled={last < 1}
            onClick={() => play(!playing)}
          >
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
        )}
        <div className="at-pv-time">
          <time key={shown} dateTime={shown ? new Date(shown * 1000).toISOString() : undefined}>
            {clock(shown)}
          </time>
          <small>{age > 0 ? "−" + age + " min" : shown ? "Dernière" : "Radar"}</small>
        </div>
        {passive ? (
          <div className="at-pv-key">
            {message}
            <div role="img" aria-label="Intensité de la pluie, de faible à forte">
              Faible <i /> Forte
            </div>
          </div>
        ) : (
          <>
            <div
              className="at-pv-slider"
              style={
                {
                  "--pv-fraction": ratio / 100,
                  "--pv-step": 100 / Math.max(1, last) + "%",
                } as CSSProperties
              }
            >
              <div aria-hidden="true">
                <i />
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, last)}
                disabled={last < 1}
                value={Math.max(0, pos)}
                aria-label="Heure de l’image radar"
                aria-valuetext={clock(frames[pos]?.time)}
                onChange={(e) => seek(e.currentTarget.valueAsNumber)}
              />
              <span>
                <span aria-hidden="true">{clock(frames[0]?.time)}</span>
                {message}
                <span aria-hidden="true">{clock(frames[last]?.time)}</span>
              </span>
            </div>
            <button
              type="button"
              className="at-pv-latest"
              aria-label="Dernière image"
              title="Dernière image"
              disabled={last < 0 || (i >= last && !playing)}
              onClick={() => seek(last)}
            >
              <ChevronLast size={17} />
            </button>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="at-playback at-glass">
      <div className="at-controls">
        <button className="at-skip" aria-label="Première image" disabled={i <= 0} onClick={() => seek(0)}>
          <ChevronFirst size={17} />
        </button>
        <button aria-label="Image précédente" disabled={i <= 0} onClick={() => seek(i - 1)}>
          <SkipBack size={15} />
        </button>
        <button
          aria-label={playing ? "Suspendre le radar" : "Animer le radar"}
          className="at-play"
          disabled={last < 1}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button aria-label="Image suivante" disabled={i >= last} onClick={() => seek(i + 1)}>
          <SkipForward size={15} />
        </button>
        <button
          aria-label="Dernière image"
          title="Dernière image"
          disabled={i >= last && !playing}
          onClick={() => seek(last)}
        >
          <ChevronLast size={17} />
        </button>
        <button
          className="at-speed"
          aria-label="Vitesse de lecture"
          onClick={() => patch({ speed: cfg.speed === 1 ? 2 : cfg.speed === 2 ? 0.5 : 1 })}
        >
          {String(cfg.speed).replace(".", ",")}×
        </button>
      </div>
      <div className="at-track">
        <div>
          <time>{clock(shown)}</time>
          <span>{status || (!shown || (loading && !playing) ? "Chargement du radar" : "Échos radar")}</span>
          {shown && frames[last] && (
            <b>
              {shown === frames[last].time
                ? "Dernière image"
                : "−" + Math.round((frames[last].time - shown) / 60) + " min"}
            </b>
          )}
        </div>
        <input
          type="range"
          min="0"
          max={Math.max(1, last)}
          disabled={last < 1}
          step="1"
          value={Math.max(0, pos)}
          aria-label="Heure de l’image radar"
          aria-valuetext={clock(frames[pos]?.time)}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
          style={{ background: "linear-gradient(90deg, #51e7ce " + ratio + "%, #425a72 " + ratio + "%)" }}
        />
        <div aria-hidden="true">
          {frames.map((f, n) =>
            n % 3 === 0 || n === last ? <span key={f.time}>{clock(f.time)}</span> : null,
          )}
        </div>
      </div>
    </div>
  );
}
