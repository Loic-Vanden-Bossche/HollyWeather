import { memo, useEffect, useId, useRef, type CSSProperties } from "react";
import { Flower2, Gauge, Leaf, Orbit, Sun, Wind } from "lucide-react";
import type { Air, Day, Weather } from "./data";
import type { WeatherView } from "./current";
import type { SolarPosition } from "./solar";
import { calendar, duration, heading, local, value } from "./format";
import "./details.css";

type Today = { weather: Weather; day?: Day };

// Une seule entrée par panneau. Les boucles décoratives s’arrêtent hors écran.
function useDetailMotion() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = root.current;
    if (!grid || typeof IntersectionObserver === "undefined") return;
    const seen = new WeakSet<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        target.toggleAttribute("data-visible", isIntersecting);
        if (!isIntersecting || seen.has(target)) continue;
        seen.add(target);
        if (
          grid.classList.contains("wx-detail-motion") &&
          !grid.closest(".app.still") &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          target.setAttribute("data-entering", "");
        }
      }
    });
    const finish = (event: AnimationEvent) => {
      if (event.animationName === "wx-detail-enter" && event.target instanceof Element) {
        event.target.removeAttribute("data-entering");
      }
    };
    grid.addEventListener("animationend", finish);
    grid.addEventListener("animationcancel", finish);
    for (const card of grid.children) observer.observe(card);
    return () => {
      observer.disconnect();
      grid.removeEventListener("animationend", finish);
      grid.removeEventListener("animationcancel", finish);
    };
  }, []);
  return root;
}

function stagger(index: number) {
  return { "--wx-detail-delay": index * 56 + "ms" } as CSSProperties;
}

function Fact({ label, reading }: { label: string; reading: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="wx-detail-number" key={reading}>
        {reading}
      </dd>
    </div>
  );
}

const compassTicks = Array.from({ length: 36 }, (_, i) => (
  <path
    key={i}
    transform={`rotate(${i * 10} 80 80)`}
    d={i % 3 ? "M80 21v4" : "M80 21v8"}
    stroke="currentColor"
    opacity={i % 3 ? 0.42 : 1}
  />
));

// La décomposition de la matrice suit le chemin court entre 359° et 1°.
function bearing(degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const x = Math.cos(angle),
    y = Math.sin(angle);
  return { transform: `matrix(${x},${y},${-y},${x},0,0)` };
}

function WindPanel({ weather, day }: Today) {
  const c = weather.current;
  const calm = c.wind_speed_10m === 0;
  // Le cap indique d’où vient le vent. La pointe colorée vise la provenance.
  const deg = calm ? null : c.wind_direction_10m;
  const direction = deg == null ? "—" : `${heading(deg)} · ${value(deg, "°")}`;
  return (
    <section className="panel wx-detail-card">
      <h2>
        <Wind />
        Vent <small>À 10 m du sol</small>
      </h2>
      <div className="wx-detail-wind">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r="52" fill="var(--soft)" />
          <g className="wx-detail-ticks">{compassTicks}</g>
          <g textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="600">
            <text x="80" y="13">
              N
            </text>
            <text x="152" y="85">
              E
            </text>
            <text x="80" y="157">
              S
            </text>
            <text x="8" y="85">
              O
            </text>
          </g>
          {deg != null && (
            <g transform="translate(80 80)">
              <g className="wx-detail-bearing" style={bearing(deg)}>
                <g className="wx-detail-needle">
                  <path d="M0 -47L11 0L0 -4L-11 0Z" fill="var(--blue)" />
                  <path d="M0 47L11 0L0 4L-11 0Z" fill="currentColor" opacity=".55" />
                  <path
                    className="wx-detail-breeze"
                    d="M-11 -48 Q0 -54 11 -48"
                    fill="none"
                    stroke="var(--blue)"
                    opacity=".55"
                    strokeLinecap="round"
                  />
                </g>
              </g>
            </g>
          )}
          <circle cx="80" cy="80" r="6" fill="var(--text)" stroke="var(--panel)" strokeWidth="3" />
        </svg>
        <div>
          <p>
            <strong className="wx-detail-number" key={c.wind_speed_10m}>
              {value(c.wind_speed_10m, "", 1)}
            </strong>{" "}
            km/h
          </p>
          <dl>
            <Fact label="Provenance" reading={calm ? "Calme" : direction} />
            <Fact label="Rafales" reading={value(c.wind_gusts_10m, " km/h", 1)} />
          </dl>
        </div>
      </div>
      <dl className="wx-detail-facts wx-detail-rule">
        <Fact label="Vent max. du jour" reading={value(day?.wind_speed_10m_max, " km/h")} />
        <Fact label="Rafales max. du jour" reading={value(day?.wind_gusts_10m_max, " km/h")} />
      </dl>
    </section>
  );
}

