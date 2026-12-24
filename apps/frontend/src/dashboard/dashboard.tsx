"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import type { Key, Period } from "@hollyweather/shared";
import { Modal, Preferences } from "./components/dialogs";
import { Header } from "./components/header";
import { Details } from "./components/readings";
import { time } from "./metrics";
import { defaults, type Options } from "./model";
import { useStation } from "./use-station";
import { Overview } from "./views/overview";
import { Instruments } from "./views/sensors";

export default function Dashboard() {
  const [page, change] = useState(0);
  const [period, setPeriod] = useState<Period>("5 min");
  const [options, setOptions] = useState(defaults);
  const [modal, setModal] = useState<Key | "settings" | null>(null);
  const [historyKey, setHistoryKey] = useState<Key>("co2");
  const station = useStation(period);

  useEffect(() => {
    const saved = localStorage.getItem("hollyweather");
    if (saved) setOptions({ ...defaults, ...JSON.parse(saved) });
  }, []);
  function save(next: Options) {
    setOptions(next);
    localStorage.setItem("hollyweather", JSON.stringify(next));
    setModal(null);
  }
  const view = { station, options, open: setModal };
  return (
    <div className={"app" + (options.light ? " light" : "")}>
      <Header
        station={station}
        page={page}
        change={change}
        light={options.light}
        toggle={() => save({ ...options, light: !options.light })}
        settings={() => setModal("settings")}
      />
      <main className="wrap">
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
          <Overview {...view} setPeriod={setPeriod} />
        ) : page === 1 ? (
          <Instruments {...view} />
        ) : (
          <>
            <div className="section-title">
              <h1>Historique</h1>
              <p>Explore les mesures des dernières 24 heures.</p>
            </div>
            <Details {...view} setPeriod={setPeriod} metric={historyKey} select={setHistoryKey} />
          </>
        )}
        <footer className="flex items-center justify-between">
          <span>HollyWeather · ESP32-S3</span>
          <span className="flex items-center">
            <Clock3 size={14} /> Dernière réception à {time(station.status.last ?? 0)}
          </span>
        </footer>
      </main>
      {modal && (
        <Modal title={modal === "settings" ? "Réglages" : "Détail des mesures"} close={() => setModal(null)}>
          {modal === "settings" ? (
            <Preferences {...view} save={save} />
          ) : (
            <Details modal {...view} setPeriod={setPeriod} metric={modal} select={setModal} />
          )}
        </Modal>
      )}
    </div>
  );
}
