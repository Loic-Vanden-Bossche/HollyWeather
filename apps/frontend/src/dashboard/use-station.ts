import { useCallback, useEffect, useRef, useState } from "react";
import {
  currentDistance,
  keys,
  metrics,
  periods,
  type Key,
  type Latest,
  type Period,
  type ChartHistory,
  type Status,
  type StreamEvent,
  type Series,
  type Point,
} from "@hollyweather/shared";
import { readSeries } from "./history";
import { merge, playback, withAnchor, type Gap } from "./plot/series";
import { watchSession } from "./session";

function windowFor(period: Period) {
  const fixed = typeof period === "object";
  const duration = fixed ? period.until - period.from : periods[period] * 1000;
  const query = fixed ? `from=${period.from}&until=${period.until}` : "seconds=" + periods[period];
  return { fixed, duration, query, period };
}

type Display = ChartHistory & { window: ReturnType<typeof windowFor> };
const day = 86400000;
// Même tolérance que pour le découpage en tronçons continus.
const margin = Math.max(...keys.map((key) => metrics[key].interval)) * 3500;

export function useStation(period: Period) {
  const requested = windowFor(period);
  const { query, duration, fixed } = requested;
  const [latest, setLatest] = useState<Latest>({});
  const [history, setHistory] = useState<Display>({
    series: {},
    recent: {},
    step: 0,
    until: 0,
    window: requested,
  });
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<Status>({ port: "", open: false, last: null, since: null });
  const [connected, setConnected] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [connection, setConnection] = useState(0);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [clocks] = useState(() => new Map<Key, ReturnType<typeof playback>>());
  const pending = useRef<Series | null>(null);
  const offset = useRef<number | null>(null);
  const serverNow = useCallback(
    (at = performance.now()) => (offset.current === null ? Date.now() : at + offset.current),
    [],
  );
  const snapshot = useRef<Latest>({});
  const hold = useRef<Latest>({});
  const session = useRef<ReturnType<typeof watchSession>>(undefined);
  const stream = useRef<EventSource | null>(null);
  const [generation, reconnect] = useState(0);
  const [signOut, setSignOut] = useState<() => void>();
  const [portal, setPortal] = useState<string>();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    session.current = watchSession((exit) => {
      setSignOut(() => exit);
      // CONNECTING est géré par le navigateur. Seul CLOSED impose un nouveau flux.
      if (stream.current?.readyState === EventSource.CLOSED) {
        stream.current = null;
        reconnect((n) => n + 1);
      }
    }, setPortal);
    return () => session.current?.close();
  }, []);

  useEffect(() => {
    if (portal) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), 1000);
    const source = new EventSource("/api/stream");
    stream.current = source;
    let online = false;
    function availability(open: boolean, at: number) {
      if (online === open) return;
      online = open;
      setGaps((old) => {
        if (!open) return [...old, [at, Infinity]];
        if (old.at(-1)?.[1] !== Infinity) return old;
        return [...old.slice(0, -1), [old.at(-1)![0], at]];
      });
    }
    source.onerror = () => {
      availability(false, serverNow());
      setConnected(false);
      setFailed(true);
      session.current?.lost();
    };
    source.onmessage = ({ data }) => {
      const message: StreamEvent = JSON.parse(data);
      const sent = message.type === "sample" ? message.frame.at : message.at;
      // Les petits retards réseau ne doivent pas faire reculer toutes les courbes.
      const receive = performance.now();
      const estimate = sent - receive;
      if (
        offset.current === null ||
        message.type === "snapshot" ||
        Math.abs(estimate - offset.current) > 1000
      )
        offset.current = estimate;
      else offset.current = Math.max(offset.current, estimate);
      setNow(serverNow());
      setConnected(true);
      setFailed(false);
      if (message.type !== "sample") {
        setStatus(message.status);
        availability(message.status.open, sent);
        if (message.type === "snapshot") {
          snapshot.current = message.latest;
          hold.current = { ...message.latest };
          setLatest(message.latest);
          setConnection((n) => n + 1);
        }
        return;
      }
      const { at, values } = message.frame;
      const incoming: Latest = {};
      const changed = Object.keys(values) as Key[];
      for (const key of changed) {
        const point: Point = [at, values[key]!];
        incoming[key] = point;
        if (!metrics[key].interval && snapshot.current[key]) hold.current[key] = snapshot.current[key];
        if (pending.current) (pending.current[key] ??= []).push(point);
      }
      setStatus((old) => ({ ...old, last: at }));
      snapshot.current = { ...snapshot.current, ...incoming };
      setLatest(snapshot.current);
      setHistory((old) => {
        if (old.window.fixed) return old;
        const series = { ...old.series },
          recent = { ...old.recent };
        for (const key of changed) {
          const points = series[key] ?? [];
          const kept = withAnchor(points, at - old.window.duration - metrics[key].interval * 3500);
          const p = incoming[key]!;
          if (kept.at(-1)?.[0] === at) kept.pop();
          kept.push(p);
          series[key] = kept;
          recent[key] = [...(recent[key] ?? []).slice(-11), p];
        }
        return { ...old, series, recent };
      });
    };
    return () => {
      stream.current = null;
      source.close();
      clearInterval(timer);
    };
  }, [serverNow, generation, portal]);

  useEffect(() => {
    if (portal) return;
    const controller = new AbortController();
    let retry: number;
    const load = async () => {
      const queue: Series = {};
      pending.current = fixed ? null : queue;
      try {
        const raw = duration <= day;
        const until = Math.floor(serverNow());
        const padded = raw && !fixed && offset.current !== null;
        const range = padded ? `from=${until - duration - margin}&until=${until}` : query;
        const response = await fetch((raw ? "/api/history?" : "/api/chart?") + range, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (response.status === 401 || response.status === 403) session.current?.lost();
        if (!response.ok) throw Error();
        const payload = raw ? await readSeries(response, duration, controller.signal) : await response.json();
        if (controller.signal.aborted) return;
        const result: ChartHistory = raw
          ? {
              series: payload,
              step: 0,
              recent: {},
              until: typeof period === "object" ? period.until : serverNow(),
            }
          : payload;
        const cutoff = serverNow() - duration;
        for (const key of keys) {
          let points = result.series[key] ?? [];
          if (!fixed) {
            const tail = queue[key] ?? [];
            const last = snapshot.current[key];
            if (last && (!metrics[key].interval || last[0] >= cutoff) && last[0] > (points.at(-1)?.[0] ?? 0))
              points = [...points, last];

            const before = hold.current[key];
            if (
              !metrics[key].interval &&
              before &&
              before[0] < cutoff &&
              before[0] < (points[0]?.[0] ?? Infinity)
            )
              points = [before, ...points];
            points = merge(points, result.step ? tail.filter((p) => p[0] > result.until) : tail);
            if (padded) points = withAnchor(points, cutoff - metrics[key].interval * 3500);
            if (result.step) result.recent[key] = merge(result.recent[key] ?? [], tail).slice(-12) as Point[];
          }
          result.series[key] = points;
          if (!result.step) result.recent[key] = points.slice(-12) as Point[];
        }
        pending.current = null;
        setHistory({ ...result, window: windowFor(period) });
        setHistoryFailed(false);
        setLoading(false);
        if (!fixed && !raw) retry = window.setTimeout(load, 60000);
      } catch {
        if (!controller.signal.aborted) {
          pending.current = null;
          setHistoryFailed(true);
          retry = window.setTimeout(load, 5000);
        }
      }
    };
    setLoading(true);
    setHistoryFailed(false);
    load();
    return () => {
      controller.abort();
      pending.current = null;
      clearTimeout(retry);
    };
  }, [connection, query, serverNow, portal]);

  const live = connected && status.open && !!status.last && now - status.last < 10000;
  const distance = live
    ? currentDistance(latest, Math.max(status.since ?? Infinity, gaps.at(-1)?.[1] ?? 0), now)
    : undefined;
  const fresh = (key: Key) => {
    if (key === "distance") return !!distance;
    const point = latest[key];
    if (!live || !point || point[0] < (status.since ?? 0)) return false;
    const interval = metrics[key].interval;
    if (!interval) return point[0] >= (gaps.at(-1)?.[1] ?? 0);
    return now - point[0] < Math.max(10000, 3000 * interval);
  };
  function display(key: Key, tick: number) {
    const points = history.recent[key];
    const interval = metrics[key].interval;
    if (
      !interval ||
      history.window.fixed ||
      !fresh(key) ||
      !points?.length ||
      points.at(-1)![0] !== latest[key]?.[0]
    )
      return;
    let clock = clocks.get(key);
    if (!clock) {
      clock = playback(interval * 1000);
      clocks.set(key, clock);
    }
    const start = Math.max(
      status.since ?? 0,
      gaps.at(-1)?.[1] ?? 0,
      key === "distance" ? (latest.presence?.[0] ?? 0) : 0,
    );
    return clock(points, start, serverNow(tick), tick);
  }
  return {
    signOut,
    portal,
    display,
    latest: { ...latest, distance },
    ...history,
    query,
    fixed,
    loading,
    status,
    now,
    live,
    fresh,
    connected,
    failed,
    historyFailed,
    period,
    duration,
    serverNow,
    gaps,
  };
}
export type Station = ReturnType<typeof useStation>;
