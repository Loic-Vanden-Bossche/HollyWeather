import { MapPin, Radar } from "lucide-react";
import { metrics, type Period } from "@hollyweather/shared";
import { Card, Range } from "../components/readings";
import { format, menu, styles, time, today } from "../metrics";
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
        {(["temperature", "humidity", "pressure"] as const).map((key) => {
          const { icon: Icon } = styles[key];
          return (
            <button key={key} onClick={() => open(key)} title={"Détail · " + metrics[key].device}>
              <div className="climate-label flex items-center">
                <Icon size={18} />
                {metrics[key].label}
              </div>
              <div className="climate-number">
                {format(key, latest[key]?.[1])}
                <small>{metrics[key].unit}</small>
              </div>
              {!fresh(key) && latest[key] && <span className="old">Dernier relevé</span>}
            </button>
          );
        })}
      </div>
      <button
        className="occupancy flex items-center"
        onClick={() => open(distance ? "distance" : "presence")}
      >
        <Radar size={19} />
        {!live || presence === undefined
          ? distance
            ? "Distance radar"
            : "Radar en attente"
          : detected
            ? "Présence détectée"
            : "Aucune présence"}
        {presence !== 0 && distance !== undefined && distance > 0 && " · " + distance + " cm"}
      </button>
    </section>
  );
}

export function Overview({ setPeriod, ...view }: View & Open & { setPeriod: (period: Period) => void }) {
  return (
    <>
      <Hero {...view} />
      <div className="tool overview flex items-center justify-between">
        <h2>Mesures en direct</h2>
        <Range station={view.station} setPeriod={setPeriod} />
      </div>
      <div className="cards grid">
        {menu.map((item) => (
          <Card key={item.title} item={item} {...view} />
        ))}
      </div>
    </>
  );
}