function SunPanel({ weather, day, now, sun }: Today & { now: number; sun: SolarPosition }) {
  const { timezone, current } = weather;
  const rise = day?.sunrise;
  const set = day?.sunset;
  const id = "daylight-" + useId();
  // Abscisse proportionnelle au temps écoulé depuis le lever, même les jours de changement d’heure.
  const position = rise != null && set != null && set > rise ? (now - rise) / (set - rise) : null;
  const arc = "M14 68Q140 -40 266 68";
  return (
    <section className="panel wx-detail-card">
      <h2>
        <Sun />
        Ensoleillement <small>Jour · {duration(day?.daylight_duration)}</small>
      </h2>
      <div className="wx-detail-daylight">
        <svg viewBox="0 0 280 80" aria-hidden="true">
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".33" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
          </linearGradient>
          {position != null && (
            <>
              <path
                className="wx-detail-arc"
                d={arc}
                fill={`url(#${id})`}
                stroke="currentColor"
                strokeDasharray="4 4"
                opacity=".85"
              />
              <path d="M14 68H266" stroke="var(--line)" />
              <circle cx="14" cy="68" r="3" fill="currentColor" />
              <circle cx="266" cy="68" r="3" fill="currentColor" />
              {position >= 0 && position <= 1 && (
                <g
                  className="wx-detail-sun"
                  style={{
                    transform: `translate(${14 + 252 * position}px, ${68 - 216 * position * (1 - position)}px)`,
                  }}
                  fill="currentColor"
                >
                  <circle className="wx-detail-glow" r="12" opacity=".24" />
                  <path
                    className="wx-detail-rays"
                    d="M0 -9v-2M0 9v2M-9 0h-2M9 0h2M-6 -6l-2 -2M6 6l2 2M6 -6l2 -2M-6 6l-2 2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <circle r="6" />
                </g>
              )}
            </>
          )}
        </svg>
        {position == null && (
          <span>
            {day?.daylight_duration === 0
              ? "Nuit polaire"
              : day?.daylight_duration === 86400
                ? "Jour polaire"
                : "Trajectoire indisponible"}
          </span>
        )}
        <p>
          Lever <b>{local(rise === set ? null : rise, timezone)}</b>
        </p>
        <p>
          Coucher <b>{local(rise === set ? null : set, timezone)}</b>
        </p>
      </div>
      <dl className="wx-detail-facts wx-detail-rule">
        <Fact label="Hauteur du Soleil" reading={value(sun.elevation, "°", 1)} />
        <Fact label="Azimut solaire" reading={`${value(sun.azimuth, "°")} ${heading(sun.azimuth)}`} />
        <Fact label="Indice UV" reading={value(current.uv_index, "", 1)} />
        <Fact label="UV max. du jour" reading={value(day?.uv_index_max, "", 1)} />
        <Fact label="Rayonnement" reading={value(current.shortwave_radiation, " W/m²")} />
        <Fact label="Soleil prévu" reading={duration(day?.sunshine_duration)} />
      </dl>
    </section>
  );
}

