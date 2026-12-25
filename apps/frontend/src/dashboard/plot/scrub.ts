import type { Key } from "@hollyweather/shared";
import { metrics } from "@hollyweather/shared";
import { time, format } from "../metrics";
import type { Layout } from "./drawing";
import { lowerBound, invert, type Sample } from "./series";

type Cursor = { owner: HTMLCanvasElement; at: number };
let shared: Cursor | undefined;
const listeners = new Set<() => void>();

export function scrub(canvas: HTMLCanvasElement, box: HTMLElement, big: boolean, wake: () => void) {
  let layout: Layout | undefined,
    points: Sample[] = [],
    local: Cursor | undefined;
  const current = () => (big ? local : shared);
  function show(at?: number) {
    const cursor = at === undefined ? undefined : { owner: canvas, at };
    if (big) {
      local = cursor;
      wake();
    } else {
      shared = cursor;
      for (const listener of listeners) listener();
    }
  }
  function leave() {
    if (current()?.owner === canvas) show();
    box.hidden = true;
  }
  function point(e: PointerEvent) {
    if (!layout) return;
    const { frame, left, width } = layout;
    const x = e.clientX - canvas.getBoundingClientRect().left - left;
    show(invert(Math.min(width, Math.max(0, x)), frame, width));
  }
  function down(e: PointerEvent) {
    if (e.pointerType === "touch") canvas.setPointerCapture(e.pointerId);
    point(e);
  }
  function up(e: PointerEvent) {
    if (e.pointerType === "touch") leave();
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" && current()?.owner === canvas) {
      e.preventDefault();
      e.stopPropagation();
      leave();
      return;
    }
    if (
      document.activeElement !== canvas ||
      !big ||
      !points.length ||
      !layout ||
      !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
    )
      return;
    e.preventDefault();
    const { frame } = layout;
    const first = lowerBound(points, frame.end - frame.span);
    const last = lowerBound(points, Math.floor(frame.end) + 1) - 1;
    const at = current()?.at;
    const i = at === undefined ? last + 1 : lowerBound(points, at);
    if (first > last) return;
    const index =
      e.key === "Home"
        ? first
        : e.key === "End"
          ? last
          : e.key === "ArrowLeft"
            ? Math.max(first, i - 1)
            : Math.min(last, at === undefined ? first : i + 1);
    if (points[index]) show(points[index][0]);
  }
  function tip(g: Layout, metric: Key, at: number, p?: Sample) {
    if (current()?.owner !== canvas) {
      box.hidden = true;
      return;
    }
    const date = new Date(p?.[0] ?? at);
    const stamp =
      (g.frame.span >= 86400000 ? date.toLocaleDateString("fr-FR") + " · " : "") +
      time(+date) +
      "." +
      String(date.getMilliseconds()).padStart(3, "0");
    const text = stamp + "\n" + (p ? format(metric, p[1]) + " " + metrics[metric].unit : "Aucune mesure");
    if (box.textContent !== text) box.textContent = text;
    box.hidden = false;
    const x = g.x(at),
      w = box.offsetWidth;
    box.style.transform =
      "translateX(" +
      Math.max(0, Math.min(x + w + 12 <= canvas.clientWidth ? x + 12 : x - 12 - w, canvas.clientWidth - w)) +
      "px)";
  }
  if (!big) listeners.add(wake);
  const controller = new AbortController();
  const opts = { signal: controller.signal };
  canvas.addEventListener("pointermove", point, opts);
  canvas.addEventListener("pointerdown", down, opts);
  canvas.addEventListener("pointerup", up, opts);
  canvas.addEventListener("pointercancel", leave, opts);
  canvas.addEventListener("pointerleave", leave, opts);
  canvas.addEventListener("blur", leave, opts);
  document.addEventListener("keydown", keydown, opts);
  return {
    leave,
    tip,
    current,
    frame(g: Layout, data: Sample[]) {
      layout = g;
      points = data;
    },
    destroy() {
      listeners.delete(wake);
      leave();
      controller.abort();
    },
  };
}
