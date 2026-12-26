// Le flux SSE peut rester ouvert pendant des heures sans nouvelle requête HTTP.
// Seule la réponse directe du proxy fait foi pour l'état de la session.
const interval = 10 * 60_000;
const retry = 30_000;
const channelName = "hollyweather.session";
const guard = "hollyweather.portal";
const logout = "/oauth2/sign_out?rd=%2F";

function portal() {
  const { pathname, search } = window.location;
  const local = /^\/(?![\/\\]|%2f|%5c)/i.test(pathname) ? pathname + search : "/";
  return "/oauth2/sign_in?rd=" + encodeURIComponent(local);
}

export function watchSession(active: (signOut: () => void) => void, ended: (url: string) => void) {
  if (window.location.protocol !== "https:") return;
  let closed = false;
  let authenticated = false;
  let channel: BroadcastChannel | undefined;
  let timer: number | undefined;
  let pending: AbortController | undefined;
  let nextLossCheck = 0;

  function close() {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    pending?.abort();
    channel?.close();
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("online", resume);
    window.removeEventListener("storage", onStorage);
  }

  function leave(url: string) {
    if (closed) return;
    close();
    ended(url);
    // Si le portail nous renvoie immédiatement ici, attendre une action explicite.
    if (url !== logout) {
      try {
        const now = Date.now();
        const previous = window.sessionStorage.getItem(guard);
        if (previous && Math.abs(now - Number(previous)) < 60_000) return;
        window.sessionStorage.setItem(guard, String(now));
      } catch {
        // Stockage facultatif. Le portail demande toujours un clic pour ouvrir Google.
      }
    }
    window.location.replace(url);
  }

  function signOut() {
    if (closed || !authenticated) return;
    try {
      if (channel) channel.postMessage("sign-out");
      else {
        window.localStorage.setItem(channelName, "sign-out");
        window.localStorage.removeItem(channelName);
      }
    } catch {
      // La déconnexion locale reste possible si les échanges entre onglets sont bloqués.
    }
    leave(logout);
  }

  function onStorage(event: StorageEvent) {
    if (event.key === channelName && event.newValue === "sign-out") leave(portal());
  }

  function schedule(delay: number, run: () => void = check) {
    window.clearTimeout(timer);
    if (!closed && !document.hidden) timer = window.setTimeout(run, delay);
  }

  async function check() {
    if (closed || pending || document.hidden) return;
    window.clearTimeout(timer);
    const request = new AbortController();
    pending = request;
    const timeout = window.setTimeout(() => request.abort(), 12_000);
    let delay = retry;
    try {
      const response = await window.fetch("/oauth2/auth", {
        method: "GET",
        mode: "same-origin",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
        signal: request.signal,
      });
      if (closed || request.signal.aborted || response.redirected) return;
      if (response.status === 401 || response.status === 403) {
        leave(portal());
      } else if (response.status === 202) {
        delay = interval;
        if (!authenticated) {
          authenticated = true;
          try {
            window.sessionStorage.removeItem(guard);
          } catch {
            // Stockage facultatif.
          }
        }
        active(signOut);
      } else if (!authenticated && [200, 404, 405].includes(response.status)) {
        // Export statique autonome, éventuellement avec un fallback HTML.
        close();
      }
    } catch {
      // Réseau, délai dépassé ou proxy indisponible. Garder les mesures à l'écran.
    } finally {
      window.clearTimeout(timeout);
      pending = undefined;
      schedule(delay);
    }
  }

  function resume() {
    window.clearTimeout(timer);
    if (!document.hidden) void check();
  }

  function lost() {
    if (closed || pending || document.hidden) return;
    // EventSource peut répéter onerror toutes les quelques secondes.
    const now = Date.now();
    const remaining = nextLossCheck - now;
    if (remaining > 0 && remaining <= retry) return schedule(remaining, lost);
    nextLossCheck = now + retry;
    void check();
  }

  try {
    channel = new window.BroadcastChannel(channelName);
    channel.onmessage = ({ data }) => {
      if (data === "sign-out") leave(portal());
    };
  } catch {
    window.addEventListener("storage", onStorage);
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pageshow", resume);
  window.addEventListener("online", resume);
  resume();
  return { close, lost };
}
