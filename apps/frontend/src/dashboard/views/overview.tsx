import { Info, MapPin, Radar } from "lucide-react";
import { metrics } from "@hollyweather/shared";
import { Range } from "../components/range";
import { Card, Digits } from "../components/readings";
import { climate, menu, short, styles, time, today } from "../metrics";
import type { Open, View } from "../model";

function Hero({ station, options, open }: View & Open) {
  const { latest, now, live, fresh } = station;
  const presence = fresh("presence") ? latest.presence?.[1] : undefined;
  const distance = fresh("distance") ? latest.distance?.[1] : undefined;
  const detected = presence === 1;
  return (
    <section className="hero">
      <div className="hero-heading">
        <h1 className="flex items-center">
          <MapPin size={26} strokeWidth={2} />
          {options.room}
        </h1>
        <div className="date flex items-center">
          <span>{today(now)}</span>
          <i />
          {time(now)}
        </div>
      </div>
      <div className="climate flex">
        {climate.map(({ title, options: [key] }) => {
          const source = short[key];
          const { icon: Icon } = styles[key];
          return (
            <button key={key} onClick={() => open(key)} title={"Comprendre la mesure · " + source}>
              <div className="climate-label flex items-center">
                <Icon size={18} />
                {title}
                <Info size={13} />
              </div>
              <div className="climate-number">
                <Digits metric={key} value={latest[key]?.[1]} station={station} animate={options.animate} />
                <small>{metrics[key].unit}</small>
              </div>
              <span className="climate-source">{source}</span>
              {!fresh(key) && (
                <span className="old">{latest[key] ? "Relevé à " + time(latest[key][0]) : "En attente"}</span>
              )}
            </button>
          );
        })}
      </div>
      <button
        className="occupancy flex items-center"
        title="Comprendre la détection du radar"
        onClick={() => open(detected && distance ? "distance" : "presence")}
      >
        <Radar size={19} />
        {!live || presence === undefined
          ? "Radar en attente"
          : detected
            ? "Présence détectée"
            : "Aucune présence"}
        {detected && distance !== undefined && (
          <>
            {" "}
            · <Digits metric="distance" value={distance} station={station} animate={options.animate} /> cm
          </>
        )}
        <Info size={14} />
      </button>
    </section>
  );
}

export function Overview(view: View & Open) {
  return (
    <>
      <Hero {...view} />
      <div className="tool overview flex items-center justify-between">
        <h2>
          {view.station.window.fixed
            ? "Mesures de la période"
            : view.station.live
              ? "Mesures en direct"
              : "Dernières mesures"}
        </h2>
        <Range {...view} />
      </div>
      <div className="cards grid">
        {menu.map((item) => (
          <Card key={item.title} item={item} {...view} />
        ))}
      </div>
    </>
  );
}
