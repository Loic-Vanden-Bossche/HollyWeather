import { metrics, type Key, type Point } from "@hollyweather/shared";
import type { Station } from "../use-station";
import { axes, geometry, trace, crosshair, thresholdLine, type Domain } from "./drawing";
import { thresholdDomain, type ChartThreshold } from "../thresholds";
import { type Ink, ink, plotStyle as style } from "./style";
import {
  segments,
  limits,
  nearest,
  merge,
  lowerBound,
  progress,
  forViewport,
  type Sample,
  type Gap,
  type Frame,
  type Segment,
} from "./series";
import { scrub } from "./scrub";
import { watch } from "./scheduler";

export type PlotInput = {
  metric: Key;
  data: Sample[];
  color: string;
  light: boolean;
  animate: boolean;
  fresh: boolean;
  clock: (at: number) => number;
  display: Station["display"];
  recent?: Point[];
  span: number;
  end?: number;
  step: number;
  gaps: Gap[];
  threshold?: ChartThreshold;
};

const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(t, 1))) ** 3;
const blend = (a: Domain, b: Domain, t: number): Domain => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

export function engine(canvas: HTMLCanvasElement, box: HTMLElement, big: boolean) {
  const ctx = canvas.getContext("2d")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let input: PlotInput, palette: Ink;
  let raw: Segment[] = [],
    visible: Segment[] = [],
    columns = 0;
  let frame: Frame,
    zoom: { from: Frame; start: number; previous: Segment[]; aligned: boolean; domain: Domain } | undefined;
  let domain: Domain = [0, 1],
    goal: Domain = domain,
    from: Domain = domain,
    scaleStart = 0,
    scaleDuration = 0;
  let intro = -Infinity,
    pulse = -Infinity,
    switched = -Infinity;
  let started = false;
  const animate = () => input.animate && !reduced.matches;
  const scheduler = watch(canvas, draw, () => cursor.leave());
  const cursor = scrub(canvas, box, big, scheduler.wake);
  reduced.addEventListener("change", scheduler.wake);
  function rescale(next: Domain, instant: boolean, now: number) {
    if (instant) {
      domain = goal = next;
      scaleDuration = 0;
      return;
    }
    const size = goal[1] - goal[0];
    const expand = next[0] < goal[0] || next[1] > goal[1];

    if (!expand && next[1] - next[0] > size * (1 - style.hysteresis)) return;
    if (!expand && scaleDuration === style.shrink && next[0] >= goal[0] && next[1] <= goal[1]) return;
    from = domain;
    goal = expand ? [Math.min(next[0], goal[0]), Math.max(next[1], goal[1])] : next;
    scaleStart = now + (expand ? 0 : style.shrinkDelay);
    scaleDuration = expand
      ? Math.min(1200, Math.max(style.expand, metrics[input.metric].interval * 400))
      : style.shrink;
  }
  function update(next: PlotInput) {
    const old = input,
      now = performance.now();
    input = next;
    const sensor = old && old.metric !== next.metric;
    const period = old && (old.span !== next.span || old.end !== next.end);
    const changedLimit = old?.threshold?.value !== next.threshold?.value;
    const moving = animate();
    const binary = !metrics[next.metric].interval;
    const last = next.data.at(-1)?.[0];
    if (!old || old.light !== next.light || sensor) palette = ink(next.color, next.light);
    if (sensor || period || !moving) {
      pulse = intro = -Infinity;
      zoom = undefined;
      if (sensor || period) cursor.leave();
    }
    if (!next.fresh) pulse = -Infinity;
    if (!moving) switched = -Infinity;
    if (sensor) {
      switched = moving ? now : -Infinity;
      started = true;
    }
    if (period && moving && frame && !sensor && old.data.length) {
      zoom = { from: frame, start: now, previous: raw, aligned: old.end === next.end, domain };
    }
    if (
      !old ||
      sensor ||
      period ||
      changedLimit ||
      old.data !== next.data ||
      old.recent !== next.recent ||
      old.step !== next.step ||
      old.gaps !== next.gaps ||
      old.fresh !== next.fresh
    ) {
      const points =
        next.step && next.fresh && !binary && next.recent ? merge(next.data, next.recent) : next.data;
      raw = segments(points, metrics[next.metric].interval, next.step, next.gaps, next.fresh);
      columns = 0;
      const start = (frame?.end ?? next.clock(now)) - next.span;
      const first = next.end === undefined && !binary ? Math.max(0, lowerBound(points, start) - 1) : 0;
      const bounds = thresholdDomain(
        limits(points, metrics[next.metric].decimals, binary, first),
        next.threshold?.value,
      );
      rescale(bounds, !old || !moving || sensor || !old.data.length || !next.data.length, now);
      if ((period || changedLimit) && old && moving && !sensor && old.data.length && next.data.length) {
        from = domain;
        goal = bounds;
        scaleStart = now;
        scaleDuration = style.period;
      }
      if (last !== undefined) {
        const prior = old?.data.at(-1)?.[0];
        if (!started) {
          started = true;
          intro = moving ? now : -Infinity;
        } else if (
          !sensor &&
          !period &&
          next.fresh &&
          moving &&
          (prior === undefined || last > prior) &&
          next.end === undefined
        ) {
          if (binary) pulse = now;
          intro = -Infinity;
        }
      }
    } else if (
      old.light === next.light &&
      old.animate === next.animate &&
      old.threshold?.state === next.threshold?.state
    )
      return;
    scheduler.wake();
  }
  function draw(now: number) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!input || w < 60 || h < 26) return Infinity;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { metric, data, clock, end, span } = input;
    const binary = !metrics[metric].interval;
    const moving = animate();
    const live = moving && end === undefined && input.fresh ? input.display(metric, now) : undefined;
    const target = end ?? live?.end ?? clock(now);
    frame = { end: target, span };
    if (!moving) zoom = undefined;
    if (zoom) {
      const f = progress((now - zoom.start) / style.period);
      if (zoom.aligned) frame = { end: target, span: zoom.from.span * (span / zoom.from.span) ** f };
      if (f >= 1) zoom = undefined;
    }
    if (!moving) scaleDuration = 0;
    if (scaleDuration && now >= scaleStart + scaleDuration) scaleDuration = 0;
    domain = scaleDuration ? blend(from, goal, ease((now - scaleStart) / scaleDuration)) : goal;
    const g = geometry(w, h, big, domain, frame, !!input.threshold);
    if (columns !== g.width) {
      columns = g.width;
      visible = forViewport(raw, { end: target, span }, columns, binary);
    }
    const reveal = moving ? ease((now - intro) / style.intro) : 1;
    const flash = moving && input.fresh ? Math.max(0, 1 - (now - pulse) / style.pulse) : 0;
    const fade = moving ? ease((now - switched) / style.switch) : 1;
    const tip = frame.end - frame.span * (1 - reveal);
    ctx.globalAlpha = fade;
    axes(ctx, g, palette, binary, metrics[metric].decimals, input.threshold?.value);
    if (input.threshold) thresholdLine(ctx, g, input.threshold, input.light);
    if (zoom && zoom.aligned) {
      // Utiliser la série la plus longue, reprojetée suivant ses dates à chaque image.
      const source = span < zoom.from.span ? zoom.previous : raw;
      trace(ctx, g, palette, forViewport(source, frame, columns, binary), binary, tip, flash);
    } else if (zoom) {
      // Deux plages disjointes n'ont pas d'axe commun à interpoler.
      const t = (now - zoom.start) / style.period;
      const previous = geometry(w, h, big, zoom.domain, zoom.from);
      ctx.globalAlpha = 1 - t;
      trace(
        ctx,
        previous,
        palette,
        forViewport(zoom.previous, zoom.from, columns, binary),
        binary,
        zoom.from.end,
        0,
      );
      ctx.globalAlpha = t;
      trace(ctx, g, palette, visible, binary, tip, flash);
    } else trace(ctx, g, palette, visible, binary, tip, flash);
    ctx.globalAlpha = 1;
    cursor.frame(g, data);
    const focus = cursor.current();
    if (focus && focus.at >= frame.end - frame.span && focus.at <= frame.end) {
      const p = nearest(raw, focus.at, binary, (frame.span / g.width) * 3, frame.end);
      crosshair(ctx, g, palette, focus.at, p);
      cursor.tip(g, metric, focus.at, p);
    } else box.hidden = true;
    if (live || zoom || reveal < 1 || flash > 0 || fade < 1 || (scaleDuration && now >= scaleStart)) return 0;
    // Sur les fenêtres courtes, les temporisations entre images saccadent le défilement.
    const msPerPixel = span / columns;
    const idle =
      end !== undefined
        ? Infinity
        : moving && msPerPixel <= 250
          ? 0
          : Math.min(1000, msPerPixel * (moving ? 0.1 : 1));
    return scaleDuration ? Math.min(idle, scaleStart - now) : idle;
  }
  return {
    update,
    destroy() {
      reduced.removeEventListener("change", scheduler.wake);
      cursor.destroy();
      scheduler.destroy();
    },
  };
}
