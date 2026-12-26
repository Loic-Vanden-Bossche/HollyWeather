import type { Conditions } from "./data";
import type { SolarPosition } from "./solar";

type Sky = readonly [zenith: string, middle: string, horizon: string];

function clamp(n: number) {
  return Math.max(0, Math.min(1, n));
}

function fade(from: number, to: number, value: number) {
  const x = clamp((value - from) / (to - from));
  return x * x * (3 - 2 * x);
}

function mix(a: string, b: string, amount: number) {
  const start = Number.parseInt(a.slice(1), 16);
  const end = Number.parseInt(b.slice(1), 16);
  return (
    "#" +
    [16, 8, 0]
      .map((shift) => {
        const x = (start >> shift) & 255;
        const y = (end >> shift) & 255;
        return Math.round(x + (y - x) * amount)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

// Repères colorimétriques de l'illustration, en fonction de la hauteur géométrique
// du Soleil. Les trois crépuscules se prolongent aussi aux hautes latitudes.
const stops: [height: number, clear: Sky, covered: Sky][] = [
  [-18, ["#060e29", "#152c58", "#36558c"], ["#0a1427", "#20334e", "#425774"]],
  [-12, ["#0a1840", "#243f80", "#777db1"], ["#13233e", "#354a6a", "#627895"]],
  [-6, ["#213974", "#887fb8", "#ffab89"], ["#324e71", "#7787a7", "#a9a7b6"]],
  [-0.833, ["#606fbb", "#ef9289", "#ffdf93"], ["#778cab", "#c5b5bc", "#efcfb2"]],
  [5, ["#50a3de", "#ffcf9c", "#fff3c6"], ["#91afc8", "#d4dde2", "#fff1d2"]],
  [13, ["#3c9fe4", "#9eddff", "#fff2c9"], ["#94b2cc", "#d4e4ee", "#fff9ec"]],
  [35, ["#1187db", "#6accfc", "#d6f6ff"], ["#92b6d2", "#d5e8f4", "#f2faff"]],
  [80, ["#087ad2", "#54c2f6", "#c6f7ff"], ["#86b4d4", "#c9e6f4", "#f1fbff"]],
];

export function landscape(sun: SolarPosition, current?: Partial<Conditions>) {
  const { elevation, azimuth } = sun;
  const code = current?.weather_code ?? 0;
  const storm = code >= 95;
  const fog = code === 45 || code === 48;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const wet = code >= 51;
  const overcast = code === 3 || fog;
  const cover = clamp((current?.cloud_cover ?? [0, 25, 55][code] ?? 100) / 100);
  const low = clamp((current?.cloud_cover_low ?? cover * 80) / 100);
  const mid = clamp((current?.cloud_cover_mid ?? cover * 60) / 100);
  const high = clamp((current?.cloud_cover_high ?? cover * 50) / 100);
  const cloud = Math.max(cover * 0.65 + low * 0.25 + mid * 0.1, overcast || storm ? 0.94 : wet ? 0.64 : 0);
  const mist = Math.max(fog ? 0.85 : 0, 1 - fade(400, 9000, current?.visibility ?? 20000));
  const wind = clamp((current?.wind_speed_10m ?? 10) / 40);
  const intensity = Math.max(storm ? 1 : wet ? 0.2 : 0, clamp((current?.precipitation ?? 0) / 3));

  const light = fade(-6, 8, elevation);
  const lamps = sun.day ? 0 : 1 - fade(-6, -1, elevation);
  const stars = overcast || storm ? 0 : (1 - fade(-14, -4, elevation)) * (1 - cloud) ** 2 * (1 - mist);
  const golden = fade(-10, -1, elevation) * (1 - fade(1, 15, elevation));
  // Est à gauche, ouest à droite. Projeter le vecteur évite les sauts au
  // méridien, à minuit et au zénith. L'icône reste le seul disque solaire.
  const east = Math.sin((azimuth * Math.PI) / 180) * Math.cos((elevation * Math.PI) / 180);
  const glowX = 380 - 310 * east;
  const glowY = 192 - 169 * Math.sin((Math.max(0, elevation) * Math.PI) / 180);

  const upper = stops.findIndex(([h]) => h > elevation);
  const i = upper === -1 ? stops.length - 1 : Math.max(1, upper);
  const [start, clear, grey] = stops[i - 1];
  const [end, next, nextGrey] = stops[i];
  const f = fade(start, end, elevation);
  const sky = clear.map((color, band) => {
    const sunny = mix(color, next[band], f);
    const cloudy = mix(grey[band], nextGrey[band], f);
    const tint = mix(sunny, cloudy, cloud);
    const sunrise = mix(tint, ["#599ddb", "#ffbbac", "#fff5d5"][band], golden * clamp(east) * 0.59);
    const rain = mix(sunrise, "#526a8e", intensity * light * (snow ? 0.06 : 0.42));
    return mix(rain, mix("#293851", "#e3ebee", light), mist * 0.64);
  });

  // Le rayonnement du dernier bulletin est une moyenne d'intervalle. Il
  // module l'éclat, sans jamais déterminer s'il fait jour.
  const radiation = current?.shortwave_radiation;
  const brilliance = radiation == null ? 0.6 : clamp(radiation / 700);
  const ground = (night: string, day: string, warm: string) =>
    mix(mix(mix(night, day, light), warm, golden * (0.56 - 0.24 * cloud)), sky[2], mist * 0.52);

  return {
    code,
    wet,
    snow,
    lamps,
    stars,
    sky,
    glowX,
    glowY,
    bright: sun.day,
    glow: mix(mix("#88abff", "#fffbd7", light), "#ffb14d", golden * 0.88),
    glowOpacity: (0.22 + 0.36 * golden + 0.36 * light * brilliance) * (1 - 0.8 * cloud),
    cirrus: 0.05 + 0.53 * high + 0.23 * mid + 0.15 * cloud,
    cumulus: 0.045 + 0.46 * low + 0.18 * mid + 0.29 * cloud,
    cloudTop: mix("#657ba7", "#ffffff", light),
    cloudBase: mix(mix("#142743", mix("#bde4fa", "#819db7", cloud), light), "#fcabb0", golden * 0.53),
    haze: 0.07 + mist * 0.62 + 0.18 * cloud,
    hills: ground("#223958", "#91bbbe", "#8d7daa"),
    woods: ground("#142b47", "#66a695", "#6e708a"),
    town: ground("#112540", "#538a86", "#55587c"),
    roof: ground("#112540", "#426b78", "#7d5467"),
    wall: ground("#112540", "#f8e6c6", "#d88f65"),
    bank: ground("#091d34", "#35766b", "#494367"),
    bridge: ground("#0e2036", "#466278", "#473552"),
    river: ground("#122e55", "#58accc", "#d18883"),
    reflection: mix("#ffdb95", "#f5ffff", light),
    gusts: fade(0, 0.45, wind),
    cloudSpeed: 0.32 + 1.48 * wind,
  };
}
