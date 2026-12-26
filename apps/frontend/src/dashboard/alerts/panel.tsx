import { useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  BellOff,
  Check,
  CloudRain,
  Download,
  MapPin,
  RotateCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  History,
  ExternalLink,
} from "lucide-react";
import {
  defaultAlerts,
  type AlertPlace,
  type AlertSettings,
  type WeatherNotice,
  type AlertCheck,
} from "@hollyweather/shared";
import {
  api,
  activate,
  browserDevice,
  ExpiredSubscription,
  message,
  type DeviceState,
  type Preview,
  type useInstall,
} from "./browser";
import { Rules } from "./rules";
import { cachedWeather } from "../weather/data";

type App = ReturnType<typeof useInstall>;
type Props = { place: AlertPlace; app: App; historyTab: boolean };

function Advice({ app, apple }: { app: App; apple: boolean }) {
  const [manual, setManual] = useState(false);
  if (app.installed) return null;
  return (
    <div className="nt-install">
      <button
        onClick={() => (app.install ? void app.install().catch(() => setManual(true)) : setManual((v) => !v))}
      >
        <Download size={17} /> Installer HollyWeather
      </button>
      {(manual || apple) && (
        <p>
          {apple
            ? "Dans Safari, touche Partager puis « Sur l’écran d’accueil ». Ouvre l’app depuis son icône pour activer les notifications."
            : "Dans le menu du navigateur, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ». Sur iPhone ou iPad, utilise le menu Partager de Safari."}
        </p>
      )}
    </div>
  );
}

function stamp(ms: number, zone?: string) {
  return new Date(ms).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
  });
}
function Notice({ item }: { item: WeatherNotice }) {
  return (
    <article className="nt-item">
      <strong>{item.title}</strong>
      <p>{item.body}</p>
      {item.url && (
        <a href={item.url} target="_blank" rel="noreferrer">
          Détail Météo-France <ExternalLink size={13} />
        </a>
      )}
    </article>
  );
}
function sources(check: AlertCheck) {
  const list = [];
  if (check.forecast === "error") list.push("Prévisions indisponibles");
  if (check.vigilance === "error") list.push("Vigilance indisponible");
  if (check.vigilance === "unsupported") list.push("Hors couverture de la vigilance française");
  return list.join(" · ");
}
function Journal({
  data,
  device,
  zone,
  unavailable,
}: {
  data?: Preview;
  device: DeviceState;
  zone?: string;
  unavailable: boolean;
}) {
  return (
    <>
      {!unavailable && (
        <div className="nt-group">
          <div className="nt-heading">
            <h3>Selon tes réglages</h3>
          </div>
          {!data ? (
            <p className="nt-note">Vérification en cours…</p>
          ) : (
            <>
              {data.notices.map((n) => (
                <Notice key={n.key} item={n} />
              ))}
              {!data.notices.length && !sources(data.check) && (
                <p className="nt-empty">
                  <ShieldCheck size={18} />
                  Aucun seuil atteint sur la période surveillée.
                </p>
              )}
              <p className="nt-note">Contrôle du {stamp(data.check.at, zone)} · Heure de la ville</p>
            </>
          )}
        </div>
      )}
      <div className="nt-group">
        <div className="nt-heading">
          <h3>Derniers envois</h3>
          {device.active && <span>{device.settings.place.name}</span>}
        </div>
        {device.active && device.history.length > 0 ? (
          device.history.map(({ sent, notice }) => (
            <div key={sent + notice.key} className="nt-sent">
              <small>
                {stamp(sent, device.settings.place.timezone)} ·{" "}
                {notice.kind === "vigilance" ? "Météo-France" : "Open-Meteo"}
              </small>
              <Notice item={notice} />
            </div>
          ))
        ) : (
          <p className="nt-note">Aucune notification envoyée pour cette ville sur cet appareil.</p>
        )}
      </div>
    </>
  );
}

const prefKey = "hollyweather.alerts.v1";
function withZone(place: AlertPlace) {
  return {
    ...place,
    timezone:
      place.timezone ||
      cachedWeather(place)?.timezone ||
      (place.country === "France" ? "Europe/Paris" : Intl.DateTimeFormat().resolvedOptions().timeZone),
  };
}

