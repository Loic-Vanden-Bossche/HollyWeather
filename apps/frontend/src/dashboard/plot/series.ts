import type { Bucket, Point } from "@hollyweather/shared";

export type Sample = Point | Bucket;
export type Segment = { points: Sample[]; until: number };
export type Frame = { end: number; span: number };
export type Gap = [number, number];

// Les abscisses et l’horloge sont toujours en millisecondes.
export function project(at: number, frame: Frame, width: number) {
  return width * (1 - (frame.end - at) / frame.span);
}
export function invert(x: number, frame: Frame, width: number) {
  return frame.end - (1 - x / width) * frame.span;
}

export function lowerBound(points: Sample[], time: number) {
  let lo = 0,
    hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid][0] < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Le segment qui traverse la limite gauche a besoin de ses deux extrémités.
// Les compteurs et les statistiques utilisent toujours la coupe stricte.
export function withAnchor(points: Sample[], start: number) {
  const first = lowerBound(points, start);
  return points.slice(Math.max(0, first - 1));
}

// Départ et arrivée à vitesse nulle, même après une rafale de mesures.
export function progress(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

// Horloge commune au tracé et aux chiffres d'un capteur. Lire le flux avec
// une mesure de retard permet de dessiner entre deux valeurs déjà connues.
export function playback(nominal: number) {
  let samples: Sample[] | undefined,
    since = 0,
    first = 0,
    delay = nominal;
  let previous = -Infinity,
    position = 0;
  return (points: Sample[], start: number, now: number, tick: number) => {
    const last = points.at(-1)!;
    if (samples !== points || since !== start) {
      samples = points;
      since = start;
      first = points.length - 1;
      const periods: number[] = [];
      while (first > 0) {
        const prev = points[first - 1][0];
        const dt = points[first][0] - prev;
        if (prev < start || dt > nominal * 3.5) break;
        if (dt >= nominal / 2 && dt <= nominal * 2) periods.push(dt);
        first--;
      }
      // La médiane résiste aux rafales MQTT. Petite réserve pour la gigue réseau.
      periods.sort((a, b) => a - b);
      delay = (periods[periods.length >> 1] ?? nominal) + 60;
    }
    const elapsed = Math.max(0, tick - previous);
    const target = now - delay;
    // Corriger progressivement le décalage d'horloge, sans rembobiner à
    // l'arrivée d'une mesure. Après une veille, reprendre directement le flux.
    if (elapsed > 1000) position = target;
    else {
      const correction = Math.max(-elapsed * 0.1, Math.min(elapsed * 0.1, target - position - elapsed));
      position += elapsed + correction;
    }
    previous = tick;
    const end = Math.max(points[first][0], position);
    const i = lowerBound(points, end);
    const a = points[i - 1],
      b = points[i];
    if (!b || i <= first) return { end, value: (b ?? last)[1] };
    const f = progress((end - a[0]) / (b[0] - a[0]));
    return { end, value: a[1] + (b[1] - a[1]) * f };
  };
}

// Une réponse peut contenir une partie seulement des événements reçus pendant la requête.
export function merge(points: Sample[], incoming: Point[]) {
  if (!incoming.length) return points;
  const start = lowerBound(points, incoming[0][0]);
  const out = points.slice(0, start);
  let i = start;
  for (const p of incoming) {
    while (i < points.length && points[i][0] < p[0]) out.push(points[i++]);
    if (points[i]?.[0] === p[0]) i++;
    out.push(p);
  }
  return out.concat(points.slice(i));
}

export function segments(points: Sample[], interval: number, step: number, gaps: Gap[], hold: boolean) {
  const result: Segment[] = [];
  let run: Segment | undefined,
    gap = 0;
  const limit = Math.max(interval * 3500, step * 2.5);
  for (const p of points) {
    const t = p[0];
    while (gap < gaps.length && t >= gaps[gap][1]) gap++;
    const stop = gaps[gap]?.[0] ?? Infinity;
    if (t >= stop) continue;
    if (!run || t > run.until || (interval && t - run.points[run.points.length - 1][0] > limit)) {
      run = { points: [], until: stop };
      result.push(run);
    }
    run.points.push(p);
  }
  for (const s of result) {
    // Seul le dernier tronçon encore en direct prolonge sa valeur au bord droit.
    // Aucune mesure artificielle dans les points, les statistiques ou l'infobulle.
    if (hold && s === run && s.until === Infinity) continue;
    if (interval || s.until === Infinity) s.until = s.points.at(-1)![0];
  }
  return result;
}

// Garder les extrêmes dans leur ordre d’acquisition, séparément par tronçon.
export function reduceColumns(points: Sample[], msPerPixel: number) {
  const out: Sample[] = [];
  for (let i = 0; i < points.length;) {
    const column = Math.floor(points[i][0] / msPerPixel);
    let min = i,
      max = i,
      j = i + 1;
    while (j < points.length && Math.floor(points[j][0] / msPerPixel) === column) {
      if (points[j][1] < points[min][1]) min = j;
      if (points[j][1] > points[max][1]) max = j;
      j++;
    }
    out.push(points[i]);
    const a = Math.min(min, max),
      b = Math.max(min, max);
    if (a !== i && a < j - 1) out.push(points[a]);
    if (b !== a && b !== i && b < j - 1) out.push(points[b]);
    if (j - 1 !== i) out.push(points[j - 1]);
    i = j;
  }
  return out;
}

// Pendant un zoom, ne parcourir que la partie visible du tronçon.
export function forViewport(runs: Segment[], frame: Frame, width: number, binary: boolean) {
  const result: Segment[] = [];
  for (const run of runs) {
    if (run.until < frame.end - frame.span || run.points[0][0] > frame.end) continue;
    const first = Math.max(0, lowerBound(run.points, frame.end - frame.span) - 1);
    const points = first ? run.points.slice(first) : run.points;
    // Même sur un an, conserver les derniers relevés bruts pour le point animé.
    const reduce = !binary && points.length >= width * 2 && points.length > 12;
    result.push({
      ...run,
      points: reduce
        ? reduceColumns(points.slice(0, -12), frame.span / width).concat(points.slice(-12))
        : points,
    });
  }
  return result;
}

export function nearest(runs: Segment[], at: number, binary: boolean, tolerance = 0, end = Infinity) {
  for (const { points, until } of runs) {
    const pad = points.length === 1 && !binary ? tolerance : 0;
    if (at < points[0][0] - pad) break;
    if (at > until + pad || (binary && at === until && until !== points.at(-1)![0])) continue;
    const i = lowerBound(points, at);
    const prev = points[i - 1],
      next = points[i];
    if (!prev || next?.[0] === at) return next;
    if (binary || !next || next[0] > end || at - prev[0] <= next[0] - at) return prev;
    return next;
  }
}

export function limits(points: Sample[], decimals: number, binary: boolean, first = 0) {
  if (binary) return [0, 1] as const;
  if (!points.length) return [0, 1] as const;
  let min = Infinity,
    max = -Infinity;
  for (let i = first; i < points.length; i++) {
    const p = points[i];
    min = Math.min(min, p[1]);
    max = Math.max(max, p[1]);
  }
  const pad = Math.max((max - min) * 0.16, (6 * 10 ** -decimals - (max - min)) / 2);
  return [min - pad, max + pad] as const;
}
