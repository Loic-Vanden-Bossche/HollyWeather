import { useLayoutEffect, useRef } from "react";

// Le repère reste monté quand le bouton actif change. La mesure n'est
// nécessaire qu’au changement de sélection ou de largeur, jamais à chaque image.
export function Indicator({ value }: { value: string | number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const marker = ref.current!,
      parent = marker.parentElement!;
    const current = parent.querySelector<HTMLElement>(
      ":scope > button:is([aria-pressed=true],[aria-current=page])",
    );
    marker.hidden = !current;
    if (!current) return;
    function position() {
      if (!current) return;
      marker.style.transform = "translate3d(" + current.offsetLeft + "px," + current.offsetTop + "px,0)";
      marker.style.width = current.offsetWidth + "px";
      marker.style.height = current.offsetHeight + "px";
    }
    const observer = new ResizeObserver(position);
    observer.observe(parent);
    for (const child of parent.children) if (child !== marker) observer.observe(child);
    position();
    return () => observer.disconnect();
  }, [value]);
  return <span aria-hidden="true" ref={ref} className="hw-indicator" />;
}

// Ref React 19. Une seule entrée par montage, les boucles restent en pause hors écran.
export function onScreen(el: HTMLElement | null) {
  if (!el) return;
  const observer = new IntersectionObserver(([entry]) => {
    el.toggleAttribute("data-offscreen", !entry.isIntersecting);
    if (entry.isIntersecting) el.setAttribute("data-revealed", "");
  });
  observer.observe(el);
  return () => observer.disconnect();
}
