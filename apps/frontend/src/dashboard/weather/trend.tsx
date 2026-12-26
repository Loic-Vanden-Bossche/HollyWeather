import { memo, useState, useRef, useEffect, useId, type CSSProperties, type PointerEvent } from "react";
import {
  ChartSpline,
  CloudRain,
  Wind,
  Droplets,
  Gauge,
  Thermometer,
  Sun,
  Cloud,
  Eye,
  Zap,
  Clock3,
} from "lucide-react";
import type { Hour } from "./data";
import { Select } from "../components/select";
import { hour, local, value, heading, calendar } from "./format";
import { SkyIcon, condition } from "./sky";
import type { WeatherView } from "./current";
import { Indicator, onScreen } from "../components/motion";

const fields = [
  ["Température", Thermometer, "temperature_2m", "°", "var(--gold)", "apparent_temperature", "Ressenti"],
  ["Précipitations", CloudRain, "precipitation", " mm", "var(--blue)", "rain", "Pluie"],
  ["Vent", Wind, "wind_speed_10m", " km/h", "var(--mint)", "wind_gusts_10m", "Rafales"],
  ["Humidité", Droplets, "relative_humidity_2m", " %", "var(--blue)"],
  ["Pression", Gauge, "pressure_msl", " hPa", "var(--lilac)"],
  ["UV", Sun, "uv_index", "", "var(--gold)"],
  ["Nuages", Cloud, "cloud_cover", " %", "var(--lilac)"],
  ["Visibilité", Eye, "visibility", " km", "var(--mint)"],
  ["CAPE", Zap, "cape", " J/kg", "var(--gold)"],
] as const;

