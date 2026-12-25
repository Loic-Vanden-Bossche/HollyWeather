import type { Series, Key } from "@hollyweather/shared";

// Ne pas recopier des centaines de milliers de petits tableaux entre les deux threads.
self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  const series: Series = JSON.parse(new TextDecoder().decode(data));
  const result: Partial<Record<Key, Float64Array>> = {};
  const transfers: ArrayBuffer[] = [];
  for (const key of Object.keys(series) as Key[]) {
    const points = series[key]!;
    const values = new Float64Array(points.length * 2);
    for (let i = 0; i < points.length; i++) {
      values[i * 2] = points[i][0];
      values[i * 2 + 1] = points[i][1];
    }
    result[key] = values;
    transfers.push(values.buffer);
  }
  self.postMessage(result, { transfer: transfers });
};
