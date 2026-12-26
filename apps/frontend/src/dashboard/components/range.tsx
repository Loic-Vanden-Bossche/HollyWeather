import { useState } from "react";
import { CalendarRange, Download, BookOpen, Database, Layers3 } from "lucide-react";
import { periods, keys, type Key, type Period } from "@hollyweather/shared";
import { Select } from "./select";
import { metricOptions } from "./metric-options";
import type { View } from "../model";
import { Modal } from "./dialogs";
import { Indicator } from "./motion";

type RangeProps = View & { only?: Key };
const shortcuts = ["1 min", "5 min", "15 min", "1 h", "24 h"] as const;

function localDate(ms: number) {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function Picker({ station, update, close }: Pick<View, "station" | "update"> & { close: () => void }) {
  const end = typeof station.period === "object" ? station.period.until : station.now || Date.now();
  const [start, setStart] = useState(localDate(end - station.duration));
  const [finish, setFinish] = useState(localDate(end));
  const from = Date.parse(start),
    until = Date.parse(finish);
  const error =
    !Number.isFinite(from + until) || from < 0
      ? "Renseigne les deux dates."
      : from >= until
        ? "La fin doit être postérieure au début."
        : until > (station.now || Date.now())
          ? "La fin est dans le futur."
          : "";
  function apply(period: Period) {
    update({ period });
    close();
  }
  return (
    <Modal title="Période des graphiques" close={close}>
      <form
        className="settings date-picker"
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) apply({ from, until });
        }}
      >
        <div className="quick-periods">
          {(Object.keys(periods) as (keyof typeof periods)[]).map((p) => (
            <button type="button" key={p} aria-pressed={p === station.period} onClick={() => apply(p)}>
              {p}
            </button>
          ))}
        </div>
        <p>Plage personnalisée · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
        <label>
          Début
          <input required type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Fin
          <input required type="datetime-local" value={finish} onChange={(e) => setFinish(e.target.value)} />
        </label>
        {error && <span role="alert">{error}</span>}
        <button className="submit" disabled={!!error}>
          Appliquer la période
        </button>
      </form>
    </Modal>
  );
}

function stamp(ms: number) {
  return new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function ExportDialog({ station, only, options, update, close }: RangeProps & { close: () => void }) {
  const [metric, setMetric] = useState<string>(only ?? "");
  const [allTime, setAllTime] = useState(false);
  const format = options.exportFormat;
  const period = station.period;
  const label =
    typeof period === "object"
      ? stamp(period.from) + " – " + stamp(period.until)
      : "Fenêtre glissante · " + period;
  const params = new URLSearchParams(allTime ? "all=true" : station.query);
  params.set("format", format);
  if (metric) params.set("metric", metric);
  return (
    <Modal title="Exporter les relevés" close={close}>
      <form className="settings export-settings" onSubmit={(event) => event.preventDefault()}>
        <div>
          Période
          <Select
            name="Période"
            value={allTime ? "all" : "window"}
            items={[
              { value: "window", label, icon: <CalendarRange size={17} /> },
              { value: "all", label: "Tout l’historique", icon: <Database size={17} /> },
            ]}
            onChange={(value) => setAllTime(value === "all")}
          />
        </div>
        <div>
          Mesures
          <Select
            name="Mesures"
            value={metric}
            onChange={setMetric}
            items={[
              { value: "", label: "Toutes les mesures (" + keys.length + ")", icon: <Layers3 size={17} /> },
              ...metricOptions,
            ]}
          />
        </div>
        <fieldset>
          <legend>Format</legend>
          <div className="segments flex">
            <Indicator value={format} />
            <button
              type="button"
              aria-pressed={format === "pandas"}
              onClick={() => update({ exportFormat: "pandas" })}
            >
              pandas · CSV.gz
            </button>
            <button
              type="button"
              aria-pressed={format === "csv"}
              onClick={() => update({ exportFormat: "csv" })}
            >
              Tableur · CSV
            </button>
          </div>
          <p>
            Une ligne par relevé brut, horodatée en UTC.{" "}
            {format === "pandas"
              ? "Lecture directe avec pandas.read_csv()."
              : "Séparateur point-virgule et décimales françaises."}
          </p>
        </fieldset>
        <a className="submit flex items-center" href={"/api/export?" + params.toString()} download>
          <Download size={17} /> Télécharger {format === "pandas" ? "le CSV.gz" : "le CSV"}
        </a>
        {format === "pandas" && (
          <a
            className="notebook-link flex items-center justify-center"
            href="/hollyweather-pandas.ipynb"
            download
          >
            <BookOpen size={16} /> Télécharger le notebook pandas
          </a>
        )}
      </form>
    </Modal>
  );
}

export function Range({ station, options, update, only }: RangeProps) {
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const period = station.period;
  const custom = typeof period === "object";
  const label = custom
    ? stamp(period.from) + " – " + stamp(period.until)
    : shortcuts.some((p) => p === period)
      ? "Période"
      : period;
  return (
    <div className="range flex items-center">
      {!custom && (
        <div className="segments flex" role="group" aria-label="Période des graphiques">
          <Indicator value={period} />
          {shortcuts.map((p) => (
            <button key={p} aria-pressed={p === period} onClick={() => update({ period: p })}>
              {p}
            </button>
          ))}
        </div>
      )}
      <button
        className="calendar-button"
        aria-label={"Choisir une période · " + label}
        aria-haspopup="dialog"
        title="Périodes et dates personnalisées"
        aria-pressed={label !== "Période"}
        onClick={() => setOpen(true)}
      >
        <CalendarRange size={17} />
        <span>{label}</span>
      </button>
      {custom && (
        <button className="resume" onClick={() => update({ period: "5 min" })}>
          Direct
        </button>
      )}
      <button
        className="download icon-btn"
        title="Exporter les relevés"
        aria-label="Exporter les relevés"
        aria-haspopup="dialog"
        onClick={() => setExporting(true)}
      >
        <Download size={18} />
      </button>
      {exporting && (
        <ExportDialog
          station={station}
          options={options}
          update={update}
          only={only}
          close={() => setExporting(false)}
        />
      )}
      {open && <Picker station={station} update={update} close={() => setOpen(false)} />}
    </div>
  );
}
