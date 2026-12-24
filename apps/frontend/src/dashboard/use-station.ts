import { useEffect, useRef, useState } from "react";
import {
  Key,
  keys,
  Latest,
  Period,
  periods,
  Series,
  Status,
  StreamEvent,
  metrics,
} from "@hollyweather/shared";

export function useStation(period: Period) {
  const [latest, setLatest] = useState<Latest>({});
  const [series, setSeries] = useState<Series>({});
  const [status, setStatus] = useState<Status>({ port: "", open: false, last: null, since: null });
  const [connected, setConnected] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [connection, setConnection] = useState(0);
  const duration = periods[period] * 1000;
  const windowSize = useRef(duration);
  const serverClockOffset = useRef(0);
  useEffect(() => {
    windowSize.current = duration;
  }, [duration]);

  useEffect(() => {
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now() - serverClockOffset.current), 1000);
    return () => clearInterval(clock);
  }, []);

  useEffect(() => {
    const source = new EventSource("/api/stream");
    source.onerror = () => {
      setConnected(false);
      setFailed(true);
    };
    source.onmessage = ({ data }) => {
      const message: StreamEvent = JSON.parse(data);
      const sentAt = message.type === "sample" ? message.frame.at : message.at;
      if (Number.isFinite(sentAt)) {
        serverClockOffset.current = Date.now() - sentAt;
        setNow(sentAt);
      }
      setConnected(true);
      setFailed(false);
      if (message.type !== "sample") {
        setStatus(message.status);
        if (message.type === "snapshot") {
          setLatest(message.latest);
          setConnection((n) => n + 1);
        }
        return;
      }
      const { at, values } = message.frame;
      const cutoff = at - windowSize.current;
      const incoming: Latest = {};
      for (const key of Object.keys(values) as Key[]) incoming[key] = [at, values[key]!];
      setStatus((previous) => ({ ...previous, last: at }));
      setLatest((previous) => ({ ...previous, ...incoming }));
      setSeries((previous) => {
        const next = { ...previous };
        for (const key of Object.keys(incoming) as Key[]) {
          const points = previous[key] ?? [];
          const first = points.findIndex((p) => p[0] >= cutoff);
          const retained = first < 0 ? [] : points.slice(first);
          retained.push(incoming[key]!);
          next[key] = retained;
        }
        return next;
      });
    };
    return () => source.close();
  }, []);

  useEffect(() => {
    if (!connection) return;
    const controller = new AbortController();
    let retry: number;
    const load = async () => {
      try {
        const response = await fetch("/api/history?seconds=" + periods[period], {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const result: Series = await response.json();
        if (controller.signal.aborted) return;
        setHistoryFailed(false);
        setSeries((current) => {
          // Préserver les événements reçus pendant la requête historique.
          const merged: Series = {};
          for (const key of keys) {
            const past = result[key] ?? [];
            const end = past.at(-1)?.[0] ?? Date.now() - serverClockOffset.current - duration;
            merged[key] = [...past, ...(current[key] ?? []).filter((p) => p[0] > end)];
          }
          return merged;
        });
      } catch {
        if (!controller.signal.aborted) {
          setHistoryFailed(true);
          retry = window.setTimeout(load, 5000);
        }
      }
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [connection, period, duration]);

  const live = connected && status.open && !!status.last && now - status.last < 10000;
  const fresh = (key: Key) => {
    const point = latest[key];
    if (!live || !point) return false;
    const interval = metrics[key].interval;
    if (interval === 0) return point[0] >= (status.since ?? 0);
    return now - point[0] < Math.max(10000, 3000 * interval);
  };
  return { latest, series, status, now, live, fresh, connected, failed, historyFailed, period, duration };
}

export type Station = ReturnType<typeof useStation>;
