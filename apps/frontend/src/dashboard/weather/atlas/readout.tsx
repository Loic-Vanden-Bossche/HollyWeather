import { X, Crosshair, Wind, Layers } from "lucide-react";
import { useEffect, useState } from "react";

import { local, value, heading } from "../format";
import { sourceAt, getSpot, interpolate, windAt, type Field, type Grid, type Spot } from "./fields";
import { coord } from "./geometry";

type Point = { lng: number; lat: number };

// La valeur du point ne dépend pas du zoom. En cas d'échec, la grille
// visible fournit une estimation explicitement signalée comme interpolée.
function useSpot(field: Field | undefined, point: Point, time?: number) {
  const [sample, save] = useState<{ key: string; spot: Spot }>();
  const key = [field?.group, point.lng, point.lat, time].join("/");
  useEffect(() => {
    if (!field || !time) return;
    let active = true;
    const timer = setTimeout(() => {
      getSpot(field, point.lat, point.lng)
        .then((spot) => {
          if (active) save({ key, spot });
        })
        .catch(() => {});
    }, 240);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, field, time, point.lat, point.lng]);
  return sample?.key === key ? sample.spot : undefined;
}

export function Readout({
  field,
  grid,
  point,
  flow,
  zone,
  onClose,
  preview,
}: {
  field?: Field;
  grid?: Grid;
  point: Point;
  flow?: Grid;
  zone: string;
  onClose?: () => void;
  preview?: boolean;
}) {
  const estimate = grid && field ? interpolate(grid, field, point.lng, point.lat) : null;
  const usesSpot = grid && "patches" in grid && estimate !== null && field?.id !== "wind_speed_10m";
  const spot = useSpot(usesSpot ? field : undefined, point, grid?.time);
  const localModel = grid && sourceAt(grid, point.lng, point.lat);
  const vectors = field?.id === "wind_speed_10m" ? grid : flow;
  const windModel = vectors && sourceAt(vectors, point.lng, point.lat);
  const reading = field && spot?.reading[field.id];
  const v = reading ?? estimate;
  const wind = vectors && windAt(vectors, point.lng, point.lat);
  const dir = wind && ((Math.atan2(-wind.u, -wind.v) * 180) / Math.PI + 360) % 360;
  const speed = wind && Math.hypot(wind.u, wind.v) * 3.6;
  const instant =
    (reading != null ? spot?.time : undefined) ??
    localModel?.time ??
    grid?.time ??
    windModel?.time ??
    vectors?.time;
  const origin = localModel ?? (!grid ? windModel : null);
  const step = origin && (origin.east - origin.west) / (origin.width - 1);
  const label = origin
    ? origin.model + " · " + step!.toLocaleString("fr-FR", { maximumFractionDigits: 3 }) + "°"
    : reading != null
      ? "Modèle au point"
      : v == null && (field || speed == null)
        ? "Hors couverture"
        : "Grille interpolée";
  if (preview) {
    const isWind = (!field || field.id === "wind_speed_10m") && speed != null;
    if (!field && !isWind && !onClose) return null;
    return (
      <div
        key={field?.id ?? "wind"}
        className="at-summary at-glass"
        title={label + " · " + local(instant, zone)}
      >
        {isWind ? <Wind size={16} /> : <Layers size={15} />}
        <div>
          <strong>{isWind ? "Vent à 10 m" : (field?.name ?? "Sonde")}</strong>
          <b>
            {isWind
              ? speed < 0.29
                ? "Calme"
                : heading(dir ?? null) + " · " + value(speed, " km/h", 1)
              : field
                ? v === null
                  ? "Hors couverture"
                  : value(v, " " + field.unit, field.digits)
                : coord(point.lng, point.lat)}
            {instant && <time> · {local(instant, zone)}</time>}
          </b>
          {field && <i style={{ background: "linear-gradient(90deg," + field.colors.join(",") + ")" }} />}
        </div>
        {onClose && (
          <button aria-label="Fermer la sonde" onClick={onClose}>
            <X size={14} />
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="at-readout at-glass">
      <div className="at-position">
        <Crosshair size={15} />
        {coord(point.lng, point.lat)}
        {onClose && (
          <button aria-label="Fermer la sonde" onClick={onClose}>
            <X size={15} />
          </button>
        )}
      </div>
      {field && grid && (field.id !== "wind_speed_10m" || speed == null) && (
        <div key={field.id} className="at-measure">
          {field.name}
          <b>{value(v, " " + field.unit, field.digits)}</b>
        </div>
      )}
      {speed != null && (
        <div>
          <Wind size={15} />
          Vent à 10 m
          <b>
            {speed < 0.29 ? "Calme" : heading(dir ?? null)} · {value(speed, " km/h", 1)}
          </b>
        </div>
      )}
      {(grid || flow) && (
        <small>
          {label} · {local(instant, zone)}
          {windModel && windModel.model !== origin?.model && (
            <span className="at-wind-source">
              Vent · {windModel.model} · {local(windModel.time, zone)}
            </span>
          )}
        </small>
      )}
    </div>
  );
}

export function Legend({
  field,
  grid,
  rain,
  zone,
}: {
  field?: Field;
  grid?: Grid;
  rain: boolean;
  zone: string;
}) {
  if (!field && !rain) return null;
  return (
    <div className="at-keys">
      {field && grid && (
        <div key={field.id} className="at-key at-glass">
          <div>
            <strong>
              {field.name} {field.unit && "· " + field.unit}
            </strong>
            <span>
              {"bands" in grid && grid.bands.some((b) => b.time !== grid.time) ? (
                grid.bands.map((b) => (
                  <span key={b.model} className="at-domain-time">
                    {b.model} · {local(b.time, zone)}
                  </span>
                ))
              ) : (
                <>
                  {"bands" in grid
                    ? grid.bands.length === 1
                      ? grid.bands[0].model
                      : grid.bands.every((b) => b.model.startsWith("CAMS "))
                        ? "CAMS Europe + Monde"
                        : "Modèle"
                    : "Estimation régionale"}{" "}
                  · {local(grid.time, zone)}
                </>
              )}
            </span>
          </div>
          <i style={{ background: "linear-gradient(90deg," + field.colors.join(",") + ")" }} />
          <div>
            {field.stops.map((v) => (
              <span key={v}>{v.toLocaleString("fr-FR")}</span>
            ))}
          </div>
        </div>
      )}
      {rain && (
        <div className="at-key at-glass at-db">
          <div>
            <strong>Radar · dBZ</strong>
            <span>Réflectivité</span>
          </div>
          <i />
          <div>
            <span>Faible</span>
            <span>Modérée</span>
            <span>Forte</span>
          </div>
        </div>
      )}
    </div>
  );
}
export function Credits({
  photo,
  model,
  rain,
  terrain,
  cam,
}: {
  photo: boolean;
  model: boolean;
  rain: boolean;
  terrain: boolean;
  cam: boolean;
}) {
  return (
    <div className="at-credit">
      {rain && (
        <a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">
          RainViewer
        </a>
      )}
      {model && (
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo{cam ? " · CAMS" : ""}
        </a>
      )}
      <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
        OpenFreeMap
      </a>
      <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
        © OpenMapTiles
      </a>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap
      </a>
      {terrain && (
        <a
          href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
          target="_blank"
          rel="noreferrer"
        >
          Relief Mapzen · EU-DEM, USGS, NOAA
        </a>
      )}
      {photo && (
        <>
          <a href="https://maps.eox.at/" target="_blank" rel="noreferrer">
            EOX::Maps
          </a>
          <a href="https://cloudless.eox.at/" target="_blank" rel="noreferrer">
            EOxCloudless
          </a>
          <a href="https://eox.at/" target="_blank" rel="noreferrer">
            © EOX IT Services GmbH
          </a>
          <span>Données Copernicus Sentinel 2024 modifiées</span>
          <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC-SA 4.0
          </a>
        </>
      )}
    </div>
  );
}