type Sample = { x: number; y: number };
// Hermite monotone. Les tangentes s’annulent aux extrema, sans dépassement entre deux heures.
function curve(points: Sample[]) {
  if (!points.length) return "";
  const slopes = points.slice(1).map((p, i) => (p.y - points[i].y) / (p.x - points[i].x));
  const tangent = points.map((_, i) => {
    const a = slopes[i - 1] ?? slopes[0],
      b = slopes[i] ?? a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  let path = "M" + points[0].x + "," + points[0].y;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      d = (b.x - a.x) / 3;
    path += " C" + [a.x + d, a.y + d * tangent[i - 1], b.x - d, b.y - d * tangent[i], b.x, b.y].join(",");
  }
  return path;
}
function segments(points: (Sample | null)[]) {
  const runs: Sample[][] = [];
  points.forEach((p, i) => {
    if (!p) return;
    if (!points[i - 1]) runs.push([]);
    runs.at(-1)!.push(p);
  });
  return runs;
}
type GraphProps = { hours: Hour[]; zone: string; field: number; passive: boolean; animate: boolean };
function Graph({ hours, zone, field, passive, animate }: GraphProps) {
  const [labelCount, setLabelCount] = useState(7);
  const [hover, setHover] = useState<number | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const id = useId();
  const [title, , main, unit, tint, secondary, secondTitle] = fields[field];
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const step = passive
        ? Math.max(50, innerHeight * 0.066)
        : hours.length > 25
          ? 117
          : unit.length >= 4
            ? 97
            : entry.contentRect.width < 600
              ? 59
              : 86;
      setLabelCount(Math.max(3, Math.min(13, Math.floor(entry.contentRect.width / step))));
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [passive, unit, hours.length]);
  const primary = hours.map((h) => h[main]);
  const other = secondary ? hours.map((h) => h[secondary]) : [];
  const all = [...primary, ...other].filter((v) => v != null);
  const count = Math.min(hours.length, [13, 9, 7, 5, 4, 3].find((n) => n <= labelCount) ?? 3);
  const indices = Array.from({ length: count }, (_, i) =>
    Math.round((i * (hours.length - 1)) / Math.max(count - 1, 1)),
  );
  const min = Math.min(...all),
    max = Math.max(...all);
  const x = (i: number) => (1000 * i) / Math.max(1, hours.length - 1);
  const y = (v: number) => (min === max ? 50 : 84 - ((v - min) / (max - min)) * 68);
  const lines = (values: (number | null)[]) =>
    segments(values.map((v, i) => (v == null ? null : { x: x(i), y: y(v) })));
  const show = (v: number | null) =>
    value(
      v != null && main === "visibility" ? v / 1000 : v,
      unit,
      main === "precipitation" ? 2 : ["uv_index", "visibility", "temperature_2m"].includes(main) ? 1 : 0,
    );
  const selected = hover != null && hours[hover];
  function move(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setHover(
      Math.max(
        0,
        Math.min(hours.length - 1, Math.round(((e.clientX - rect.left) / rect.width) * (hours.length - 1))),
      ),
    );
  }
  return (
    <div
      ref={host}
      className={animate ? "wx-graph wx-reveal" : "wx-graph"}
      style={{ "--curve": tint, "--wx-count": count } as CSSProperties}
    >
      {all.length > 0 ? (
        <>
          <div className="wx-legend">
            <span>
              {title}
              {main === "pressure_msl" ? " · niveau mer" : ""}
            </span>
            {secondTitle && other.some((v) => v != null) && <span>{secondTitle}</span>}
            <span>
              <Droplets size={14} />
              Probabilité de précipitations
            </span>
          </div>
          <div className="wx-axis">
            {indices.map((i, order) => {
              const h = hours[i];
              return (
                <div
                  className="wx-label"
                  style={{ left: x(i) / 10 + "%", animationDelay: order * 32 + "ms" }}
                  key={i}
                >
                  <span>
                    {hours.length > 25 ? local(h.time, zone, "short") + " " : ""}
                    {local(h.time, zone)}
                  </span>
                  <SkyIcon code={h.weather_code} day={h.is_day === 1} size={34} animate={false} />
                  <strong key={field}>{show(primary[i])}</strong>
                  <small>{value(h.precipitation_probability, " %")}</small>
                </div>
              );
            })}
            <div
              className="wx-plot"
              role={passive ? "img" : "slider"}
              aria-label={title + " heure par heure"}
              aria-valuemin={passive ? undefined : 0}
              aria-valuemax={passive ? undefined : hours.length - 1}
              aria-valuenow={passive ? undefined : (hover ?? 0)}
              aria-valuetext={
                passive ? undefined : local(hours[hover ?? 0].time, zone) + " · " + show(primary[hover ?? 0])
              }
              tabIndex={passive ? undefined : 0}
              onFocus={() => setHover((h) => h ?? 0)}
              onBlur={() => setHover(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  setHover(
                    Math.max(0, Math.min((hover ?? 0) + (e.key === "ArrowLeft" ? -1 : 1), hours.length - 1)),
                  );
                } else if (e.key === "Escape") setHover(null);
              }}
              onPointerMove={move}
              onPointerDown={move}
              onPointerLeave={(e) => {
                if (e.pointerType !== "touch") setHover(null);
              }}
            >
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient
                    id={id}
                    x2="0"
                    y2="1"
                    gradientUnits="userSpaceOnUse"
                    gradientTransform="scale(1 100)"
                  >
                    <stop stopColor="var(--curve)" stopOpacity=".33" />
                    <stop offset="1" stopColor="var(--curve)" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                {lines(primary).map((run, i) => (
                  <g key={i}>
                    <path
                      fill={"url(#" + id + ")"}
                      d={curve(run) + " L" + run.at(-1)!.x + " 100 H" + run[0].x + "Z"}
                    />
                    <path
                      className="wx-line"
                      d={curve(run)}
                      fill="none"
                      stroke="var(--curve)"
                      strokeWidth={2.8}
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                    />
                  </g>
                ))}
                {lines(other).map((run, i) => (
                  <path
                    key={i}
                    d={curve(run)}
                    stroke="var(--dim)"
                    fill="none"
                    strokeWidth="1.5"
                    strokeDasharray="4 5"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {indices.map((i, order) => (
                <i key={i} style={{ left: x(i) / 10 + "%" }}>
                  {primary[i] != null && (
                    <b style={{ top: y(primary[i]) + "%", animationDelay: order * 36 + "ms" }} />
                  )}
                </i>
              ))}
              {selected && hover != null && (
                <div className="wx-hair" style={{ left: x(hover) / 10 + "%" }}>
                  {primary[hover] != null && <em style={{ top: y(primary[hover]) + "%" }} />}
                  <div className={"wx-tip " + (x(hover) > 500 ? "wx-tip-left" : "")}>
                    <strong>
                      {local(selected.time, zone, "short")} · {local(selected.time, zone)}
                    </strong>
                    <span>{condition(selected.weather_code, selected.is_day === 1)}</span>
                    <b>
                      {title} {show(primary[hover])}
                    </b>
                    {secondary && (
                      <span>
                        {secondTitle} {show(other[hover])}
                      </span>
                    )}
                    <span>
                      {value(selected.precipitation, " mm", 2)} ·{" "}
                      {value(selected.precipitation_probability, " %")}
                    </span>
                    <span>
                      Vent {heading(selected.wind_direction_10m)}{" "}
                      {main !== "wind_speed_10m" && value(selected.wind_speed_10m, " km/h")}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <p className="wx-empty">{title} indisponible sur cette période</p>
      )}
    </div>
  );
}

export const Trend = memo(function Trend({
  weather: w,
  now,
  animate,
  passive = false,
}: { passive?: boolean } & WeatherView) {
  const [field, setField] = useState(0);
  const [range, setRange] = useState(24);
  const [chosen, setChosen] = useState("");
  const days = calendar(w, now);
  const day = days.find((day) => local(day.time + 12 * hour, w.timezone, "date") === chosen);
  const start = day?.time ?? w.hourly.findLast((h) => h.time <= now)?.time ?? now;
  const hours = day
    ? w.hourly.filter((h) => local(h.time, w.timezone, "date") === chosen)
    : w.hourly.filter((h) => h.time >= start).slice(0, (passive ? 12 : range) + 1);
  return (
    <section id="previsions" className="panel wx-trend" ref={onScreen}>
      <div className="wx-bar">
        <h2>
          <ChartSpline size={19} />
          Prévisions horaires
        </h2>
        {!passive && (
          <div className="wx-interval">
            <Select
              name="Jour des prévisions horaires"
              variant="date"
              value={day ? chosen : ""}
              onChange={setChosen}
              items={[
                { value: "", label: "Dès maintenant", compact: "Maintenant", icon: <Clock3 size={17} /> },
                ...days.map((d) => ({
                  value: local(d.time + 12 * hour, w.timezone, "date"),
                  label: local(d.time + 12 * hour, w.timezone, "full"),
                  compact: local(d.time + 12 * hour, w.timezone, "short"),
                  detail: value(d.temperature_2m_min, "°") + " / " + value(d.temperature_2m_max, "°"),
                  icon: <SkyIcon code={d.weather_code} size={28} animate={false} />,
                })),
              ]}
            />
            <div className="segments flex">
              <Indicator value={day ? chosen : range} />
              {[24, 48, 72].map((n) => (
                <button
                  key={n}
                  aria-pressed={!day && range === n}
                  onClick={() => {
                    setRange(n);
                    setChosen("");
                  }}
                >
                  {n} h
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!passive && (
        <div className="wx-fields">
          <Indicator value={field} />
          {fields.map(([name, Icon], i) => (
            <button key={name} onClick={() => setField(i)} aria-pressed={field === i}>
              <Icon size={16} />
              {name}
            </button>
          ))}
        </div>
      )}
      <Graph
        key={[start, range, chosen].join("/")}
        hours={hours}
        zone={w.timezone}
        field={field}
        passive={passive}
        animate={animate}
      />
    </section>
  );
});
