import { useEffect, useState, useRef } from "react";

// L’URL est utilisable avec --kiosk. Seul un geste utilisateur permet le plein écran natif.
export function useDisplay() {
  const [display, setDisplay] = useState<boolean | null>(null);
  const entered = useRef(false);
  useEffect(() => {
    function read() {
      entered.current = false;
      setDisplay(new URL(location.href).searchParams.get("mode") === "station");
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => {
    if (!display) return;
    const root = document.documentElement;
    root.classList.add("station-locked");
    let active = true;
    let lock: WakeLockSentinel | undefined;
    async function keepAwake() {
      if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
      try {
        const granted = await navigator.wakeLock.request("screen");
        if (!active) await granted.release();
        else lock = granted;
      } catch {
        /* Le système peut refuser la veille prolongée. */
      }
    }
    function exit() {
      const url = new URL(location.href);
      url.searchParams.delete("mode");
      history.replaceState(history.state, "", url);
      setDisplay(false);
    }
    function changed() {
      if (entered.current && !document.fullscreenElement) exit();
    }
    function escape(e: KeyboardEvent) {
      if (
        [
          "Tab",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          " ",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.key)
      )
        e.preventDefault();
      if (e.key !== "Escape" || !entered.current) return;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      else exit();
    }
    const block = (event: Event) => event.preventDefault();
    keepAwake();
    document.addEventListener("contextmenu", block);
    document.addEventListener("visibilitychange", keepAwake);
    document.addEventListener("fullscreenchange", changed);
    window.addEventListener("keydown", escape);
    return () => {
      root.classList.remove("station-locked");
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("visibilitychange", keepAwake);
      document.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("keydown", escape);
      active = false;
      void lock?.release().catch(() => {});
    };
  }, [display]);
  function enter() {
    entered.current = true;
    setDisplay(true);
    const url = new URL(location.href);
    url.searchParams.set("mode", "station");
    url.hash = "";
    history.replaceState(history.state, "", url);
    if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => {});
  }
  return { display, enter };
}
