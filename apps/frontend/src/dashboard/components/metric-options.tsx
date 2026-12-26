import { keys, instruments, metrics, type Key } from "@hollyweather/shared";
import { color, short, styles } from "../metrics";
import type { Choice } from "./select";

export function metricOption(key: Key, mini = false): Choice<Key> {
  const { icon: Icon } = styles[key];
  const { device, label, unit } = metrics[key];
  return {
    value: key,
    label,
    compact: mini ? short[key] : undefined,
    group: mini ? undefined : device,
    detail: mini ? undefined : unit,
    icon: <Icon size={17} className="hw-metric-icon" style={color(key)} />,
  };
}
export const metricOptions = Object.keys(instruments).flatMap((device) =>
  keys.filter((key) => metrics[key].device === device).map((key) => metricOption(key)),
);
