import { useEffect, useState } from "react";
import type { AlertCheck, AlertSettings, AlertHistory, WeatherNotice } from "@hollyweather/shared";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export function useInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const media = matchMedia("(display-mode: standalone)");
    const check = () =>
      setInstalled(media.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
    const ready = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const done = () => {
      setPrompt(undefined);
      setInstalled(true);
    };
    check();
    media.addEventListener("change", check);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => setFailed(true));
    }
    return () => {
      media.removeEventListener("change", check);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === "accepted") setInstalled(true);
  }
  return { installed, install: prompt ? install : undefined, failed };
}

export type DeviceState =
  | { active: false }
  | { active: true; settings: AlertSettings; history: AlertHistory[]; check?: AlertCheck; failed?: number };
export type Preview = { check: AlertCheck; notices: WeatherNotice[] };
export class ExpiredSubscription extends Error {
  constructor() {
    super("Abonnement expiré. Active les notifications à nouveau pour le renouveler.");
  }
}

export async function api<T>(url: string, body?: object, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(32000);
  const response = await fetch("/api/alerts" + url, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-HollyWeather": "1" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (url === "/test" && (response.status === 410 || response.status === 404))
    throw new ExpiredSubscription();
  if (response.status === 429) throw Error("Limite atteinte. Patiente 30 secondes avant de réessayer.");
  if (response.status === 400)
    throw Error("Vérifie les réglages et la compatibilité du navigateur avec Web Push.");
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw Error("Service indisponible. Vérifie la connexion et la session Google.");
  return response.json();
}

export function message(e: unknown) {
  if (e instanceof DOMException && e.name === "NotAllowedError")
    return "Autorise les notifications dans les réglages de ton navigateur.";
  if (e instanceof Error && !(e instanceof TypeError) && !(e instanceof DOMException)) return e.message;
  return "Connexion impossible. Vérifie le réseau, la session Google et les autorisations du navigateur.";
}

export async function browserDevice() {
  if (!("serviceWorker" in navigator)) return;
  const manager = await navigator.serviceWorker.getRegistration("/");
  return manager?.pushManager?.getSubscription();
}
export async function activate(publicKey: string, settings: AlertSettings) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    throw Error("Autorisation non accordée. Vérifie les réglages de notification de ce site.");
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg?.active) throw Error("Application en cours d’installation. Réessaie dans quelques secondes.");
  const bytes = Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
  let sub = await reg.pushManager.getSubscription();
  const key = sub?.options?.applicationServerKey;
  // Après un 410 du relais, Chrome peut encore renvoyer le point de terminaison révoqué.
  // Ne le réutiliser que si le serveur le connaît toujours, y compris avec deux onglets.
  if (
    sub &&
    ((key && !bytes.every((byte, i) => new Uint8Array(key)[i] === byte)) ||
      !(await api<DeviceState>("/state", { subscription: sub })).active)
  ) {
    await sub.unsubscribe();
    sub = null;
  }
  const subscription =
    sub ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }));
  return api<DeviceState>("/save", { subscription, settings });
}
