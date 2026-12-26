"use client";

import { useState, useEffect } from "react";
import { useInstall } from "./alerts/browser";
import { Alerts } from "./alerts/panel";
import "./alerts/alerts.css";
import { Clock3 } from "lucide-react";
import type { Key } from "@hollyweather/shared";
import { Modal, Preferences } from "./components/dialogs";
import { Header } from "./components/header";
import { Details } from "./components/readings";
import { time } from "./metrics";
import { usePreferences } from "./use-preferences";
import { useStation } from "./use-station";
import { useDisplay } from "./use-display";
import { CityPicker } from "./weather/city-picker";
import "./weather/weather.css";
import "./weather/display.css";
import { Overview } from "./views/overview";
import { Instruments } from "./views/sensors";
import "./motion.css";

export default function Dashboard() {
  const { options, update, storageFailed } = usePreferences();
  const { page, period, historyKey } = options;
  const [modal, setModal] = useState<Key | "settings" | "city" | "alerts" | null>(null);
  const app = useInstall();
  const [historyTab, setHistoryTab] = useState(false);
  const { display, enter } = useDisplay();
  const station = useStation(display ? "5 min" : period);
  useEffect(() => {
    if (display !== false) return;
    const url = new URL(location.href);
    if (url.searchParams.get("alerts") === "1") {
      setHistoryTab(url.searchParams.get("history") === "1");
      setModal("alerts");
      url.searchParams.delete("alerts");
      url.searchParams.delete("history");
      history.replaceState(history.state, "", url);
    }
    if (url.searchParams.get("radar") === "1" && page !== 0) update({ page: 0 });
  }, [display, page]);

  const view = { station, options, update, open: setModal };
  const theme = "app" + (options.light ? " light" : "") + (options.animate ? "" : " still");
  if (station.portal)
    return (
      <div className={theme + " hw-session-end"}>
        <a className="submit" href={station.portal}>
          {station.portal.startsWith("/oauth2/sign_out")
            ? "Terminer la déconnexion"
            : "Ouvrir la page de connexion"}
        </a>
      </div>
    );
  if (display === null) return <div className={theme} aria-busy="true" />;
  if (display)
    return (
      <div className={theme + " wall"} inert>
        <Overview {...view} passive />
      </div>
    );
  return (
    <div className={theme}>
      <Header
        station={station}
        page={page}
        change={(page) => {
          update({ page });
          window.scrollTo(0, 0);
        }}
        display={enter}
        light={options.light}
        toggle={() => update({ light: !options.light })}
        settings={() => setModal("settings")}
        alerts={() => {
          setHistoryTab(false);
          setModal("alerts");
        }}
      />
      <main className="wrap" key={page}>
        {storageFailed && (
          <div role="status" className="warning">
            Stockage local indisponible. Les réglages restent actifs jusqu’au rechargement de la page.
          </div>
        )}
        {(station.failed || station.connected) && !station.live && (
          <div role="status" className="warning">
            {!station.connected
              ? "Connexion au serveur…"
              : !station.status.open
                ? station.status.port + " indisponible. Reconnexion automatique…"
                : "En attente des données de la station…"}{" "}
            Les dernières mesures restent affichées.
          </div>
        )}
        {station.historyFailed && (
          <div role="alert" className="warning">
            Historique indisponible. Nouvel essai dans 5 s.
          </div>
        )}
        {page === 0 ? (
          <Overview {...view} />
        ) : page === 1 ? (
          <Instruments {...view} />
        ) : (
          <>
            <div className="section-title">
              <h1>Historique</h1>
              <p>Explore les mesures par capteur et par période.</p>
            </div>
            <Details {...view} metric={historyKey} select={(historyKey) => update({ historyKey })} />
          </>
        )}
        <footer className="flex items-center justify-between">
          <span>HollyWeather · ESP32-S3</span>
          <span className="flex items-center">
            <Clock3 size={14} /> Dernière réception à {time(station.status.last ?? 0)}
          </span>
        </footer>
      </main>
      {modal === "alerts" ? (
        <Modal title="Notifications météo" close={() => setModal(null)}>
          <Alerts place={options.place} app={app} historyTab={historyTab} />
        </Modal>
      ) : modal === "city" ? (
        <CityPicker
          close={() => setModal(null)}
          choose={(place) => {
            update({ place });
            setModal(null);
          }}
        />
      ) : (
        modal && (
          <Modal
            title={modal === "settings" ? "Réglages" : "Détail des mesures"}
            close={() => setModal(null)}
          >
            {modal === "settings" ? (
              <Preferences {...view} close={() => setModal(null)} />
            ) : (
              <Details modal {...view} metric={modal} select={setModal} />
            )}
          </Modal>
        )
      )}
    </div>
  );
}
