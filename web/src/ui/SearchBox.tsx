import type { FormEvent, RefObject } from "react";
import { Button } from "./Button";
import { Icon } from "./Icons";
import { Select, type Option } from "./Select";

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
      {categories && <Select bare label="Categoría" options={categories} value={category} onPick={onCategory} />}
      <Button type="submit" variant="primary" className="search-go" disabled={searching} aria-busy={searching}>
        <span className="search-go-label">{isTorrentLink(query.trim()) ? "Descargar" : "Buscar"}</span>
        {searching && <span className="spinner" aria-hidden="true" />}
      </Button>
    </form>
  );
}
