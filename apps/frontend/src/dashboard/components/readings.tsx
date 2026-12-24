import { useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Download, Maximize2, Minus } from "lucide-react";
import { instruments, keys, metrics, periods, type Key, type Period, type Point } from "@hollyweather/shared";
import type { Station } from "../use-station";
import { color, download, format, menu, short, styles, time } from "../metrics";
import type { Open, View } from "../model";

const Chart = dynamic(() => import("./chart"), { ssr: false, loading: () => <div className="plot" /> });
const empty: Point[] = [];
function usePoints(station: Station, metric: Key) {
  const all = station.series[metric] ?? empty;
  const cutoff = station.now - station.duration;
  const first = all.findIndex(([at]) => at >= cutoff);
  return useMemo(() => (first < 0 ? empty : first ? all.slice(first) : all), [first, all]);
}

type RangeProps = { station: Station; setPeriod: (period: Period) => void; only?: Key };
export function Range({ station, setPeriod, only }: RangeProps) {
  return (
    <div className="range flex items-center">
      <div className="segments flex" role="group" aria-label="Période des graphiques">
        {(Object.keys(periods) as Period[]).map((p) => (
          <button key={p} aria-pressed={p === station.period} onClick={() => setPeriod(p)}>
            {p}
          </button>
        ))}
      </div>
      <button
        title="Exporter en CSV"
        aria-label="Exporter en CSV"
        className="download icon-btn"
        onClick={() => download(station.series, station.now - station.duration, only)}
      >
        <Download size={18} />
      </button>
    </div>
  );
}

function Delta({ metric, points }: { metric: Key; points: Point[] }) {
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

export function Card({ item, station, options, open }: View & Open & { item: (typeof menu)[number] }) {
  const [key, choose] = useState<Key>(item.options[0]);
  const { icon: Icon, color: tint } = styles[key];
  const points = usePoints(station, key);
  const value = station.latest[key]?.[1];
  const unit = metrics[key].unit;
  return (
    <article className="panel card" style={color(key)}>
      <div className="card-title flex items-center">
        <span className="symbol">
          <Icon size={20} />
        </span>
        <h3>{item.title}</h3>
        {item.options.length > 1 ? (
          <label className="mini-select flex items-center">
            {short[key]}
            <ChevronDown size={13} />
            <select
              aria-label={"Mesure · " + item.title}
              value={key}
              onChange={(event) => choose(event.target.value as Key)}
            >
              {item.options.map((k) => (
                <option value={k} key={k}>
                  {short[k]}
                </option>
              ))}
            </select>
          </label>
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
      <div className="card-data flex items-center justify-between">
        <button className="reading" onClick={() => open(key)}>
          <span key={value}>{format(key, value)}</span> <small>{unit}</small>
        </button>
        {station.fresh(key) ? (
          <Delta metric={key} points={points} />
        ) : (
          <span className="stale">{value !== undefined ? "Dernier relevé" : "En attente"}</span>
        )}
      </div>
      <Chart
        metric={key}
        color={tint}
        data={points}
        duration={station.duration}
        light={options.light}
        animate={options.animate}
      />
    </article>
  );
}

type DetailsProps = View & RangeProps & { metric: Key; select: (key: Key) => void; modal?: boolean };
export function Details({ station, metric, select, options, setPeriod, modal }: DetailsProps) {
  const points = usePoints(station, metric);
  const stats = useMemo(() => {
    let min = Infinity,
      max = -Infinity,
      total = 0;
    for (const [, value] of points) {
      min = Math.min(min, value);
      max = Math.max(max, value);
      total += value;
    }
    return points.length ? [min, total / points.length, max] : [];
  }, [points]);
  const { device, unit, interval } = metrics[metric];
  const { color: tint, icon: Icon } = styles[metric];
  const value = station.latest[metric];
  return (
    <div className="detail" style={color(metric)}>
      <div className="tool flex items-center justify-between">
        <label className="sensor-picker flex items-center">
          <Icon size={22} />
          <select
            aria-label="Courbe à afficher"
            value={metric}
            onChange={(e) => select(e.target.value as Key)}
          >
            {Object.keys(instruments).map((id) => (
              <optgroup key={id} label={id}>
                {keys
                  .filter((k) => metrics[k].device === id)
                  .map((k) => (
                    <option key={k} value={k}>
                      {metrics[k].label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <Range station={station} setPeriod={setPeriod} only={metric} />
      </div>
      <div className={modal ? "" : "panel focus-chart"}>
        <div className="stats flex items-center">
          <div>
            <p>{station.fresh(metric) ? "Valeur actuelle" : "Dernier relevé"}</p>
            <strong>
              {format(metric, value?.[1])} <small>{unit}</small>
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
              <p>Changements</p>
              <strong>{points.length}</strong>
            </div>
          )}
        </div>
        <Chart
          big
          metric={metric}
          color={tint}
          data={points}
          duration={station.duration}
          light={options.light}
          animate={options.animate}
        />
        <div className="details-meta flex justify-between">
          <span>
            {device} · {interval ? "environ " + interval + " s" : "sur changement d’état"}
          </span>
          <span>
            {points.length.toLocaleString("fr-FR")} relevé{points.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      {device === "INMP441" && (
        <p className="note">
          Niveau numérique en dBFS. Le micro n’est pas calibré en dB SPL. Aucun son n’est enregistré.
        </p>
      )}
      {!modal && (
        <section className="panel records">
          <h2>Derniers relevés</h2>
          {!points.length && <p>Aucun relevé sur cette période.</p>}
          {points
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