export function Alerts({ place, app, historyTab }: Props) {
  const [tab, setTab] = useState(historyTab);
  const [s, set] = useState<AlertSettings>(() => ({ ...defaultAlerts, place: withZone(place) }));
  const [device, setDevice] = useState<DeviceState>({ active: false });
  const [ready, setReady] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [data, setData] = useState<Preview>();
  const [previewError, failPreview] = useState(false);
  const [reload, retry] = useState(0);
  const [refresh, checkAgain] = useState(0);
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const compatible =
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  const denied = compatible && Notification.permission === "denied";
  const invalid = !s.enabled.length
    ? "Choisis au moins une alerte."
    : s.quiet && s.fromHour === s.toHour
      ? "Choisis deux heures différentes."
      : "";
  const changed = !device.active || JSON.stringify(s) !== JSON.stringify(device.settings);
  const diff = s.place.lat !== place.lat || s.place.lon !== place.lon;
  const quietDaily =
    s.quiet &&
    s.enabled.includes("daily") &&
    (s.fromHour < s.toHour
      ? s.dailyHour >= s.fromHour && s.dailyHour < s.toHour
      : s.dailyHour >= s.fromHour || s.dailyHour < s.toHour);
  const unavailable =
    apple && !app.installed
      ? "Installe d’abord l’app sur ton écran d’accueil."
      : !compatible
        ? "Les notifications nécessitent un navigateur compatible Web Push et une connexion sécurisée."
        : denied
          ? "Notifications bloquées. Autorise ce site dans les réglages de ton navigateur puis rouvre cette fenêtre."
          : app.failed
            ? "Installation interrompue. Recharge l’application pour réessayer."
            : "";
  useEffect(() => {
    let alive = true;
    async function load() {
      setReady(false);
      setError("");
      try {
        const [sub, config] = await Promise.all([
          compatible ? browserDevice() : undefined,
          api<{ publicKey: string }>(""),
        ]);
        const status: DeviceState = sub ? await api("/state", { subscription: sub }) : { active: false };
        if (!alive) return;
        setDevice(status);
        setKey(config.publicKey);
        if (status.active) set(status.settings);
        else {
          if (sub)
            setInfo("Abonnement à renouveler. Active les notifications pour reconnecter cet appareil.");
          try {
            const draft = JSON.parse(localStorage.getItem(prefKey) ?? "null");
            if (draft && Array.isArray(draft.enabled))
              set({ ...defaultAlerts, ...draft, place: withZone(place) });
          } catch {}
        }
        setReady(true);
      } catch (e) {
        if (alive) setError(message(e));
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [reload, compatible, place]);

  useEffect(() => {
    setData(undefined);
    failPreview(false);
    if (!ready || invalid) return;
    const ctrl = new AbortController();
    const load = () =>
      api<Preview>("/preview", { settings: s }, ctrl.signal)
        .then((result) => {
          if (!ctrl.signal.aborted) {
            setData(result);
            failPreview(false);
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) {
            setData(undefined);
            failPreview(true);
          }
        });
    const timer = setTimeout(load, 450);
    const interval = setInterval(load, 300000);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [s, ready, invalid, refresh]);

  const change = (patch: Partial<AlertSettings>) => {
    set((v) => ({ ...v, ...patch }));
    setInfo("");
    setError("");
  };
  async function run(action: "test" | "save" | "remove") {
    setBusy(action);
    setError("");
    setInfo("");
    try {
      if (action === "save") {
        const state = await activate(key, s);
        setDevice(state);
        if (state.active) set(state.settings);
        try {
          localStorage.setItem(prefKey, JSON.stringify({ ...s, place: undefined }));
        } catch {}
        setInfo(
          device.active ? "Préférences enregistrées." : "Notifications activées. Tu peux envoyer un test.",
        );
      } else {
        const subscription = await browserDevice();
        if (action === "test") {
          if (!subscription) throw new ExpiredSubscription();
          await api("/test", { subscription });
          setInfo("Test envoyé au service de notification. Vérifie sa réception.");
        } else {
          if (subscription) {
            await api("/remove", { subscription });
            await subscription.unsubscribe().catch(() => false);
          }
          setDevice({ active: false });
          setInfo("Notifications désactivées sur cet appareil.");
        }
      }
    } catch (e) {
      if (e instanceof ExpiredSubscription) setDevice({ active: false });
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  const active = device.active;
  return (
    <div className="nt">
      <div className="nt-scroll">
        <div className="nt-hero">
          <div>
            <small>{ready ? (active ? "Notifications actives" : "Sur cet appareil") : "Connexion…"}</small>
            <h3>
              <MapPin size={16} />
              {s.place.name}
            </h3>
            <p>
              {active ? "Surveillance toutes les 5 min" : "Reçois tes alertes même lorsque l’app est fermée."}
            </p>
          </div>
          <span className="nt-weather" aria-hidden="true">
            <CloudRain size={58} />
            <BellRing size={24} />
          </span>
        </div>
        <Advice app={app} apple={apple} />
        {ready && (
          <>
            {diff && (
              <button className="nt-link" onClick={() => change({ place: withZone(place) })}>
                <MapPin size={15} /> Utiliser {place.name} pour les alertes
              </button>
            )}
            {device.active && device.failed && (
              <p className="nt-warn">Le dernier envoi a échoué. Vérifie la réception avec un test.</p>
            )}
            <div className="nt-tabs">
              <button aria-pressed={!tab} onClick={() => setTab(false)}>
                <SlidersHorizontal size={16} />
                Réglages
              </button>
              <button aria-pressed={tab} onClick={() => setTab(true)}>
                <History size={17} />
                Suivi {data?.notices.length ? <b>{data.notices.length}</b> : null}
              </button>
            </div>
            {previewError || (data && sources(data.check)) ? (
              <div className="nt-warn">
                {previewError ? "Contrôle indisponible" : data && sources(data.check)}{" "}
                <button onClick={() => checkAgain((v) => v + 1)}>
                  <RotateCw size={14} />
                  Réessayer
                </button>
              </div>
            ) : null}
            {tab ? (
              <>
                <Journal
                  data={data}
                  device={device}
                  zone={s.place.timezone}
                  unavailable={!!invalid || previewError}
                />
                {active && device.check && (
                  <p className="nt-note">
                    Dernier contrôle automatique · {stamp(device.check.at, device.settings.place.timezone)}{" "}
                    {sources(device.check)}
                  </p>
                )}
                <button
                  className="nt-link"
                  onClick={() => (changed ? checkAgain((i) => i + 1) : retry((i) => i + 1))}
                >
                  <RotateCw size={15} />
                  Actualiser le suivi
                </button>
              </>
            ) : (
              <>
                {!previewError && !!data?.notices.length && (
                  <button className="nt-current" onClick={() => setTab(true)}>
                    <BellRing size={17} />
                    {data.notices[0].title} · Voir le suivi
                  </button>
                )}
                <fieldset disabled={!!busy}>
                  <Rules s={s} change={change} />
                </fieldset>
                {quietDaily && (
                  <p className="nt-warn">
                    Le bulletin est programmé pendant les heures silencieuses. Il ne sera pas envoyé.
                  </p>
                )}
                <p className="nt-note">
                  Les alertes restent liées à cette ville. Ton serveur conserve les réglages et transmet les
                  coordonnées à Open-Meteo et, en métropole, à l’API géographique de l’État. Les notifications
                  peuvent apparaître sur l’écran verrouillé. La réception dépend du réseau et du système de
                  ton appareil.
                </p>
              </>
            )}
          </>
        )}
      </div>
      <div className="nt-footer">
        {(error || unavailable || invalid || info) && (
          <p role="status" className={error || unavailable || invalid ? "nt-alert" : "nt-info"}>
            {error || unavailable || invalid || info}
          </p>
        )}
        {!ready && error ? (
          <button className="nt-save" onClick={() => retry((v) => v + 1)}>
            Réessayer
          </button>
        ) : (
          <>
            {active && (
              <button className="nt-remove" disabled={!!busy} onClick={() => void run("remove")}>
                <BellOff size={17} />
                Désactiver
              </button>
            )}
            {active && !changed ? (
              <button className="nt-save" disabled={!!busy || !!unavailable} onClick={() => void run("test")}>
                <Send size={16} />
                {busy === "test" ? "Envoi…" : "Envoyer un test"}
              </button>
            ) : (
              <button
                className="nt-save"
                disabled={!ready || !!busy || !!invalid || !!unavailable}
                onClick={() => void run("save")}
              >
                {active ? <Check size={18} /> : <Bell size={17} />}
                {busy === "save" ? "Activation…" : active ? "Enregistrer" : "Activer les notifications"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
