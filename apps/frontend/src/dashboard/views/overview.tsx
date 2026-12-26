import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, House, Radar, TriangleAlert } from "lucide-react";
import { metrics, type Key } from "@hollyweather/shared";
import { Range } from "../components/range";
import { Card, Digits, Chart, usePoints } from "../components/readings";
import { Logo } from "../components/header";
import { color, formatThreshold, menu, styles } from "../metrics";
import { currentThreshold, thresholdColor } from "../thresholds";
import type { Open, View } from "../model";
import { useWeather } from "../weather/data";
import { Current, type WeatherView } from "../weather/current";
import { Trend } from "../weather/trend";
import { Outlook, RangeBand } from "../weather/outlook";
import { DetailsWeather } from "../weather/details";
import { SkyIcon } from "../weather/sky";
import { solarPosition } from "../weather/solar";
import { local, calendar, hour, value } from "../weather/format";

const indoor = [
  ["ikeaTemp", "Température"],
  ["ikeaHumidity", "Humidité"],
  ["pressure", "Pression"],
  ["co2", "CO₂"],
  ["pm25", "PM2,5"],
  ["light", "Luminosité"],
] as const;

function Reading({
  station,
  options,
  metric,
  label,
}: { metric: Key; label: string } & Pick<View, "station" | "options">) {
  const alert = station.fresh(metric)
    ? currentThreshold(metric, options.thresholds[metric], station.latest[metric]?.[1])
    : undefined;
  const Icon = alert?.state === "high" ? TriangleAlert : styles[metric].icon;
  const highlight = alert ? thresholdColor(alert.state, options.light) : undefined;
  const status = alert
    ? (alert.state === "high" ? "Seuil atteint" : "Seuil proche") +
      " · " +
      formatThreshold(metric, alert.value)
    : undefined;
  return (
    <>
      <span title={status}>
        <Icon
          size={15}
          style={alert ? { color: highlight, filter: "none" } : undefined}
          key={station.latest[metric]?.[0]}
          className={station.fresh(metric) ? "hw-signal" : ""}
        />
        {label}
      </span>
      <strong style={{ color: highlight }}>
        {station.fresh(metric) ? (
          <>
            <Digits
              metric={metric}
              value={station.latest[metric]?.[1]}
              station={station}
              animate={options.animate}
            />
            <small>{metrics[metric].unit}</small>
          </>
        ) : (
          "—"
        )}
      </strong>
    </>
  );
}
function WallChart({
  metric,
  label,
  station,
  options,
}: { metric: Key; label: string } & Pick<View, "station" | "options">) {
  const points = usePoints(station, metric);
  return (
    <section className="panel wx-tile" style={color(metric)}>
      <div>
        <Reading {...{ metric, label, station, options }} />
      </div>
      <Chart {...{ station, options, metric }} data={points} />
    </section>
  );
}

function Room({ station, options, open }: View & Open) {
  const detected = station.fresh("presence") ? station.latest.presence?.[1] : undefined;
  const distance = station.fresh("distance") ? station.latest.distance?.[1] : undefined;
  return (
    <section className="panel wx-room">
      <div>
        <a href="#interieur" aria-label="Aller aux graphiques de la station">
          <House size={18} />
          <span>{options.room}</span>
          <ArrowDown size={15} />
        </a>
        <button onClick={() => open(distance != null ? "distance" : "presence")}>
          <Radar size={14} />
          {detected == null
            ? "En attente"
            : detected
              ? distance != null
                ? "Présence · " + value(distance, " cm")
                : "Présence"
              : "Absence"}
        </button>
      </div>
      {indoor.map(([metric, label]) => (
        <button key={metric} style={color(metric)} onClick={() => open(metric)}>
          <Reading {...{ station, options, metric, label }} />
        </button>
      ))}
    </section>
  );
}
const Week = memo(function Week({ weather: w, now }: WeatherView) {
  const days = calendar(w, now).slice(0, 5);
  return (
    <section className="panel wx-week">
      {days.map((day, i) => (
        <div key={day.time}>
          <b>{i === 0 ? "Aujourd’hui" : local(day.time + 12 * hour, w.timezone, "short")}</b>
          <SkyIcon code={day.weather_code} size={29} animate={false} />
          <span>{value(day.precipitation_probability_max, " %")}</span>
          <RangeBand day={day} days={days} />
        </div>
      ))}
    </section>
  );
});
const Credits = memo(function Credits({ weather: w, now }: WeatherView) {
  return (
    <div className="wx-credits">
      <span>
        Prévisions{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>{" "}
        · Air{" "}
        <a
          href="https://open-meteo.com/en/docs/air-quality-api#data_sources"
          target="_blank"
          rel="noreferrer"
        >
          CAMS ENSEMBLE
        </a>{" "}
        ·{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>
      </span>
      <span>
        {w.timezone} · {local(now, w.timezone)} · Actualisé à {local(w.fetchedAt, w.timezone)}
      </span>
    </div>
  );
});

export function Overview(view: View & { passive?: boolean; open: (key: Key | "city") => void }) {
  const { options, station, passive = false, open } = view;
  const { place, light, animate } = options;
  const result = useWeather(place);
  const { weather } = result;
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function change() {
      setReduce(motion.matches);
    }
    change();
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, []);
  const now = Math.floor((station.now || Date.now()) / 60000) * 60000;
  // La lumière suit l'horloge de l'écran même si le bulletin a été mis en cache.
  const sun = useMemo(() => solarPosition(now, place.lat, place.lon), [now, place.lat, place.lon]);
  const change = useCallback(() => open("city"), [open]);
  const props = { animate: animate && !reduce, now };
  const current = <Current {...result} {...props} {...{ change, place, light, passive, sun }} />;
  if (passive)
    return (
      <>
        <div className="wx-clock">
          <Logo />
          <span>
            {options.room} · {station.live ? "En direct" : "Station hors ligne"} · 5 min
          </span>
          <strong>{station.now ? local(station.now, weather?.timezone ?? "Europe/Paris") : "—"}</strong>
        </div>
        {current}
        {weather ? (
          <>
            <Trend passive weather={weather} {...props} />
            <Week weather={weather} {...props} />
          </>
        ) : (
          <div className="wx-unavailable">En attente des prévisions</div>
        )}
        <div className="wx-tiles">
          {indoor.map(([metric, label]) => (
            <WallChart key={metric} {...{ metric, label, station, options }} />
          ))}
        </div>
        {weather && <Credits weather={weather} {...props} />}
      </>
    );
  return (
    <>
      <div className="wx-grid">
        <div className="wx-intro">{current}</div>
        <Room {...view} />
        {weather && (
          <>
            <Trend weather={weather} {...props} />
            <Outlook weather={weather} {...props} />
            <DetailsWeather weather={weather} sun={sun} {...props} />
            <Credits weather={weather} {...props} />
          </>
        )}
      </div>
      <section id="interieur">
        <div className="tool overview flex items-center justify-between">
          <h2>
            {station.window.fixed
              ? "Mesures de la période"
              : station.live
                ? "Mesures en direct"
                : "Dernières mesures"}{" "}
            · {options.room}
          </h2>
          <Range {...view} />
        </div>
        <div className="cards grid">
          {menu.map((item) => (
            <Card key={item.title} item={item} {...view} />
          ))}
        </div>
      </section>
    </>
  );
}
