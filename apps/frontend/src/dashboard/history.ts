import type { Key, Point, Series } from "@hollyweather/shared";

export async function readSeries(response: Response, duration: number, signal: AbortSignal): Promise<Series> {
  if (duration < 6 * 3600000 || typeof Worker === "undefined") return response.json();
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const worker = new Worker(new URL("./history.worker.ts", import.meta.url), { type: "module" });
  let abort: (() => void) | undefined;
  try {
    const packed = await new Promise<Partial<Record<Key, Float64Array>>>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = (e) => reject(Error(e.message));
      worker.postMessage(bytes, [bytes]);
    });
    const series: Series = {};
    let slice = performance.now();
    for (const key of Object.keys(packed) as Key[]) {
      const values = packed[key]!;
      const points: Point[] = [];
      for (let i = 0; i < values.length; i += 2) {
        points.push([values[i], values[i + 1]]);
        if (i % 8192 === 0 && performance.now() - slice > 4) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          signal.throwIfAborted();
          slice = performance.now();
        }
      }
      series[key] = points;
    }
    return series;
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
