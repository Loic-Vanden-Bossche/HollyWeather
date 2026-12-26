import { useMemo, useRef, useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Info,
  Lightbulb,
  Maximize2,
  Minus,
} from "lucide-react";
import { metrics, type Key, type Bucket, type Point } from "@hollyweather/shared";
import { Select } from "./select";
import { onScreen } from "./motion";
import { metricOption, metricOptions } from "./metric-options";
import { Range } from "./range";
import type { Station } from "../use-station";
import { color, format, formatThreshold, menu, short, styles, time } from "../metrics";
import { thresholdRules } from "../thresholds";
import { lowerBound } from "../plot/series";
import { plotStyle } from "../plot/style";
import { watch } from "../plot/scheduler";
import { guides } from "../metric-guides";
import type { Open, View } from "../model";

export const Chart = dynamic(() => import("./chart"), {
  ssr: false,
  loading: () => <div className="plot" />,
});
type Points = (Point | Bucket)[];
const empty: Points = [];
export function usePoints(station: Station, metric: Key) {
  const all = station.series[metric] ?? empty;
  const cutoff = station.window.fixed ? 0 : station.now - station.window.duration;
  const first = lowerBound(all, cutoff);
  return useMemo(() => (first === all.length ? empty : first ? all.slice(first) : all), [first, all]);
}

type DisplayProps = { metric: Key; value?: number; animate: boolean; station: Station };

// Le même tick que le canvas, sans refaire le rendu React à chaque image.
export function Digits({ metric, value, animate, station }: DisplayProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const current = useRef(station.display);
  const enabled = animate && !station.window.fixed && !!metrics[metric].interval && station.fresh(metric);
  useLayoutEffect(() => {
    current.current = station.display;
  });
  useLayoutEffect(() => {
    const node = ref.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function render(tick: number) {
      const live = enabled && !reduced.matches && current.current(metric, tick);
      const text = format(metric, live ? live.value : value);
      if (node.textContent !== text) node.textContent = text;
      return enabled && !reduced.matches ? 0 : Infinity;
    }
    render(performance.now());
    if (!enabled) return;
    const scheduler = watch(node, render, () => {});
    reduced.addEventListener("change", scheduler.wake);
    return () => {
      reduced.removeEventListener("change", scheduler.wake);
      scheduler.destroy();
    };
  }, [enabled, metric, value]);
  return <span className="digits" ref={ref} />;
}

function Value(props: DisplayProps) {
  const { metric } = props;
  const unit = metrics[metric].unit;
  const reserve = plotStyle.slots[unit] ?? format(metric, 22);
  return (
    <>
      <span className="digit-slot" data-reserve={reserve}>
        <Digits {...props} />
      </span>{" "}
      <small>{unit}</small>
    </>
  );
}

function Delta({ metric, points }: { metric: Key; points: Points }) {
  if (points.length < 2) return null;
  const delta = Number((points.at(-1)![1] - points[0][1]).toFixed(metrics[metric].decimals));
  const Arrow = delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  const unit = metrics[metric].unit;
  return (
    <span className="delta flex items-center" title="Écart depuis le premier relevé visible">
      <Arrow size={16} strokeWidth={2.2} />
      {delta === 0 ? "Stable" : format(metric, delta, true) + (unit === "indice" ? " pts" : " " + unit)}
    </span>
  );
}

export function Card({
  item,
  station,
  options,
  update,
  open,
}: View & Open & { item: (typeof menu)[number] }) {
  const id = item.options[0];
  const key = options.cards[id] ?? id;
  const { icon: Icon } = styles[key];
  const points = usePoints(station, key);
  const value = station.window.fixed ? points.at(-1)?.[1] : station.latest[key]?.[1];
  const latest = station.latest[key];
  return (
    <article className="panel card" style={color(key)} ref={onScreen}>
      <div className="card-title flex items-center">
        <span className="symbol">
          <Icon size={20} />
        </span>
        <h3>{item.title}</h3>
        {item.options.length > 1 ? (
          <Select
            variant="mini"
            name={"Mesure · " + item.title}
            value={key}
            items={item.options.map((k) => metricOption(k, true))}
            onChange={(next) => update({ cards: { ...options.cards, [id]: next } })}
          />
        ) : (
          <span className="abbr">{short[key]}</span>
        )}
        <button
          className="expand icon-btn"
          title="Agrandir"
          aria-label={"Agrandir · " + item.title}
          onClick={() => open(key)}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <div key={key} className="card-data flex items-center justify-between">
        <button className="reading" onClick={() => open(key)}>
          <Value metric={key} value={value} animate={options.animate} station={station} />
        </button>
        {station.window.fixed || station.fresh(key) ? (
          <Delta metric={key} points={points} />
        ) : (
          <span className="stale">{latest ? "Relevé à " + time(latest[0]) : "En attente"}</span>
        )}
      </div>
      <Chart metric={key} data={points} station={station} options={options} />
      {guides[key].hint && (
        <button
          className="metric-hint flex items-center"
          onClick={() => open(key)}
          aria-label={`Comprendre la mesure · ${metrics[key].label}. ${guides[key].hint}`}
        >
          <Info size={15} />
          {guides[key].hint}
          <ChevronRight className="ml-auto" size={15} />
        </button>
      )}
    </article>
  );
}

