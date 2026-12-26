const rad = Math.PI / 180;
const mercatorY = (lat: number) =>
  Math.asinh(Math.tan(Math.max(-85.05, Math.min(85.05, lat)) * rad)) / (2 * Math.PI);

// Le centre du rectangle visible diffère de la cible d'une caméra inclinée.
export function gridArea(west: number, south: number, east: number, north: number) {
  const y0 = mercatorY(south),
    y1 = mercatorY(north);
  const width = east < west ? east + 360 - west : east - west;
  const span = Math.max(width / 360, y1 - y0, 0.0005);
  const lat = Math.atan(Math.sinh(Math.PI * (y1 + y0))) / rad;
  return { lat, lon: ((west + width / 2 + 540) % 360) - 180, zoom: Math.log2(2 / span) };
}

export function ring(lon: number, lat: number, km: number) {
  const d = km / 6371.009,
    p = lat * rad;
  return Array.from({ length: 129 }, (_, i) => {
    const a = (2 * Math.PI * i) / 128;
    const phi = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(a));
    const dx = Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(phi));
    return [lon + dx / rad, phi / rad];
  });
}

// Écriture compacte du repère de la sonde, en coordonnées géographiques WGS84.
export function coord(x: number, y: number) {
  return (
    Math.abs(y).toFixed(3) +
    "° " +
    (y < 0 ? "S" : "N") +
    "  ·  " +
    Math.abs(x).toFixed(3) +
    "° " +
    (x < 0 ? "O" : "E")
  );
}
