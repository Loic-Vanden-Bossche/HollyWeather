import type { Key } from "@hollyweather/shared";
import type { Station } from "./use-station";

export const defaults = { room: "Chambre", light: false, animate: true };
export type Options = typeof defaults;
export type View = { station: Station; options: Options };
export type Open = { open: (key: Key) => void };
