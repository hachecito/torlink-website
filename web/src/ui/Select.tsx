import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./Icons";

export type Option = { v: string; l: string };

type Props = {
  label: string;
  options: Option[];
  value: string;
  onPick: (v: string) => void;
  bare?: boolean; // inside the search box, which already draws the border
};

// The one dropdown of the page: the browser's own list cannot be styled.
export function Select({ label, options, value, onPick, bare = false }: Props) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [toEnd, setToEnd] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options.find((o) => o.v === value)?.l;

  useLayoutEffect(() => {
    if (!open) return setToEnd(false);
    const menu = list.current!;
    // Near the right edge the list grows to the left.
    if (menu.getBoundingClientRect().right > document.documentElement.clientWidth - 8) setToEnd(true);
    menu.focus({ preventScroll: true });
    menu.scrollIntoView({ block: "nearest" });
    menu.children[at]?.scrollIntoView({ block: "nearest" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const show = () => { setAt(Math.max(0, options.findIndex((o) => o.v === value))); setOpen(true); };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (o: Option) => { close(); if (o.v !== value) onPick(o.v); };
  const move = (i: number) => { setAt(i); list.current?.children[i]?.scrollIntoView({ block: "nearest" }); };

  const onKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const to = { ArrowDown: Math.min(at + 1, last), ArrowUp: Math.max(at - 1, 0), PageDown: Math.min(at + 8, last), PageUp: Math.max(at - 8, 0), Home: 0, End: last }[e.key];
    if (to !== undefined) move(to);
    else if (e.key === "Enter" || e.key === " ") pick(options[at]!);
    else if (e.key === "Escape") { e.stopPropagation(); close(); }
    else if (e.key === "Tab") { setOpen(false); return; }
    else {
      // A letter goes to the next option that starts with it.
      const n = options.length;
      const step = options.findIndex((_, i) => options[(at + 1 + i) % n]!.l.toLowerCase().startsWith(e.key.toLowerCase()));
      if (step < 0) return;
      move((at + 1 + step) % n);
    }
    e.preventDefault();
  };

  return (
    <div className={bare ? "select category" : "select"} ref={root}>
      <button ref={trigger} type="button" className={(bare ? "category-trigger" : "select-trigger") + (open ? " on" : "")} aria-haspopup="listbox" aria-expanded={open}
        aria-label={`${label}: ${current}`} onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); show(); } }}>
        <span>{current}</span><Icon name="chevron" size={16} />
      </button>
      {open && (
        <ul className={"menu" + (toEnd ? " to-end" : "")} role="listbox" aria-label={label} tabIndex={-1} ref={list} aria-activedescendant={`${id}-${at}`} onKeyDown={onKey}>
          {options.map((o, i) => (
            <li key={o.v} id={`${id}-${i}`} role="option" aria-selected={o.v === value} className={i === at ? "at" : ""}
              onPointerMove={() => setAt(i)} onClick={() => pick(o)}>
              {o.l}{o.v === value && <Icon name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
