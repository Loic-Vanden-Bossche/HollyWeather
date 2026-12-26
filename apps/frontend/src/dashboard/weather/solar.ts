const rad = Math.PI / 180;
const j2000 = Date.UTC(2000, 0, 1, 12);
const sunriseAngle = -50 / 60;
export type SolarPosition = ReturnType<typeof solarPosition>;

// Position du centre du Soleil, sans réfraction. L'instant UTC (ms) et les
// coordonnées de la ville suffisent, même lors d’un changement d’heure.
// https://aa.usno.navy.mil/faq/sun_approx
export function solarPosition(now: number, lat: number, lon: number) {
  const days = (now - j2000) / 86_400_000;
  const anomaly = (357.529 + 0.98560028 * days) * rad;
  const meanLongitude = (280.459 + 0.98564736 * days) * rad;
  const ecliptic = meanLongitude + (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * rad;
  const tilt = (23.439 - 0.00000036 * days) * rad;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));

  // J2000 commence à midi. La différence de longitude moyenne et d’ascension
  // droite corrige l’heure solaire moyenne pour obtenir l’heure solaire vraie.
  const hourAngle = ((days % 1) * 360 + lon) * rad + meanLongitude - ascension;
  const latitude = lat * rad;
  const meridian = Math.cos(declination) * Math.cos(hourAngle);
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(latitude) * Math.sin(declination) - Math.sin(latitude) * meridian;
  const up = Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * meridian;

  // Projection locale, azimut depuis le nord dans le sens horaire.
  // https://aa.usno.navy.mil/faq/alt_az
  const elevation = Math.atan2(up, Math.hypot(north, east)) / rad;
  const azimuth = (Math.atan2(east, north) / rad + 360) % 360;
  // Horizon dégagé, rayon solaire et réfraction standard de 50 minutes d’arc
  // au total. https://aa.usno.navy.mil/faq/RST_defs
  return { elevation, azimuth, rising: east > 0, day: elevation >= sunriseAngle };
}
