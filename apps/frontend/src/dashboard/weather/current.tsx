import { memo, useMemo } from "react";
import {
  ChevronDown,
  CloudRain,
  Droplets,
  Gauge,
  MapPin,
  RefreshCw,
  Wind,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import type { Place, Weather } from "./data";
import { SkyIcon, condition } from "./sky";
import { Panorama } from "./panorama";
import { landscape } from "./landscape";
import type { SolarPosition } from "./solar";
import { RadarMap } from "./radar";
import { onScreen } from "../components/motion";
import { calendar, local, value, heading } from "./format";

export type WeatherView = { weather: Weather; now: number; animate: boolean };
type Props = Omit<WeatherView, "weather"> & {
  weather?: Weather;
  place: Place;
  sun: SolarPosition;
  light: boolean;
  passive: boolean;
  loading: boolean;
  stale: boolean;
  error?: string;
  refresh: () => void;
  change: () => void;
};
export const Current = memo(function Current({
  weather: w,
  place,
  sun,
  animate,
  now,
  passive,
  light,
  loading,
  stale,
  error,
  refresh,
  change,
}: Props) {
  const cur = w?.current;
  const today = w && calendar(w, now)[0];
  const scene = useMemo(() => landscape(sun, cur), [sun, cur]);
  const day = sun.day;
  const city = (
    <>
      <MapPin size={21} />
      <span>{place.name}</span>
      {!passive && <ChevronDown size={18} />}
    </>
  );
  const coords = useMemo(() => ({ ...place, timezone: w?.timezone }), [place, w?.timezone]);
  const stamp = w ? local(cur?.time, w.timezone) : "";
  return (
    <>
      <section className="wx-current" data-light={scene.bright ? "day" : "night"} ref={onScreen}>
        <Panorama scene={scene} />
        <div className="wx-city">
          <h1>
            {passive ? (
              city
            ) : (
              <button onClick={change} aria-label={"Changer de ville · " + place.name}>
                {city}
              </button>
            )}
          </h1>
          {!passive && (
            <button
              className="wx-update"
              title="Actualiser les prévisions"
              aria-label="Actualiser les prévisions"
              disabled={loading}
              onClick={refresh}
            >
              <RefreshCw size={14} className={loading ? "wx-busy" : ""} />
              {w && <span>{stamp}</span>}
            </button>
          )}
        </div>
        <div
          className="wx-date"
          title={`Soleil ${sun.rising ? "montant" : "descendant"} · Hauteur ${value(sun.elevation, "°", 1)} · Azimut ${value(sun.azimuth, "°")} ${heading(sun.azimuth)}`}
        >
          {w ? (
            <>
              {local(now, w.timezone, "full")} · {local(now, w.timezone)}{" "}
              <span>· {value(w.elevation, " m")}</span>
            </>
          ) : (
            place.country
          )}
        </div>
        {stale && w && (
          <span role="status" className="wx-stale">
            Dernière météo reçue le {local(w.fetchedAt, w.timezone, "short")} à{" "}
            {local(w.fetchedAt, w.timezone)}
          </span>
        )}
        {cur ? (
          <div className="wx-outdoor" key={[place.lat, place.lon, cur.weather_code, day].join("/")}>
            <div className="wx-reading">
              <strong key={cur.temperature_2m}>
                {value(cur.temperature_2m, "", 1)}
                <sup>°</sup>
              </strong>
              <div>
                <b>{condition(cur.weather_code, day)}</b>
                <span>Ressenti {value(cur.apparent_temperature, "°", 1)}</span>
                <div className="wx-extremes">
                  <ArrowUp size={14} />
                  {value(today?.temperature_2m_max, "°")} <ArrowDown size={14} />
                  {value(today?.temperature_2m_min, "°")}
                </div>
              </div>
            </div>
            <SkyIcon code={cur.weather_code} day={day} size={146} animate={animate} />
          </div>
        ) : (
          <p className="wx-empty" role="status">
            {error ?? "Chargement des prévisions…"}
          </p>
        )}
        <div className="wx-glass">
          <div>
            <span>
              <Wind />
              Vent {heading(cur?.wind_direction_10m)}
            </span>
            <b>{value(cur?.wind_speed_10m, " km/h")}</b>
          </div>
          <div>
            <span>
              <Droplets />
              Humidité
            </span>
            <b>{value(cur?.relative_humidity_2m, " %")}</b>
          </div>
          <div title="Précipitations sur les 15 dernières minutes">
            <span>
              <CloudRain />
              Précip. 15 min
            </span>
            <b>{value(cur?.precipitation, " mm", 2)}</b>
          </div>
          <div title="Pression ramenée au niveau de la mer">
            <span>
              <Gauge />
              Pression
            </span>
            <b>{value(cur?.pressure_msl, " hPa")}</b>
          </div>
        </div>
      </section>
      <section className="panel wx-map">
        <RadarMap place={coords} passive={passive} animate={animate} light={light} />
      </section>
    </>
  );
});