function MetricGuide({ metric }: { metric: Key }) {
  const { definition, interpretation, source } = guides[metric];
  return (
    <section className="metric-guide" aria-label={`Comprendre la mesure · ${metrics[metric].label}`}>
      <div>
        <h3>
          <BookOpen size={16} />
          Ce que mesure le capteur
        </h3>
        <p>{definition}</p>
        {source && (
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.name}
          </a>
        )}
      </div>
      <div>
        <h3>
          <Lightbulb size={16} />
          Comment lire la courbe
        </h3>
        <p>{interpretation}</p>
      </div>
    </section>
  );
}

type DetailsProps = View & { metric: Key; select: (key: Key) => void; modal?: boolean };
export function Details({ station, metric, select, options, update, modal }: DetailsProps) {
  const points = usePoints(station, metric);
  const { stats, count } = useMemo(() => {
    let min = Infinity,
      max = -Infinity,
      total = 0,
      count = 0;
    for (const point of points) {
      min = Math.min(min, point[2] ?? point[1]);
      max = Math.max(max, point[3] ?? point[1]);
      total += point[4] ?? point[1];
      count += point[5] ?? 1;
    }
    return { stats: count ? [min, total / count, max] : [], count };
  }, [points]);
  const { device, unit, interval } = metrics[metric];
  const limit = options.thresholds[metric];
  const value = station.window.fixed ? points.at(-1) : station.latest[metric];
  const recent = (station.recent[metric] ?? []).filter(
    (p) => station.window.fixed || p[0] >= station.now - station.window.duration,
  );
  return (
    <div className="detail" style={color(metric)}>
      <div className="tool flex items-center justify-between">
        <Select
          variant="sensor"
          name="Courbe à afficher"
          value={metric}
          items={metricOptions}
          onChange={select}
        />
        <Range station={station} options={options} update={update} only={metric} />
      </div>
      <div className={modal ? "" : "panel focus-chart"}>
        <MetricGuide key={metric} metric={metric} />
        <div className="stats flex items-center">
          <div>
            <p>
              {!station.window.fixed && station.fresh(metric)
                ? "Valeur actuelle"
                : value
                  ? "Relevé à " + time(value[0])
                  : metric === "distance" && !station.window.fixed
                    ? "Aucune distance valide"
                    : "Dernier relevé"}
            </p>
            <strong>
              <Value metric={metric} value={value?.[1]} animate={options.animate} station={station} />
            </strong>
          </div>
          {interval ? (
            ["Minimum", "Moyenne", "Maximum"].map((label, i) => (
              <div key={label}>
                <p>{label}</p>
                <strong>{format(metric, stats[i])}</strong>
              </div>
            ))
          ) : (
            <div>
              <p>États reçus</p>
              <strong>{count}</strong>
            </div>
          )}
        </div>
        <Chart big metric={metric} data={points} station={station} options={options} />
        <div className="details-meta flex justify-between">
          <span>
            {device} · {interval ? "environ " + interval + " s" : "sur changement d’état"}
          </span>
          <span>
            {station.step > 0 && "Dernière valeur par tranche · "}
            {count.toLocaleString("fr-FR")} relevé{count === 1 ? "" : "s"}
          </span>
        </div>
        <details className="chart-reading">
          <summary>
            {interval ? "Comment lire les statistiques ?" : "Comment lire les états du radar ?"}
          </summary>
          <p>
            {limit != null && (
              <>
                Le seuil personnel est fixé à {formatThreshold(metric, limit)}. L’orange indique qu’un relevé
                s’en approche, le rouge qu’au moins un relevé de la période l’a atteint.{" "}
                {thresholdRules[metric]?.note}{" "}
              </>
            )}
            {interval && !station.window.fixed && options.animate
              ? "En direct, l’animation interpole la courbe et le chiffre avec environ un intervalle de retard. Les relevés et les statistiques gardent les valeurs mesurées. "
              : ""}
            {interval
              ? "Le minimum et le maximum sont les deux extrêmes de la période. La moyenne donne le même poids à chaque relevé. Sur les cartes, la flèche compare le dernier point visible au premier."
              : "Le radar envoie un relevé quand son état change. Un palier haut correspond à « Oui », un palier bas à « Non ». Le compteur indique le nombre de relevés reçus, indépendamment du nombre de personnes."}
            {station.step > 0 &&
              " La courbe garde la dernière valeur de chaque tranche de temps. Les statistiques utilisent tous les relevés, même ceux qui ne sont pas visibles sur la courbe."}
          </p>
        </details>
      </div>
      {!modal && (
        <section className="panel records">
          <h2>Derniers relevés</h2>
          {!station.loading && !points.length && <p>Aucun relevé sur cette période.</p>}
          {recent
            .slice(-12)
            .reverse()
            .map(([at, v]) => (
              <div className="flex justify-between" key={at}>
                <span>{new Date(at).toLocaleDateString("fr-FR")}</span>
                <span>{time(at)}</span>
                <b>
                  {format(metric, v)} {unit}
                </b>
              </div>
            ))}
        </section>
      )}
    </div>
  );
}
