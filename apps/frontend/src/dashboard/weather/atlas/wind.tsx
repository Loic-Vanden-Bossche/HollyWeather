import { useEffect, useRef } from "react";
import { LngLat, Point, type Map as LibreMap } from "maplibre-gl";
import { windAt, type Grid } from "./fields";
import { advance, anchor, projector, seed, usable, type Particle, type Position } from "./wind-motion";

type Settings = { grid: Grid | undefined; animate: boolean; light: boolean };
const taper = [0, 24, 13, 5];

function camera(map: LibreMap, grid: Grid | undefined) {
  const { transform, terrain } = map;
  const { worldSize: world, width, height, modelViewProjectionMatrix } = transform;
  const center = 0.5 + map.getCenter().lng / 360;
  // map.project() rechercherait les mêmes tuiles de relief pour chaque sommet.
  // Calculer une fois par rendu le niveau de détail utilisé par MapLibre.
  let zoom = 0;
  if (terrain) {
    const { minzoom, maxzoom } = terrain.tileManager;
    const options = { minzoom, maxzoom, tileSize: 512, terrain };
    for (const tile of map.coveringTiles(options)) zoom = Math.max(zoom, tile.canonical.z);
  }
  function read(point: Position) {
    if (!(point.y >= 0 && point.y <= 1 && Number.isFinite(point.x))) return null;
    const lon = 360 * point.x - 180;
    const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * point.y)));
    point.z = terrain ? terrain.getElevationForLngLatZoom(new LngLat(lon, lat), zoom) : 0;
    return grid ? windAt(grid, lon, lat) : null;
  }
  return {
    center,
    world,
    width,
    height,
    read,
    project: projector(modelViewProjectionMatrix, world, width, height),
    // Pour répartir les naissances uniquement, viser le plan de la caméra
    // sans lire le framebuffer WebGL. La projection inclut ensuite le relief.
    locate: (x: number, y: number) => transform.screenPointToMercatorCoordinate(new Point(x, y)),
  };
}
type Camera = ReturnType<typeof camera>;

function arrows(ctx: CanvasRenderingContext2D, view: Camera) {
  const { width, height, world, locate, project, read } = view;
  const drawn = new Set<string>();
  ctx.beginPath();
  for (let y = 0; y < height + 32; y += 32) {
    for (let x = 0; x < width + 32; x += 32) {
      const location = locate(x, y);
      const p = anchor(location.x, location.y, world);
      const key = p.x + "," + p.y;
      if (drawn.has(key)) continue;
      drawn.add(key);
      const wind = read(p);
      if (!usable(wind)) continue;
      const d = 10 / (world * Math.hypot(wind.u, wind.v));
      const a = project(p, 0);
      const b = project({ x: p.x + d * wind.u, y: p.y - d * wind.v, z: p.z }, 0);
      if (!a || !b) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 0.5) continue;
      const dx = (b.x - a.x) / length,
        dy = (b.y - a.y) / length;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + 12 * dx, a.y + 12 * dy);
      ctx.lineTo(a.x + 8 * dx - 3 * dy, a.y + 8 * dy + 3 * dx);
      ctx.moveTo(a.x + 12 * dx, a.y + 12 * dy);
      ctx.lineTo(a.x + 8 * dx + 3 * dy, a.y + 8 * dy - 3 * dx);
    }
  }
  ctx.lineWidth = 1.45;
  ctx.stroke();
}

