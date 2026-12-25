import { useLayoutEffect, useRef } from "react";
import { metrics, type Key } from "@hollyweather/shared";
import type { View } from "../model";
import type { Sample } from "../plot/series";
import { engine } from "../plot/engine";
import { styles } from "../metrics";
import { plotStyle } from "../plot/style";

type Props = Pick<View, "station" | "options"> & { metric: Key; data: Sample[]; big?: boolean };

export default function Chart({ metric, data, station, options, big = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const plot = useRef<ReturnType<typeof engine> | null>(null);
  const { period, duration, fixed } = station.window;
  const { interval, label } = metrics[metric];
  const binary = !interval;
  const fresh = !fixed && station.fresh(metric);
  const known = binary && fresh && station.latest[metric];
  // Le moteur découpe le trait au bord gauche. Le compteur reste limité à la fenêtre.
  const source = !fixed ? (station.series[metric] ?? data) : data;
  useLayoutEffect(() => {
    const instance = engine(canvas.current!, tip.current!, big);
    plot.current = instance;
    return () => instance.destroy();
  }, [big]);
  useLayoutEffect(() => {
    plot.current!.update({
      metric,
      data: source,
      span: duration,
      end: typeof period === "object" ? period.until : undefined,
      clock: station.serverNow,
      display: station.display,
      recent: station.recent[metric],
      fresh,
      step: station.step,
      gaps: station.gaps,
      color: styles[metric].color,
      light: options.light,
      animate: options.animate,
    });
  });
  const height = big ? plotStyle.detail.height : plotStyle.compact.height;
  return (
    <div
      className={"plot" + (big ? " large" : "")}
      style={{ "--plot-height": height + "px" } as React.CSSProperties}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Courbe · ${label} · ${data.length} relevés${big ? ". Flèches gauche et droite pour parcourir, Échap pour quitter." : ""}`}
        tabIndex={big ? 0 : undefined}
      />
      <div ref={tip} hidden className="plot-tooltip" role="status" />
      {station.loading && (
        <span className="plot-loading" role="status">
          Chargement…
        </span>
      )}
      {!station.loading && !data.length && !known && (
        <span className="pending">
          {fixed
            ? "Aucun relevé sur cette période"
            : binary
              ? "Aucun état connu sur cette période"
              : "En attente de mesures"}
        </span>
      )}
      {data.length === 1 && !binary && <span className="plot-single">Un relevé sur cette période</span>}
    </div>
  );
}
