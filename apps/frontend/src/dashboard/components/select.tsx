import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import "./select.css";

export type Choice<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  group?: string;
  detail?: string;
  compact?: string;
};
type Props<T extends string> = {
  name: string;
  items: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: "mini" | "date" | "sensor" | "export";
};
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Le déclencheur garde le focus. Le popover passe au-dessus du défilement
// d’un <dialog> tout en restant dans l’arbre de cette boîte de dialogue.
export function Select<T extends string>({ name, items, value, onChange, variant = "export" }: Props<T>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", at: 0 });
  const [active, setActive] = useState<number | null>(null);
  const open = active != null;
  const selected = Math.max(
    0,
    items.findIndex((i) => i.value === value),
  );
  const choice = items[selected];
  const index = Math.min(active ?? selected, items.length - 1);
  const optionId = (i: number) => id + "-item-" + i;

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!;
    const list = menu.current!;
    list.showPopover?.();
    function position() {
      const rect = anchor.getBoundingClientRect();
      const v = window.visualViewport;
      const x = v?.offsetLeft ?? 0,
        y = v?.offsetTop ?? 0;
      const w = v?.width ?? document.documentElement.clientWidth;
      const h = v?.height ?? innerHeight;
      if (rect.bottom < y || rect.top > y + h) {
        setActive(null);
        return;
      }
      const width = Math.min(
        w - 20,
        Math.max(rect.width, variant === "mini" ? 206 : variant === "date" ? 317 : 340),
      );
      list.style.width = width + "px";
      const above = rect.top - y - 16,
        below = y + h - rect.bottom - 16;
      const up = below < Math.min(list.scrollHeight + 2, 352) && above > below;
      list.dataset.side = up ? "above" : "below";
      list.style.maxHeight = Math.min(352, Math.max(70, up ? above : below)) + "px";
      const left = variant === "mini" || variant === "date" ? rect.right - width : rect.left;
      list.style.left = Math.max(x + 10, Math.min(x + w - width - 10, left)) + "px";
      list.style.top = Math.max(y + 8, up ? rect.top - 6 - list.offsetHeight : rect.bottom + 6) + "px";
    }
    function dismiss(event: Event) {
      if (!event.composedPath().includes(list) && !event.composedPath().includes(anchor)) setActive(null);
    }
    function scroll(event: Event) {
      if (event.target !== list) position();
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", scroll, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", scroll, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
      search.current.text = "";
    };
  }, [open, variant]);

  useLayoutEffect(() => {
    if (!open) return;
    const list = menu.current!,
      row = document.getElementById(optionId(index));
    if (!row) return;
    if (row.offsetTop < list.scrollTop + 6) list.scrollTop = row.offsetTop - 32;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight - 6)
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + 6;
  }, [open, index]);

  function choose(i: number) {
    setActive(null);
    trigger.current?.focus({ preventScroll: true });
    if (items[i].value !== value) onChange(items[i].value);
  }
  function keyboard(e: KeyboardEvent<HTMLButtonElement>) {
    const len = items.length;
    if (e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "Tab":
        setActive(null);
        return;
      case "Escape":
        if (!open) return;
        setActive(null);
        e.stopPropagation();
        break;
      case "Enter":
      case " ":
        if (open) choose(index);
        else setActive(selected);
        break;
      case "ArrowUp":
        setActive(open ? Math.max(0, index - 1) : selected);
        break;
      case "ArrowDown":
        setActive(open ? Math.min(len - 1, index + 1) : selected);
        break;
      case "PageUp":
        setActive(Math.max(0, index - 6));
        break;
      case "PageDown":
        setActive(Math.min(len - 1, index + 6));
        break;
      case "Home":
        setActive(0);
        break;
      case "End":
        setActive(len - 1);
        break;
      default: {
        if (e.key.length !== 1 || e.altKey) return;
        const now = performance.now();
        const text = (now - search.current.at > 750 ? "" : search.current.text) + fold(e.key);
        search.current = { text, at: now };
        const match = items.findIndex((item) => fold(item.label).startsWith(text));
        const next = match >= 0 ? match : items.findIndex((item) => fold(item.group ?? "").startsWith(text));
        if (next >= 0) setActive(next);
      }
    }
    e.preventDefault();
  }
  return (
    <div className={"hw-choice hw-choice-" + variant}>
      <button
        ref={trigger}
        className="hw-trigger"
        type="button"
        role="combobox"
        aria-label={name}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? optionId(index) : undefined}
        onClick={() => setActive(open ? null : selected)}
        onKeyDown={keyboard}
      >
        {variant !== "mini" && choice.icon}
        <span key={value}>
          {variant === "date" && choice.compact ? (
            <>
              <span className="hw-full">{choice.label}</span>
              <span className="hw-compact">{choice.compact}</span>
            </>
          ) : (
            (choice.compact ?? choice.label)
          )}
        </span>
        <ChevronDown size={variant === "mini" ? 14 : 16} className="hw-chevron" />
      </button>
      {open && (
        <div
          ref={menu}
          className="hw-menu"
          popover="manual"
          role="listbox"
          id={id}
          aria-label={name}
          onMouseDown={(e) => e.preventDefault()}
        >
          {items.map((item, i) => (
            <div key={item.value} role="presentation">
              {item.group && item.group !== items[i - 1]?.group && (
                <div className="hw-group" aria-hidden="true">
                  {item.group}
                </div>
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={value === item.value}
                aria-label={[item.label, item.group, item.detail].filter(Boolean).join(" · ")}
                data-active={index === i}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse" && index !== i) setActive(i);
                }}
                onClick={() => choose(i)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.detail && <small>{item.detail}</small>}
                {value === item.value ? <Check size={16} className="hw-selected" /> : <i />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
