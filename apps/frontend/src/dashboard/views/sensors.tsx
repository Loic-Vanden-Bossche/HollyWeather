import { ChevronRight, Cpu } from "lucide-react";
import { instruments, keys, metrics, type Instrument } from "@hollyweather/shared";
import { color, format, styles, time } from "../metrics";
import type { Open } from "../model";
import type { Station } from "../use-station";

const columns: Instrument[][] = [["AHT20", "BMP280", "SGP41"], ["BH1750", "INMP441", "LD2410C"], ["SEN63C"]];
export function Instruments({ station, open }: { station: Station } & Open) {
  return (
    <>
      <div className="section-title">
        <h1>Capteurs</h1>
        <p>Les sept modules de la station · {keys.length} mesures et états</p>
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
                              ? "En attente"
                              : (stale ? "Dernier relevé à " : !interval ? "Changement à " : "Mesure à ") +
                                time(point[0])}
                          </small>
                        </span>
                        <b className={stale ? "muted" : ""}>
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
