export const plotStyle = {
  slots: {
    ppm: "0 000",
    lx: "0 000,0",
    dBFS: "-00,0",
    "µg/m³": "00,0",
    indice: "000",
    hPa: "0 000,0",
    cm: "000",
    "": "Non",
  } as Record<string, string>,
  compact: { stroke: 2.2, divisions: 3, tickSpacing: 94, dot: 3, height: 136 },
  detail: { stroke: 2.6, divisions: 5, tickSpacing: 145, dot: 3.5, height: 340 },
  fill: 0.19,
  halo: 9,
  edge: 11,
  bottom: 26,
  intro: 550,
  append: 450,
  pulse: 560,
  period: 460,
  switch: 180,
  digits: 185,
  expand: 160,
  shrink: 1400,
  hysteresis: 0.2,
  shrinkDelay: 1250,
  dark: { grid: "#8599b63b", labels: "#9daab9", guide: "#e2edf9aa", panel: "#131a21", mix: 0 },
  light: { grid: "#4c6a902e", labels: "#546272", guide: "#28405d99", panel: "#ffffff", mix: 0.29 },
} as const;

export function ink(hex: string, light: boolean) {
  const theme = light ? plotStyle.light : plotStyle.dark;
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((h) => Math.round(parseInt(h, 16) * (1 - theme.mix)))
    .join(",");
  return { ...theme, accent: (alpha = 1) => `rgba(${rgb},${alpha})` };
}
export type Ink = ReturnType<typeof ink>;
