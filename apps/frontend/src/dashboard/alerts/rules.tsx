import type { AlertKind, AlertSettings } from "@hollyweather/shared";
import {
  CloudRain,
  CloudLightning,
  CloudSnow,
  Sunrise,
  Sun,
  Wind,
  Snowflake,
  ThermometerSun,
  ShieldAlert,
  Moon,
  type LucideIcon,
} from "lucide-react";
import { Select } from "../components/select";

const hours = Array.from({ length: 24 }, (_, i) => i);
const hour = (n: number) => String(n).padStart(2, "0") + " h";
const kinds: Record<AlertKind, [string, string, LucideIcon, string]> = {
  rain: ["Pluie et averses", "Cumul prévu sur 15 minutes", CloudRain, "blue"],
  storm: ["Orages", "Risque d’orage ou de grêle", CloudLightning, "lilac"],
  snow: ["Neige", "Premières chutes prévues", CloudSnow, "blue"],
  wind: ["Rafales", "Vitesse maximale du vent", Wind, "mint"],
  frost: ["Gel", "Température de 0 °C ou moins", Snowflake, "blue"],
  heat: ["Forte chaleur", "Température à 2 m du sol", ThermometerSun, "gold"],
  uv: ["Indice UV", "Indice horaire prévu", Sun, "gold"],
  vigilance: ["Vigilance Météo-France", "Département · aujourd’hui et demain", ShieldAlert, "gold"],
  daily: ["Bulletin quotidien", "Températures, pluie, vent et UV", Sunrise, "mint"],
};
const levels = ["", "", "Jaune", "Orange", "Rouge"];
type Props = { s: AlertSettings; change: (patch: Partial<AlertSettings>) => void };
export function Switch({ title, on, toggle }: { title: string; on: boolean; toggle: () => void }) {
  return (
    <button
      role="switch"
      type="button"
      aria-label={title}
      aria-checked={on}
      className="nt-switch"
      onClick={toggle}
    >
      <span />
    </button>
  );
}
export function Rules({ s, change }: Props) {
  function pick(
    field: "lead" | "rainMm" | "gust" | "heat" | "uv" | "dailyHour" | "fromHour" | "toHour" | "level",
    label: string,
    values: number[],
    format: (value: number) => string = hour,
  ) {
    return (
      <Select
        name={label}
        variant="mini"
        items={values.map((n) => ({ label: format(n), value: String(n) }))}
        value={String(s[field])}
        onChange={(v) => change({ [field]: Number(v) })}
      />
    );
  }
  function option(k: AlertKind) {
    switch (k) {
      case "rain":
        return pick(
          "rainMm",
          "Seuil de pluie",
          [0.1, 0.2, 0.5, 1, 2, 5],
          (n) => "≥ " + n.toLocaleString("fr") + " mm",
        );
      case "vigilance":
        return pick("level", "Vigilance minimale", [2, 3, 4], (n) => levels[n] + " " + (n < 4 ? "et +" : ""));
      case "daily":
        return pick("dailyHour", "Heure du bulletin", hours);
      case "heat":
        return pick("heat", "Seuil de chaleur", [25, 28, 30, 32, 35, 38, 40], (n) => "≥ " + n + " °C");
      case "uv":
        return pick("uv", "Seuil UV", [3, 5, 6, 7, 8, 9, 10, 11], (n) => "UV ≥ " + n);
      case "wind":
        return pick(
          "gust",
          "Seuil des rafales",
          [40, 50, 60, 70, 80, 90, 100, 120],
          (n) => "≥ " + n + " km/h",
        );
    }
  }
  function row(k: AlertKind) {
    const [title, detail, Icon, color] = kinds[k];
    const on = s.enabled.includes(k);
    const control = on && option(k);
    return (
      <div key={k} className="nt-row">
        <span className="nt-symbol" style={{ color: "var(--" + color + ")" }}>
          <Icon size={20} />
        </span>
        <div className="nt-copy">
          <strong>{title}</strong>
          <small>{detail}</small>
        </div>
        {control}
        <Switch
          title={title}
          on={on}
          toggle={() => change({ enabled: on ? s.enabled.filter((i) => i !== k) : [...s.enabled, k] })}
        />
      </div>
    );
  }
  return (
    <>
      <div className="nt-group">
        <div className="nt-heading">
          <h3>Prévisions</h3>
          <span>Open-Meteo</span>
        </div>
        <div className="nt-lead">
          <div className="nt-copy">
            <strong>Me prévenir jusqu’à</strong>
            <small>Avant un phénomène prévu</small>
          </div>
          {pick("lead", "Délai de prévision", [15, 30, 45, 60, 90, 120], (n) =>
            n === 60 ? "1 heure" : n === 90 ? "1 h 30" : n === 120 ? "2 heures" : n + " min",
          )}
        </div>
        {(["rain", "storm", "snow", "wind", "frost", "heat", "uv"] as const).map(row)}
      </div>
      <div className="nt-group">
        <div className="nt-heading">
          <h3>Vigilance et bulletin</h3>
        </div>
        {row("vigilance")}
        <p className="nt-note">
          En France métropolitaine, les vigilances sont transmises dès détection, indépendamment du délai
          choisi.{" "}
          <a href="https://vigilance.meteofrance.fr/" target="_blank" rel="noreferrer">
            Carte officielle ↗
          </a>
        </p>
        {row("daily")}
      </div>
      <div className="nt-group">
        <div className="nt-row">
          <span className="nt-symbol" style={{ color: "var(--lilac)" }}>
            <Moon size={20} />
          </span>
          <div className="nt-copy">
            <strong>Heures silencieuses</strong>
            <small>Heure locale · {s.place.timezone}</small>
          </div>
          <Switch title="Heures silencieuses" on={s.quiet} toggle={() => change({ quiet: !s.quiet })} />
        </div>
        {s.quiet && (
          <>
            <div className="nt-period">
              De {pick("fromHour", "Début du silence", hours)} à {pick("toHour", "Fin du silence", hours)}
            </div>
            {s.enabled.includes("vigilance") && (
              <div className="nt-row">
                <div className="nt-copy">
                  <strong>Exception pour les vigilances</strong>
                  <small>Maintenir les alertes orange et rouge sélectionnées</small>
                </div>
                <Switch
                  title="Exception pour les vigilances"
                  on={s.urgent}
                  toggle={() => change({ urgent: !s.urgent })}
                />
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
