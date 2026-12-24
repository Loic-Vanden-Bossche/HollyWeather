import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Radio, X } from "lucide-react";
import { time } from "../metrics";
import { defaults, type Options, type View } from "../model";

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

export function Preferences({ station, options, save }: View & { save: (opt: Options) => void }) {
  const [room, setRoom] = useState(options.room);
  const [animate, setAnimate] = useState(options.animate);
  return (
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        save({ ...options, room: room.trim() || defaults.room, animate });
      }}
    >
      <label>
        Nom de la pièce
        <input value={room} maxLength={24} onChange={(e) => setRoom(e.target.value)} required />
      </label>
      <label className="flex items-center justify-between">
        Animer les courbes
        <input type="checkbox" checked={animate} onChange={(e) => setAnimate(e.target.checked)} />
      </label>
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
        <p>Dernière réception à {time(station.status.last ?? 0)} · Historique local de 24 h</p>
      </div>
      <button className="submit flex items-center" type="submit">
        <Check size={18} /> Enregistrer
      </button>
    </form>
  );
}
