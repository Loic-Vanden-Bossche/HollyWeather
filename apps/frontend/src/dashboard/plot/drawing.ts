import { time } from "../metrics";
import type { Frame, Sample, Segment } from "./series";
import { project } from "./series";
import { plotStyle as style, type Ink } from "./style";
import { thresholdColor, type ChartThreshold } from "../thresholds";

type Context = CanvasRenderingContext2D;
export type Domain = readonly [number, number];

const dates = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" });
const years = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function geometry(
  w: number,
  h: number,
  big: boolean,
  domain: Domain,
  frame: Frame,
  threshold = false,
) {
  const variant = big ? style.detail : style.compact;
  const left = big ? 58 : style.edge,
    right = w - style.edge,
    width = right - left;
  const spark = !big && (w < 148 || h < 75);
  const top = spark ? (threshold ? 11 : 6) : threshold ? 25 : style.edge + 1,
    bottom = h - (spark ? 6 : style.bottom),
    height = bottom - top;
  const x = (t: number) => left + project(t, frame, width);
  const y = (v: number) => bottom - (height * (v - domain[0])) / (domain[1] - domain[0]);
  return { left, right, top, bottom, width, height, x, y, variant, big, spark, frame, domain };
}
export type Layout = ReturnType<typeof geometry>;

// Le trait est tracé sous la mesure, à la même ordonnée et avec la même
// interpolation de l'échelle. Il ne fait jamais partie de la série.
export function thresholdLine(ctx: Context, g: Layout, limit: ChartThreshold, light: boolean) {
  const y = g.y(limit.value);
  if (y < g.top || y > g.bottom) return;
  const { state } = limit;
  const ink = thresholdColor(state, light);
  ctx.save();
  const gradient = ctx.createLinearGradient(0, g.top, 0, y);
  gradient.addColorStop(0, ink + (state === "high" ? "25" : "14"));
  gradient.addColorStop(1, ink + "08");
  ctx.fillStyle = gradient;
  ctx.fillRect(g.left, g.top, g.width, y - g.top);
  ctx.strokeStyle = ink;
  ctx.lineWidth = g.spark ? 1 : 1.35;
  ctx.setLineDash(g.spark ? [3, 3] : [6, 4]);
  ctx.beginPath();
  ctx.moveTo(g.left, y);
  ctx.lineTo(g.right, y);
  ctx.stroke();
  if (g.big) {
    ctx.fillStyle = ink;
    ctx.font = '600 11px "Inter Variable", Arial, sans-serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(limit.value).replace(".", ","), g.left - 10, y, g.left - 11);
  }
  ctx.restore();
}

export function axes(ctx: Context, g: Layout, ink: Ink, binary: boolean, decimals: number, limit?: number) {
  const { left, right, top, bottom, width, height, variant, frame, domain } = g;
  ctx.save();
  ctx.strokeStyle = ink.grid;
  ctx.fillStyle = ink.labels;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  ctx.font = '11px "Inter Variable", Arial, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  const n = binary ? 1 : variant.divisions;
  const precision = Math.min(
    decimals + 1,
    Math.max(0, Math.ceil(-Math.log10((domain[1] - domain[0]) / n)) + 1),
  );
  ctx.beginPath();
  const line = limit === undefined ? undefined : g.y(limit);
  for (let i = 0; i <= n; i++) {
    const y = top + (height * i) / n;
    if (line !== undefined && line >= top && line <= bottom && Math.abs(line - y) < (g.big ? 14 : 3))
      continue;
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    if (g.big) {
      const v = domain[1] - ((domain[1] - domain[0]) * i) / n;
      const label = binary ? (i ? "Non" : "Oui") : Number(v.toFixed(precision)).toString().replace(".", ",");
      ctx.fillText(label, left - 10, y, left - 11);
    }
  }
  ctx.stroke();
  if (g.spark) {
    ctx.restore();
    return;
  }
  const dated = frame.span > 86400000;
  const spacing = dated ? Math.max(125, variant.tickSpacing) : variant.tickSpacing;
  const ticks = Math.min(4, Math.max(2, Math.floor(width / spacing) + 1));
  for (let i = 0; i < ticks; i++) {
    const f = i / (ticks - 1),
      at = frame.end - (1 - f) * frame.span;
    const label = !dated
      ? time(at, frame.span <= 300000)
      : frame.span < 3 * 86400000
        ? dates.format(at) + " " + time(at, false)
        : (frame.span >= 31536000000 ? years : dates).format(at);
    ctx.textAlign = !i ? "left" : i === ticks - 1 ? "right" : "center";
    ctx.fillText(label, left + width * f, bottom + 17);
  }
  ctx.restore();
}

