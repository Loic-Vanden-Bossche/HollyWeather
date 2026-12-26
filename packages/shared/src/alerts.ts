export type AlertPlace = {
  name: string;
  country: string;
  region?: string;
  lat: number;
  lon: number;
  timezone?: string;
};
export const alertKinds = [
  "rain",
  "snow",
  "storm",
  "wind",
  "frost",
  "heat",
  "uv",
  "daily",
  "vigilance",
] as const;
export type AlertKind = (typeof alertKinds)[number];
export type AlertSettings = {
  place: AlertPlace;
  enabled: AlertKind[];
  lead: number;
  rainMm: number;
  gust: number;
  heat: number;
  uv: number;
  level: number;
  dailyHour: number;
  quiet: boolean;
  fromHour: number;
  toHour: number;
  urgent: boolean;
};
export type WeatherNotice = {
  kind: AlertKind;
  title: string;
  body: string;
  key: string;
  expires: number;
  level?: number;
  url?: string;
};
export type AlertCheck = {
  at: number;
  forecast: "ok" | "error" | "off";
  vigilance: "ok" | "error" | "unsupported" | "off";
};
export type AlertHistory = { sent: number; notice: WeatherNotice };
export const defaultAlerts: Omit<AlertSettings, "place"> = {
  enabled: ["rain", "storm", "vigilance"],
  lead: 60,
  rainMm: 0.1,
  gust: 70,
  heat: 32,
  uv: 7,
  level: 3,
  dailyHour: 8,
  quiet: false,
  fromHour: 22,
  toHour: 7,
  urgent: true,
};
