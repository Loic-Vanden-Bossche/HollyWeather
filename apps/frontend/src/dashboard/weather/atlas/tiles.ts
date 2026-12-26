import { addProtocol, removeProtocol } from "maplibre-gl";
import { pixels, type Grid, type Field } from "./fields";

let seq = 0;
type Job = {
  id: number;
  x: number;
  y: number;
  z: number;
  size: number;
  cancel: () => void;
  done: (data: Uint8ClampedArray<ArrayBuffer>) => void;
};

// On n'envoie qu'un travail à la fois pour pouvoir abandonner les tuiles
// en attente dès qu'un panoramique les fait sortir du champ.
export function tiles(grid: Grid, field: Field) {
  const name = "hw-model-" + ++seq;
  let worker: Worker | undefined, current: Job | undefined;
  let id = 0;
  const queue = new Map<number, Job>();
  const run = () => {
    if (current || !queue.size) return;
    if (!worker) {
      for (const job of queue.values()) job.done(pixels(grid, field, job.z, job.x, job.y, 128));
      queue.clear();
      return;
    }
    const job = queue.values().next().value!;
    current = job;
    const { id, z, x, y, size } = job;
    worker.postMessage({ id, z, x, y, size });
  };
  try {
    worker = new Worker(new URL("./tiles.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      queue.get(data.id)?.done(data.rgba);
      queue.delete(data.id);
      current = undefined;
      run();
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = undefined;
      current = undefined;
      run();
    };
  } catch {
    /* Rendu local si les workers sont bloqués. */
  }
  worker?.postMessage({ grid, field });
  addProtocol(name, async ({ url }, { signal }) => {
    signal.throwIfAborted();
    const [z, x, y] = url.split("/").slice(-3).map(Number);
    const key = ++id;
    let abort: () => void;
    const rgba = await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
      abort = () => {
        queue.delete(key);
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      queue.set(key, {
        id: key,
        x,
        y,
        z,
        size: 256,
        done: resolve,
        cancel: () => reject(new DOMException("Couche retirée", "AbortError")),
      });
      run();
    }).finally(() => signal.removeEventListener("abort", abort));
    signal.throwIfAborted();
    const size = Math.sqrt(rgba.length / 4);
    const bitmap = await createImageBitmap(new ImageData(rgba, size, size));
    if (signal.aborted) bitmap.close();
    signal.throwIfAborted();
    return { data: bitmap };
  });
  return {
    name,
    close() {
      removeProtocol(name);
      worker?.terminate();
      for (const job of queue.values()) job.cancel();
      queue.clear();
    },
  };
}
