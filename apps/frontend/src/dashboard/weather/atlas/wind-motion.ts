// Coordonnées Web Mercator normalisées (x peut dépasser le monde au-delà de
// l'antiméridien). Comme dans la matrice de la caméra MapLibre, z est en mètres.
export type Position = { x: number; y: number; z: number };
type Wind = { u: number; v: number };
export type Particle = {
  path: Position[];
  u: number;
  v: number;
  alpha: number;
  life: number;
};

export function usable(wind: Wind | null): wind is Wind {
  return !!wind && Number.isFinite(wind.u + wind.v) && Math.hypot(wind.u, wind.v) >= 0.08;
}

export function seed(point: Position, wind: Wind): Particle {
  return {
    path: [point, { ...point }, { ...point }, { ...point }],
    u: wind.u,
    v: wind.v,
    alpha: 0,
    life: 2.4 + Math.random() * 2.8,
  };
}

/** Une grille qui change réoriente le vent sans déplacer les traces existantes. */
export function advance(p: Particle, wind: Wind | null, worldSize: number, dt: number) {
  p.life -= dt;
  if (usable(wind) && p.life > 0) {
    const mix = 1 - Math.exp(-dt / 0.26);
    p.u += (wind.u - p.u) * mix;
    p.v += (wind.v - p.v) * mix;
    p.alpha = Math.min(1, p.alpha + dt / 0.42);
  } else {
    p.alpha = Math.max(0, p.alpha - dt / 0.5);
    if (!p.alpha) return false;
  }

  // Trois positions retardées dans le même référentiel que la tête. Pas de
  // rémanence à l'écran, même si la caméra pivote autour d'un relief.
  const follow = 1 - Math.exp(-dt / 0.125);
  for (let i = p.path.length - 1; i > 0; i--) {
    const a = p.path[i],
      b = p.path[i - 1];
    a.x += (b.x - a.x) * follow;
    a.y += (b.y - a.y) * follow;
    a.z += (b.z - a.z) * follow;
  }
  // Vitesse visuelle au centre de la carte. Les composantes
  // sont est/nord, l'axe vertical Mercator est dirigé vers le sud.
  const speed = Math.hypot(p.u, p.v);
  const scale = (dt * Math.min(108, 20 * Math.sqrt(speed))) / (worldSize * Math.max(speed, 0.08));
  p.path[0].x += p.u * scale;
  p.path[0].y -= p.v * scale;
  return true;
}

/** Même transformation homogène que MapLibre, en pixels CSS. */
export function projector(m: ArrayLike<number>, world: number, width: number, height: number) {
  return (pt: Position, wrap: number) => {
    const x = (pt.x + wrap) * world,
      y = pt.y * world,
      z = pt.z;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (!(w > 0)) return null;
    return {
      x: (width / 2) * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w),
      y: (height / 2) * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w),
    };
  };
}

/** Flèches fixes sur une grille géographique, y compris au cours d'un déplacement. */
export function anchor(x: number, y: number, world: number) {
  const count = 2 ** Math.floor(Math.log2(world / 54));
  return { x: Math.round(x * count) / count, y: Math.round(y * count) / count, z: 0 };
}