function Atmosphere({ weather }: { weather: Weather }) {
  const c = weather.current;
  const layers = [
    ["Hauts · > 8 km", c.cloud_cover_high],
    ["Moyens · 3 à 8 km", c.cloud_cover_mid],
    ["Bas · < 3 km", c.cloud_cover_low],
  ] as const;
  return (
    <section className="panel wx-detail-card">
      <h2>
        <Gauge />
        Atmosphère
      </h2>
      <dl className="wx-detail-facts">
        <Fact label="Pression au sol" reading={value(c.surface_pressure, " hPa", 1)} />
        <Fact label="Au niveau de la mer" reading={value(c.pressure_msl, " hPa", 1)} />
        <Fact label="Point de rosée" reading={value(c.dew_point_2m, " °C", 1)} />
        <Fact
          label="Visibilité"
          reading={
            c.visibility == null || c.visibility < 1000
              ? value(c.visibility, " m")
              : value(c.visibility / 1000, " km", 1)
          }
        />
        <Fact label="Isotherme 0 °C" reading={value(c.freezing_level_height, " m")} />
        <Fact label="Énergie convective (CAPE)" reading={value(c.cape, " J/kg")} />
      </dl>
      <div className="wx-detail-rule">
        <h3>
          Couverture nuageuse <b>{value(c.cloud_cover, " %")}</b>
        </h3>
        <dl className="wx-detail-layers">
          {layers.map(([label, amount], index) => (
            <div key={label} style={stagger(index)}>
              <dt>{label}</dt>
              <dd>
                <Bar fraction={amount == null ? 0 : amount / 100} />
                <b className="wx-detail-number" key={amount}>
                  {value(amount, " %")}
                </b>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Bar({ fraction }: { fraction: number }) {
  return (
    <span aria-hidden="true">
      <i style={{ transform: `scaleX(${Math.min(1, Math.max(0, fraction))})` }} />
    </span>
  );
}

// Indice européen d’Open-Meteo. Chaque segment désigne une classe, la dernière est ouverte.
const classes = ["Bonne", "Correcte", "Moyenne", "Mauvaise", "Très mauvaise", "Extrêmement mauvaise"];
const colors = ["#4ed9bc", "#82cf84", "#f2cb5e", "#ff8e69", "#eb5c81", "#aa84ec"];

function AirIndex({ weather }: { weather: Weather }) {
  const aqi = weather.air?.european_aqi;
  const level = aqi == null || aqi < 0 ? null : Math.max(0, Math.min(5, Math.ceil(aqi / 20) - 1));
  return (
    <section className="panel wx-detail-card">
      <h2>
        <Leaf />
        Qualité de l’air <small>{local(weather.air?.time, weather.timezone)}</small>
      </h2>
      <div className="wx-detail-index">
        <svg viewBox="0 0 200 104" aria-hidden="true">
          {colors.map((color, i) => (
            <path
              key={color}
              className="wx-detail-segment"
              pathLength="1"
              style={stagger(i)}
              fill="none"
              stroke={color}
              opacity={level === null ? 0.18 : 1}
              strokeWidth="11"
              transform={`rotate(${30 * i} 100 100)`}
              d="M14 98A86 86 0 0 1 24.5 58.8"
            />
          ))}
          {level != null && (
            <g transform="translate(100 100)">
              <circle
                cx="-86"
                r="6"
                fill="var(--text)"
                stroke="var(--panel)"
                strokeWidth="2.5"
                className="wx-detail-marker"
                style={{ transform: `rotate(${30 * level + 15}deg)` }}
              />
            </g>
          )}
        </svg>
        <p>
          <strong className="wx-detail-number" key={aqi}>
            {level == null ? "—" : value(aqi, "", 1)}
          </strong>
          Indice européen
        </p>
      </div>
      <h3 className="wx-detail-grade">{level == null ? "Indice indisponible" : classes[level]}</h3>
      <p className="wx-detail-rule">
        L’indice retient le plus élevé des cinq sous-indices pour les PM2,5, PM10, le NO₂, l’O₃ et le SO₂.
      </p>
    </section>
  );
}

const pollutants = [
  ["pm2_5", "Particules fines", "PM2,5"],
  ["pm10", "Particules", "PM10"],
  ["nitrogen_dioxide", "Dioxyde d’azote", "NO₂"],
  ["ozone", "Ozone", "O₃"],
  ["sulphur_dioxide", "Dioxyde de soufre", "SO₂"],
  ["carbon_monoxide", "Monoxyde de carbone", "CO"],
  ["dust", "Poussières sahariennes", ""],
] as const;

const pollens = [
  ["alder_pollen", "Aulne"],
  ["birch_pollen", "Bouleau"],
  ["grass_pollen", "Graminées"],
  ["mugwort_pollen", "Armoise"],
  ["olive_pollen", "Olivier"],
  ["ragweed_pollen", "Ambroisie"],
] as const;

function concentration(n?: number | null) {
  return n != null && n > 0 && n < 0.01 ? "< 0,01" : value(n, "", 2);
}

function AirComposition({ air }: { air?: Air }) {
  const pollenData = pollens.some(([key]) => air?.[key] != null);
  const max = Math.max(...pollens.map(([key]) => air?.[key] ?? 0));
  return (
    <>
      <section className="panel wx-detail-card">
        <h2>
          <Orbit />
          Polluants <small>µg/m³</small>
        </h2>
        <dl className="wx-detail-list">
          {pollutants.map(([key, label, formula], index) => (
            <div key={key} style={stagger(index)}>
              <dt>
                {label} <span>{formula}</span>
              </dt>
              <dd className="wx-detail-number" key={air?.[key]}>
                {concentration(air?.[key])}
              </dd>
            </div>
          ))}
        </dl>
        {!pollutants.some(([key]) => air?.[key] != null) && <p>Concentrations indisponibles.</p>}
      </section>
      <section className="panel wx-detail-card">
        <h2>
          <Flower2 />
          Pollens <small>Grains/m³</small>
        </h2>
        <dl className="wx-detail-list wx-detail-pollen">
          {pollens.map(([key, label], index) => {
            const n = air?.[key];
            return (
              <div key={key} style={stagger(index)}>
                <dt>{label}</dt>
                <dd>
                  <Bar fraction={n != null && max > 0 ? n / max : 0} />
                  <b className="wx-detail-number" key={n}>
                    {concentration(n)}
                  </b>
                </dd>
              </div>
            );
          })}
        </dl>
        <p>
          {!pollenData
            ? "Données indisponibles. Prévisions en Europe pendant la saison pollinique."
            : max > 0
              ? "Barres relatives à la concentration la plus élevée."
              : "Le modèle prévoit 0 grain/m³ pour les espèces renseignées."}
        </p>
      </section>
    </>
  );
}

export const DetailsWeather = memo(function DetailsWeather({
  weather,
  now,
  animate,
  sun,
}: WeatherView & { sun: SolarPosition }) {
  const ref = useDetailMotion();
  const day = calendar(weather, now)[0];
  return (
    <div ref={ref} className={animate ? "wx-detail wx-detail-motion" : "wx-detail"}>
      <WindPanel weather={weather} day={day} />
      <SunPanel weather={weather} day={day} now={now} sun={sun} />
      <Atmosphere weather={weather} />
      <AirIndex weather={weather} />
      <AirComposition air={weather.air} />
    </div>
  );
});
