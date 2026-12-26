import { Bell, History, LayoutGrid, Moon, Radio, Settings2, Sun, MonitorPlay } from "lucide-react";
import type { Station } from "../use-station";
import { Indicator } from "./motion";

const pages = [
  ["Vue d’ensemble", LayoutGrid],
  ["Capteurs", Radio],
  ["Historique", History],
] as const;
export function Logo() {
  return (
    <div className="brand flex items-center">
      <svg
        aria-hidden="true"
        width="42"
        height="38"
        viewBox="0 0 42 38"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M7.5 25.5a7.5 7.5 0 0 1 1-14.2 11.4 11.4 0 0 1 21.7-.5 7.7 7.7 0 0 1 1.4 15.3h-9.4" />
        <path d="M10 20h12a3.5 3.5 0 1 0-3.5-3.5M7 31.7h7a3 3 0 1 0-3-3" />
      </svg>
      <span>
        Holly<span>Weather</span>
      </span>
    </div>
  );
}

export function Header({
  page,
  change,
  station,
  light,
  toggle,
  settings,
  alerts,
  display,
}: {
  page: number;
  change: (index: number) => void;
  station: Station;
  light: boolean;
  toggle: () => void;
  settings: () => void;
  alerts: () => void;
  display: () => void;
}) {
  const Theme = light ? Moon : Sun;
  const themeTitle = light ? "Passer en mode sombre" : "Passer en mode clair";
  return (
    <header className="top">
      <div className="wrap header-inner flex items-center">
        <Logo />
        <nav className="flex" aria-label="Navigation principale">
          <Indicator value={page} />
          {pages.map(([name, Icon], i) => (
            <button
              key={i}
              className={page === i ? "active" : ""}
              onClick={() => change(i)}
              aria-current={page === i ? "page" : undefined}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </nav>
        <div className="actions flex items-center">
          <button
            onClick={settings}
            className={"status " + (station.live ? "online" : "")}
            title="État de la station"
          >
            <i />
            {station.live ? "En direct" : !station.connected && !station.failed ? "Connexion" : "Hors ligne"}
          </button>
          <span className="divider" />
          <button
            className="display-button"
            title="Mode station plein écran · Échap pour quitter"
            aria-label="Mode station plein écran"
            onClick={display}
          >
            <MonitorPlay size={18} />
            <span>Mode station</span>
          </button>
          <button className="icon-btn" title={themeTitle} aria-label={themeTitle} onClick={toggle}>
            <Theme key={themeTitle} className="hw-theme-icon" size={21} />
          </button>
          <button
            className="icon-btn hw-bell"
            title="Notifications et installation"
            aria-label="Notifications météo"
            onClick={alerts}
          >
            <Bell size={20} />
          </button>
          <button className="icon-btn" title="Réglages" aria-label="Réglages" onClick={settings}>
            <Settings2 size={21} />
          </button>
        </div>
      </div>
    </header>
  );
}
