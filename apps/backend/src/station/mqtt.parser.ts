import { keys, metrics, type Values } from "@hollyweather/shared";

export const mqttPrefix = "hollyweather/v1";
const channels = new Map(keys.map((key) => [mqttPrefix + "/measure/" + key, key]));

export function parseMqtt(topic: string, payload: string, retained: boolean): Values | null {
  const key = channels.get(topic);
  if (!key) return null;
  if (metrics[key].interval === 0) {
    if (payload === "ON") return { [key]: 1 };
    if (payload === "OFF") return { [key]: 0 };
    return null;
  }
  if (retained || !/^-?\d+(?:\.\d+)?$/.test(payload)) return null;
  const value = Number(payload);
  return Number.isFinite(value) ? { [key]: value } : null;
}
