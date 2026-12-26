import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, LogOut, Radio, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { metrics, type Key } from "@hollyweather/shared";
import { format, formatThreshold, time } from "../metrics";
import { defaults, type View } from "../model";
import {
  defaultThresholds,
  nearThreshold,
  thresholdColor,
  thresholdKeys,
  thresholdRules,
  validThreshold,
  type Thresholds,
} from "../thresholds";
import { metricOptions } from "./metric-options";
import { Select } from "./select";
import "./settings-thresholds.css";

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-head flex items-center justify-between">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Fermer">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const sensors = metricOptions
  .filter(({ value }) => thresholdKeys.includes(value))
  .map((item) => {
    const { device, label } = metrics[item.value];
    const name = item.value === "rms" ? "Niveau sonore RMS" : label.replace(" IKEA", "");
    const source = device === "SEN63C" ? "ALPSTUGA" : device;
    return { ...item, label: name, group: source, compact: name + " · " + source };
  });

function thresholdLabel(key: Key, value: number | null | undefined) {
  if (value == null) return "Désactivé";
  const { unit } = metrics[key];
  return unit === "indice" ? "Indice " + format(key, value) : format(key, value) + " " + unit;
}

export function Preferences({ station, options, update, close }: View & { close: () => void }) {
  const [room, setRoom] = useState(options.room);
  const [animate, setAnimate] = useState(options.animate);
  const [alwaysShowThresholds, showThresholds] = useState(options.alwaysShowThresholds);
  const [selected, select] = useState<Key>("co2");
  const [edits, setEdits] = useState<Partial<Record<Key, { text: string; invalid: boolean }>>>({});
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const { decimals, unit } = metrics[selected];
  const rule = thresholdRules[selected]!;
  const initial = defaultThresholds[selected] ?? null;
  const thresholds: Thresholds = { ...options.thresholds };
  for (const key of thresholdKeys) {
    const change = edits[key];
    if (change) thresholds[key] = change.text === "" ? null : Number(change.text);
  }
  const errors = thresholdKeys.filter((key) => edits[key]?.invalid);
  const invalid = errors.includes(selected);
  const active = thresholdKeys.filter((key) => thresholds[key] != null).length;
  const limit = thresholds[selected];
  const near = validThreshold(selected, limit) ? nearThreshold(selected, limit) : undefined;
  const choices = sensors.map((item) => ({
    ...item,
    detail: edits[item.value]?.invalid ? "À corriger" : thresholdLabel(item.value, thresholds[item.value]),
  }));
  function edit(text: string, badInput = false) {
    // Un tiret isolé peut rester visible alors que le navigateur renvoie déjà une chaîne vide.
    if (!text && !badInput && input.current?.validity.badInput) input.current.value = "";
    const invalid = badInput || (text !== "" && !validThreshold(selected, Number(text)));
    setEdits((data) => ({ ...data, [selected]: { text, invalid } }));
  }
  return (
    <form
      className="settings hw-prefs"
      onSubmit={(e) => {
        e.preventDefault();
        if (errors.length) {
          select(errors[0]);
          requestAnimationFrame(() => input.current?.focus());
          return;
        }
        update({ room: room.trim() || defaults.room, animate, alwaysShowThresholds, thresholds });
        close();
      }}
    >
      <label>
        Nom de la pièce
        <input value={room} maxLength={24} onChange={(e) => setRoom(e.target.value)} required />
      </label>
      <label className="flex items-center justify-between">
        Animer les courbes et la météo
        <input type="checkbox" checked={animate} onChange={(e) => setAnimate(e.target.checked)} />
      </label>
      <section className="hw-thresholds" aria-label="Seuils des graphiques">
        <label className="flex items-center justify-between">
          Toujours afficher les seuils
          <input
            type="checkbox"
            checked={alwaysShowThresholds}
            aria-describedby={id + "-auto"}
            onChange={(e) => showThresholds(e.target.checked)}
          />
        </label>
        <p id={id + "-auto"}>
          Par défaut, le seuil apparaît dès qu’un relevé de la période visible s’en approche ou le dépasse. Ce
          repère personnel ne constitue pas une limite sanitaire.
        </p>
        <div className="hw-threshold-editor">
          <div className="hw-threshold-title">
            <h3>
              <SlidersHorizontal size={16} /> Seuil par mesure
            </h3>
            <span data-error={!!errors.length}>
              {errors.length
                ? errors.length + " à corriger"
                : active + (active > 1 ? " actifs sur " : " actif sur ") + thresholdKeys.length}
            </span>
          </div>
          <Select name="Mesure à personnaliser" items={choices} value={selected} onChange={select} />
          <div className="hw-threshold-row">
            <div className="hw-threshold-input" data-error={invalid}>
              <input
                key={selected}
                ref={input}
                type="number"
                inputMode={rule.min < 0 ? undefined : decimals ? "decimal" : "numeric"}
                min={rule.min}
                max={rule.max}
                step={10 ** -decimals}
                placeholder="Désactivé"
                aria-label={
                  "Seuil · " + choices.find((item) => item.value === selected)?.compact + " (" + unit + ")"
                }
                aria-invalid={invalid}
                aria-describedby={id + "-help" + (invalid ? " " + id + "-error" : "")}
                value={edits[selected]?.text ?? options.thresholds[selected] ?? ""}
                onChange={(e) => edit(e.currentTarget.value, !e.currentTarget.validity.valid)}
                onInvalid={(e) => {
                  e.preventDefault();
                  edit(e.currentTarget.value, true);
                  e.currentTarget.focus();
                }}
              />
              <span>{unit}</span>
              <button
                type="button"
                aria-label="Désactiver ce seuil"
                title="Désactiver ce seuil"
                disabled={!invalid && thresholds[selected] == null}
                onClick={() => edit("")}
              >
                <X size={15} />
              </button>
            </div>
            <button
              type="button"
              className="hw-threshold-reset"
              aria-label={"Réinitialiser ce seuil · Par défaut " + thresholdLabel(selected, initial)}
              disabled={!invalid && (thresholds[selected] ?? null) === initial}
              onClick={() => edit(String(initial ?? ""))}
            >
              <RotateCcw size={15} />
              <span>
                Par défaut<small>{thresholdLabel(selected, initial)}</small>
              </span>
            </button>
          </div>
          {invalid && (
            <p id={id + "-error"} role="alert">
              Saisis {decimals ? "un nombre" : "un entier"} de {rule.min.toLocaleString("fr-FR")} à{" "}
              {rule.max.toLocaleString("fr-FR")} {unit}
              {decimals > 0 && `, avec ${decimals} décimale${decimals > 1 ? "s" : ""} au maximum`}.
            </p>
          )}
          <div id={id + "-help"}>
            {!invalid && limit != null && near != null && (
              <p className="hw-limit-scale">
                {near < limit && (
                  <span style={{ color: thresholdColor("near", options.light) }}>
                    Proche dès {formatThreshold(selected, near)}
                  </span>
                )}
                <span style={{ color: thresholdColor("high", options.light) }}>
                  Atteint dès {formatThreshold(selected, limit)}
                </span>
              </p>
            )}
            <p>
              {rule.note}{" "}
              {limit == null
                ? "Entre une valeur pour activer ce seuil."
                : "Efface la valeur pour désactiver ce seuil."}
            </p>
          </div>
        </div>
      </section>
      <div className="connection">
        <h3 className="flex items-center">
          <Radio size={18} /> ESP32-S3 · {station.status.port || "USB"}
        </h3>
        <p>
          {!station.connected
            ? "Serveur inaccessible"
            : !station.status.open
              ? "Station indisponible"
              : station.live
                ? "Réception en direct"
                : "En attente de mesures"}
        </p>
        <p>Dernière réception à {time(station.status.last ?? 0)}</p>
      </div>
      <div className="hw-session-actions">
        {station.signOut && (
          <button type="button" className="hw-sign-out flex items-center" onClick={station.signOut}>
            <LogOut size={16} /> Se déconnecter
          </button>
        )}
        <button className="submit flex items-center" type="submit">
          <Check size={18} /> Enregistrer
        </button>
      </div>
    </form>
  );
}
