type Tick = (now: number) => number;
const visible = new Map<Tick, number>();
let frame = 0,
  timer = 0;

function plan() {
  if (frame || document.hidden) return;
  clearTimeout(timer);
  const wait = Math.min(...visible.values()) - performance.now();
  if (wait <= 12) frame = requestAnimationFrame(draw);
  else if (Number.isFinite(wait)) timer = window.setTimeout(plan, wait);
}
function draw() {
  frame = 0;
  const now = performance.now();
  for (const [tick, next] of visible) if (next <= now + 1) visible.set(tick, now + tick(now));
  plan();
}
function reset() {
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  frame = 0;
  for (const tick of visible.keys()) visible.set(tick, 0);
  plan();
}
export function watch(canvas: HTMLCanvasElement, tick: Tick, leave: () => void) {
  function wake() {
    if (visible.has(tick)) {
      visible.set(tick, 0);
      plan();
    }
  }
  function remove() {
    visible.delete(tick);
    if (!visible.size) document.removeEventListener("visibilitychange", reset);
    leave();
    plan();
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return remove();
    if (!visible.size) document.addEventListener("visibilitychange", reset);
    visible.set(tick, 0);
    plan();
  });
  observer.observe(canvas);
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);
  window.addEventListener("resize", wake);
  return {
    wake,
    destroy() {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", wake);
      remove();
    },
  };
}
