export const instruments = {
  AHT20: "Température et humidité",
  BMP280: "Pression atmosphérique",
  BH1750: "Luminosité",
  SGP41: "Composés organiques et oxydes d’azote",
  INMP441: "Niveau sonore",
  LD2410C: "Radar de présence",
  SEN63C: "IKEA ALPSTUGA",
} as const;

export type Instrument = keyof typeof instruments;

function metric(device: Instrument, label: string, unit: string, decimals: number, interval: number) {
  return { device, label, unit, decimals, interval };
}

// interval en secondes, 0 pour les entrées binaires publiées au changement.
export const metrics = {
  temperature: metric("AHT20", "Température", "°C", 1, 15),
  humidity: metric("AHT20", "Humidité", "%", 1, 15),
  pressure: metric("BMP280", "Pression", "hPa", 1, 15),
  light: metric("BH1750", "Luminosité", "lx", 1, 5),
  voc: metric("SGP41", "Indice COV", "indice", 0, 15),
  nox: metric("SGP41", "Indice NOₓ", "indice", 0, 15),
  rms: metric("INMP441", "Niveau sonore", "dBFS", 1, 2),
  peak: metric("INMP441", "Crête sonore", "dBFS", 1, 2),
  presence: metric("LD2410C", "Présence", "", 0, 0),
  moving: metric("LD2410C", "Mouvement", "", 0, 0),
  still: metric("LD2410C", "Cible immobile", "", 0, 0),
  distance: metric("LD2410C", "Distance", "cm", 0, 1),
  co2: metric("SEN63C", "Dioxyde de carbone", "ppm", 0, 10),
  pm1: metric("SEN63C", "Particules PM1", "µg/m³", 1, 10),
  pm25: metric("SEN63C", "Particules PM2,5", "µg/m³", 1, 10),
  pm4: metric("SEN63C", "Particules PM4", "µg/m³", 1, 10),
  pm10: metric("SEN63C", "Particules PM10", "µg/m³", 1, 10),
  ikeaTemp: metric("SEN63C", "Température IKEA", "°C", 2, 10),
  ikeaHumidity: metric("SEN63C", "Humidité IKEA", "%", 2, 10),
} as const;

export type Key = keyof typeof metrics;
export const keys = Object.keys(metrics) as Key[];
