import { memo, useState } from "react";
import { CalendarDays, CloudRain, Droplet, Wind, ChevronRight, Sunrise, Sunset } from "lucide-react";
import { calendar, duration, heading, hour, local, value } from "./format";
import { condition, SkyIcon } from "./sky";
import type { WeatherView } from "./current";
import type { Day } from "./data";
import { onScreen } from "../components/motion";

export function RangeBand({ day, days }: { day: Day; days: Day[] }) {
  const high = Math.max(...days.map((d) => d.temperature_2m_max ?? -Infinity));
  const low = Math.min(...days.map((d) => d.temperature_2m_min ?? Infinity));
  const min = day.temperature_2m_min,
    max = day.temperature_2m_max;
  return (
    <div className="wx-band">
      <span>{value(min, "°")}</span>
      <div>
        {min != null && max != null && (
          <i
            style={{
              left: ((min - low) / Math.max(1, high - low)) * 100 + "%",
              width: ((max - min) / Math.max(1, high - low)) * 100 + "%",
            }}
          />
        )}
      </div>
      <b>{value(max, "°")}</b>
    </div>
  );
}
function Rain({ weather: w, now }: WeatherView) {
  const slots = w.minutely_15.filter((h) => h.time > now).slice(0, 24);
  const peak = Math.max(0.1, ...slots.map((h) => h.precipitation ?? 0));
  const first = slots.find((h) => h.precipitation != null && h.precipitation > 0);
  const missing = slots.length < 24 || slots.some((h) => h.precipitation == null);
  const wet = first
    ? "Précipitations prévues vers " + local(first.time, w.timezone)
    : missing
      ? "Prévisions partielles"
      : "Pas de précipitations prévues";
  return (
    <section className="panel wx-rain" ref={onScreen}>
      <div className="wx-bar">
        <h2>
          <CloudRain size={19} />
          Précipitations
        </h2>
        <small>6 h · pas de 15 min</small>
      </div>
      <p>{slots.length ? wet : "Prévisions indisponibles"}</p>
      {!!slots.length && (
        <div className="wx-slots">
          {slots.map((h, i) => (
            <div
              key={h.time}
              tabIndex={0}
              aria-label={local(h.time, w.timezone) + " · " + value(h.precipitation, " mm", 2)}
            >
              {h.precipitation != null && <i style={{ height: (h.precipitation / peak) * 100 + "%" }} />}
              <span>
                {local(h.time, w.timezone)} · {value(h.precipitation, " mm", 2)}
              </span>
              {i % 4 === 0 && <small>{local(h.time, w.timezone)}</small>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export const Outlook = memo(function Outlook(props: WeatherView) {
  const { weather: w, now, animate } = props;
  const days = calendar(w, now);
  const [selected, select] = useState(0);
  const [more, setMore] = useState(false);
  const d = days.find((day) => day.time === selected) ?? days[0];
  if (!d) return <Rain {...props} />;
  const stamp = (day: Day) => local(day.time + 12 * hour, w.timezone, "short");
  return (
    <div className="wx-outlook">
      <section className="panel wx-days" ref={onScreen}>
        <div className="wx-bar">
          <h2>
            <CalendarDays size={19} />
            Prévisions sur {days.length} jours
          </h2>
          {days.length > 7 && (
            <button
              aria-expanded={more}
              onClick={() => {
                setMore(!more);
                if (more && days.indexOf(d) >= 7) select(0);
              }}
            >
              {more ? "Réduire" : "Tout voir"}
            </button>
          )}
        </div>
        <div className="wx-day-list">
          {days.slice(0, more ? 14 : 7).map((day, i) => (
            <button
              key={day.time}
              aria-pressed={day === d}
              onClick={() => {
                select(day.time);
                if (window.matchMedia("(max-width:900px)").matches)
                  document
                    .getElementById("wx-day-info")
                    ?.scrollIntoView({ block: "start", behavior: animate ? "smooth" : "instant" });
              }}
            >
              <b>{i === 0 ? "Aujourd’hui" : i === 1 ? "Demain" : stamp(day)}</b>
              <SkyIcon code={day.weather_code} size={34} animate={animate && day === d} />
              <span className="wx-rain-prob">
                <Droplet size={13} />
                {value(day.precipitation_probability_max, " %")}
              </span>
              <RangeBand day={day} days={days} />
              <span className="wx-day-wind">
                <Wind size={15} />
                {value(day.wind_speed_10m_max, " km/h")}
              </span>
              <ChevronRight className="wx-day-open" size={16} />
            </button>
          ))}
        </div>
      </section>
      <div className="wx-side">
        <section id="wx-day-info" className="panel wx-summary" aria-live="polite">
          <div key={"summary" + d.time} className="wx-bar">
            <h2>
              <SkyIcon code={d.weather_code} size={43} animate={animate} />
              {condition(d.weather_code)}
            </h2>
            <small>{local(d.time + 12 * hour, w.timezone, "full")}</small>
          </div>
          <dl key={d.time}>
            {[
              [
                "Ressenti min. / max.",
                value(d.apparent_temperature_min, "°") + " / " + value(d.apparent_temperature_max, "°"),
              ],
              ["Précipitations", value(d.precipitation_sum, " mm", 1)],
              ["Durée des précip.", value(d.precipitation_hours, " h", 1)],
              ["Pluie / averses", value(d.rain_sum, " mm", 1) + " / " + value(d.showers_sum, " mm", 1)],
              ["Neige", value(d.snowfall_sum, " cm", 1)],
              ["Vent max. " + heading(d.wind_direction_10m_dominant), value(d.wind_speed_10m_max, " km/h")],
              ["Rafales", value(d.wind_gusts_10m_max, " km/h")],
              ["UV max.", value(d.uv_index_max, "", 1)],
              ["Ensoleillement", duration(d.sunshine_duration)],
              ["Énergie solaire", value(d.shortwave_radiation_sum, " MJ/m²", 1)],
            ].map(([label, reading]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{reading}</dd>
              </div>
            ))}
          </dl>
          <div className="wx-suntimes">
            <Sunrise size={18} />
            {local(d.sunrise, w.timezone)}
            <i />
            <Sunset size={18} />
            {local(d.sunset, w.timezone)}
          </div>
        </section>
        <Rain {...props} />
      </div>
    </div>
  );
});
