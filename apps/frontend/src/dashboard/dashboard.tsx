"use client";

import { useState } from "react";
import { Clock3 } from "lucide-react";
import type { Key } from "@hollyweather/shared";
import { Modal, Preferences } from "./components/dialogs";
import { Header } from "./components/header";
import { Details } from "./components/readings";
import { time } from "./metrics";
import { usePreferences } from "./use-preferences";
import { useStation } from "./use-station";
import { Overview } from "./views/overview";
import { Instruments } from "./views/sensors";

export default function Dashboard() {
  const { options, update, storageFailed } = usePreferences();
  const { page, period, historyKey } = options;
  const [modal, setModal] = useState<Key | "settings" | null>(null);
  const station = useStation(period);

  const view = { station, options, update, open: setModal };
  return (
    <div className={"app" + (options.light ? " light" : "")}>
      <Header
        station={station}
        page={page}
        change={(page) => update({ page })}
        light={options.light}
        toggle={() => update({ light: !options.light })}
        settings={() => setModal("settings")}
      />
      <main className="wrap">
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
      {modal && (
        <Modal title={modal === "settings" ? "Réglages" : "Détail des mesures"} close={() => setModal(null)}>
          {modal === "settings" ? (
            <Preferences {...view} close={() => setModal(null)} />
          ) : (
            <Details modal {...view} metric={modal} select={setModal} />
          )}
        </Modal>
      )}
    </div>
  );
}