function dot(ctx: Context, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function trace(
  ctx: Context,
  g: Layout,
  ink: Ink,
  runs: Segment[],
  binary: boolean,
  tip: number,
  pulse: number,
) {
  const { x, y, left, right, top, bottom, frame, variant } = g;
  const start = frame.end - frame.span;
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, ink.accent(style.fill));
  gradient.addColorStop(1, ink.accent(0));
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    left - variant.stroke,
    top - variant.stroke,
    g.width + variant.stroke * 2,
    g.height + variant.stroke * 2,
  );
  ctx.clip();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = ink.accent();
  ctx.lineWidth = variant.stroke;
  let head: { x: number; y: number } | undefined;
  for (const { points, until } of runs) {
    if (until < start) continue;
    if (points[0][0] > tip) break;
    let prev = points[0],
      px = x(prev[0]),
      py = y(prev[1]);
    const first = px;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      const nextX = x(p[0]),
        nextY = y(p[1]);
      const f = Math.min(1, (tip - prev[0]) / (p[0] - prev[0]));
      const dx = nextX - px,
        dy = nextY - py;
      if (binary) {
        px += dx * f;
        ctx.lineTo(px, py);
        if (f === 1) {
          py = nextY;
          ctx.lineTo(px, py);
        }
      } else if (dx > 3 || f < 1) {
        // Courbe monotone par paire. La partie révélée est une subdivision exacte,
        // indépendante de tout point futur. x est linéaire en temps.
        const endY = py + dy * f * f * (3 - 2 * f);
        ctx.bezierCurveTo(px + (dx * f) / 3, py, px + (2 * dx * f) / 3, py + dy * f * f, px + dx * f, endY);
        px += dx * f;
        py = endY;
      } else {
        px += dx * f;
        py += dy * f;
        ctx.lineTo(px, py);
      }
      if (f < 1) break;
      prev = p;
    }
    // Pendant l'interpolation, le marqueur suit la hauteur du trait au bord de la fenêtre.
    if (until === Infinity) {
      px = x(tip);
      ctx.lineTo(px, py);
    }
    head = { x: px, y: py };
    if (binary && until !== Infinity && px < x(Math.min(tip, until))) {
      px = x(Math.min(tip, until));
      ctx.lineTo(px, py);
    }
    if (px === first) dot(ctx, px, py, variant.stroke * 0.85, ink.accent());
    else {
      ctx.stroke();
      ctx.lineTo(px, bottom);
      ctx.lineTo(first, bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    }
  }
  ctx.restore();
  if (!head || head.x < left - 0.01 || head.x > right + 0.01 || head.y < top - 1 || head.y > bottom + 1)
    return;
  const { x: tx, y: ty } = head;
  if (pulse > 0) {
    ctx.beginPath();
    ctx.arc(tx, ty, variant.dot + 7 * (1 - pulse), 0, 2 * Math.PI);
    ctx.strokeStyle = ink.accent(0.72 * pulse);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  dot(ctx, tx, ty, style.halo, ink.accent(0.13 + 0.14 * pulse));
  dot(ctx, tx, ty, variant.dot, ink.accent());
}

export function crosshair(ctx: Context, g: Layout, ink: Ink, at: number, p?: Sample) {
  const px = g.x(at);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(px, g.top);
  ctx.lineTo(px, g.bottom);
  ctx.strokeStyle = ink.guide;
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;
  ctx.stroke();
  if (p && g.x(p[0]) >= g.left && g.x(p[0]) <= g.right) {
    dot(ctx, g.x(p[0]), g.y(p[1]), 5.5, ink.panel);
    dot(ctx, g.x(p[0]), g.y(p[1]), 3.5, ink.accent());
  }
  ctx.restore();
}