function streaks(
  ctx: CanvasRenderingContext2D,
  view: Camera,
  particles: Particle[],
  dt: number,
  on: boolean,
) {
  const { width, height, world, center, locate, read, project } = view;
  const count = Math.min(1250, Math.ceil((width * height) / 1400));
  // Lors d'un dézoom, l'ancien champ peut se concentrer sur quelques pixels.
  // Renouveler les traces en surnombre sans déplacer celles qui restent.
  const cols = Math.ceil(width / 40);
  const density = new Uint16Array(cols * Math.ceil(height / 40));
  // Regrouper les segments par intensité au lieu de créer un dégradé par particule.
  const batches = Array.from({ length: 24 }, () => new Path2D());
  let kept = 0,
    active = 0;
  for (const p of particles) {
    const head = p.path[0];
    if (!advance(p, read(head), world, dt)) continue;
    // Même copie du monde pour toute la traînée, même à la longitude ±180°.
    const wrap = Math.round(center - head.x);
    let a = project(head, wrap);
    if (!a || a.x < -54 || a.x > width + 54 || a.y < -54 || a.y > height + 54) continue;
    let alpha = p.alpha;
    if (a.x >= 0 && a.x < width && a.y >= 0 && a.y < height) {
      const n = ++density[Math.floor(a.x / 40) + cols * Math.floor(a.y / 40)];
      if (n > 5) p.life = 0;
      if (n > 10) alpha *= 10 / n;
    }
    if (active >= count) p.life = 0;
    if (p.life > 0) active++;
    particles[kept++] = p;
    for (let i = 1; i < p.path.length; i++) {
      const b = project(p.path[i], wrap);
      if (!b || Math.hypot(b.x - a.x, b.y - a.y) > 85) break;
      const level = Math.round(alpha * taper[i]);
      if (level) {
        batches[level - 1].moveTo(a.x, a.y);
        batches[level - 1].lineTo(b.x, b.y);
      }
      a = b;
    }
  }
  particles.length = kept;
  batches.forEach((batch, i) => {
    ctx.globalAlpha = (i + 1) / batches.length;
    ctx.lineWidth = 0.82 + ctx.globalAlpha * 0.78;
    ctx.stroke(batch);
  });
  ctx.globalAlpha = 1;
  // Limiter le nombre d'essais par image, y compris si le vent est nul ou
  // si la caméra survole temporairement une zone non couverte par la grille.
  const attempts = Math.ceil(count * dt * 3);
  for (let i = 0; on && i < attempts && active < count && particles.length < count * 1.5; i++) {
    const { x, y } = locate(Math.random() * width, Math.random() * height);
    const point = { x, y, z: 0 };
    const wind = read(point);
    if (usable(wind)) {
      particles.push(seed(point, wind));
      active++;
    }
  }
}

export function WindFlow({ map, grid, animate, light }: Settings & { map: LibreMap }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const update = useRef<(settings: Settings) => void>(undefined);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const particles: Particle[] = [];
    let settings: Settings;
    let frame = 0,
      stamp = 0,
      painted = false;
    const draw = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!settings || document.hidden) {
        stamp = 0;
        return;
      }
      const { grid, animate, light } = settings;
      const play = animate && !reduced.matches;
      if (!play) particles.length = 0;
      if (!grid && !particles.length && !painted) {
        stamp = 0;
        return;
      }
      const now = performance.now();
      const dt = stamp ? Math.min((now - stamp) / 1000, 0.075) : 1 / 60;
      stamp = now;
      const { width, height } = map.transform;
      const ratio = Math.min(devicePixelRatio, 1.5);
      if (!width || !height) return;
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      }
      ctx.clearRect(0, 0, width, height);
      painted = !!grid || particles.length > 0;
      if (!painted) return;
      ctx.lineCap = "round";
      ctx.strokeStyle = light ? "rgba(16,54,94,.76)" : "rgba(208,249,255,.92)";
      const view = camera(map, grid);
      if (!play) return arrows(ctx, view);
      streaks(ctx, view, particles, dt, !!grid);
      // Pendant les mouvements seule la caméra cadence le dessin. À l'arrêt,
      // animer le vent sans demander un rendu WebGL complet de la carte.
      if (!map.isMoving()) frame = requestAnimationFrame(draw);
    };
    update.current = (next) => {
      settings = next;
      draw();
    };
    map.on("render", draw);
    reduced.addEventListener("change", draw);
    document.addEventListener("visibilitychange", draw);
    return () => {
      update.current = undefined;
      cancelAnimationFrame(frame);
      map.off("render", draw);
      reduced.removeEventListener("change", draw);
      document.removeEventListener("visibilitychange", draw);
    };
  }, [map]);
  useEffect(() => update.current?.({ grid, animate, light }), [map, grid, animate, light]);
  return <canvas aria-hidden="true" className="at-wind" ref={ref} />;
}
