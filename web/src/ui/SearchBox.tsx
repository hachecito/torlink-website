import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { Button } from "./Button";
import { Icon } from "./Icons";

export type Option = { v: string; l: string };
export const isTorrentLink = (q: string) => /^magnet:\?/i.test(q) || /^[0-9a-f]{40}$/i.test(q);

type Props = {
  big: boolean; // the start page's; the small one lives in the top bar
  query: string;
  setQuery: (q: string) => void;
  onSubmit: (e: FormEvent) => void;
  searching: boolean;
  placeholder: string;
  inputRef: RefObject<HTMLInputElement | null>;
  categories?: Option[];
  category: string;
  onCategory: (v: string) => void;
};

// One piece, not three controls in a row: the border and the focus ring belong to the whole.
export function SearchBox({ big, query, setQuery, onSubmit, searching, placeholder, inputRef, categories, category, onCategory }: Props) {
  return (
    <form className={"search" + (big ? " search-big" : "")} onSubmit={onSubmit} role="search">
      <div className="search-field">
        <Icon name="search" />
        <input ref={inputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
          placeholder={placeholder} aria-label={placeholder} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" />
        {query ? (
          <button type="button" className="search-clear" aria-label="Borrar búsqueda" onClick={() => { setQuery(""); inputRef.current?.focus(); }}><Icon name="x" size={16} /></button>
        ) : (
          <kbd aria-hidden="true">/</kbd>
        )}
      </div>
      {categories && <CategoryMenu options={categories} value={category} onPick={onCategory} />}
      <Button type="submit" variant="primary" className="search-go" disabled={searching} aria-busy={searching}>
        <span className="search-go-label">{isTorrentLink(query.trim()) ? "Descargar" : "Buscar"}</span>
        {searching && <span className="spinner" aria-hidden="true" />}
      </Button>
    </form>
  );
}

function CategoryMenu({ options, value, onPick }: { options: Option[]; value: string; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const show = () => { setAt(Math.max(0, options.findIndex((o) => o.v === value))); setOpen(true); };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (o: Option) => { close(); if (o.v !== value) onPick(o.v); };

  const onKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const to = { ArrowDown: Math.min(at + 1, last), ArrowUp: Math.max(at - 1, 0), Home: 0, End: last }[e.key];
    if (to !== undefined) setAt(to);
    else if (e.key === "Enter" || e.key === " ") pick(options[at]!);
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") { setOpen(false); return; }
    else {
      const i = options.findIndex((o) => o.l.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i < 0) return;
      setAt(i);
    }
    e.preventDefault();
  };

  return (
    <div className="category" ref={root}>
      <button ref={trigger} type="button" className={"category-trigger" + (open ? " on" : "")} aria-haspopup="listbox" aria-expanded={open}
        aria-label={`Categoría: ${options.find((o) => o.v === value)?.l}`} onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); show(); } }}>
        {options.find((o) => o.v === value)?.l}<Icon name="chevron" size={16} />
      </button>
      {open && (
        <ul className="menu" role="listbox" aria-label="Categoría" tabIndex={-1} ref={list} aria-activedescendant={`cat-${at}`} onKeyDown={onKey}>
          {options.map((o, i) => (
            <li key={o.v} id={`cat-${i}`} role="option" aria-selected={o.v === value} className={i === at ? "at" : ""}
              onPointerMove={() => setAt(i)} onClick={() => pick(o)}>
              {o.l}{o.v === value && <Icon name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
