import { ChevronRight, Cpu } from "lucide-react";
import { instruments, keys, metrics, type Instrument } from "@hollyweather/shared";
import { color, format, formatThreshold, styles, time } from "../metrics";
import type { Open, View } from "../model";
import { currentThreshold, thresholdColor } from "../thresholds";

const columns: Instrument[][] = [["AHT20", "BMP280", "SGP41"], ["BH1750", "INMP441", "LD2410C"], ["SEN63C"]];
export function Instruments({ station, open, options }: Pick<View, "station" | "options"> & Open) {
  return (
    <>
      <div className="section-title">
        <h1>Capteurs</h1>
        <p>{keys.length} mesures et états · Sélectionne une ligne pour découvrir comment lire sa courbe.</p>
      </div>
      <div className="instruments grid">
        {columns.map((column) => (
          <div key={column[0]} className="instrument-column">
            {column.map((id) => (
              <article className="panel instrument" key={id}>
                <div className="instrument-header flex items-center">
                  <Cpu size={21} />
                  <div>
                    <h2>{id}</h2>
                    <p>{instruments[id]}</p>
                  </div>
                </div>
                {keys
                  .filter((k) => metrics[k].device === id)
                  .map((key) => {
                    const { icon: Icon } = styles[key];
                    const { label, interval, unit } = metrics[key];
                    const point = station.latest[key];
                    const stale = !station.fresh(key);
                    const alert = stale
                      ? undefined
                      : currentThreshold(key, options.thresholds[key], point?.[1]);
                    const highlight = alert ? thresholdColor(alert.state, options.light) : undefined;
                    return (
                      <button
                        key={key}
                        className="instrument-row flex items-center"
                        style={color(key)}
                        onClick={() => open(key)}
                      >
                        <Icon size={18} />
                        <span>
                          {label}
                          <small>
                            {!point
                              ? key === "distance" &&
                                station.fresh("presence") &&
                                station.latest.presence?.[1] === 0
                                ? "Aucune cible"
                                : "En attente"
                              : (stale ? "Dernier relevé à " : !interval ? "Changement à " : "Mesure à ") +
                                time(point[0])}
                          </small>
                          {alert && (
                            <small style={{ color: highlight }}>
                              {alert.state === "high" ? "Seuil atteint" : "Seuil proche"} ·{" "}
                              {formatThreshold(key, alert.value)}
                            </small>
                          )}
                        </span>
                        <b className={stale ? "muted" : ""} style={{ color: highlight }}>
                          {format(key, point?.[1])} {unit}
                        </b>
                        <ChevronRight size={16} />
                      </button>
                    );
                  })}
              </article>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
