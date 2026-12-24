import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Toaster, sileo } from "sileo";
import {
  addApi, browseApi, controlApi, downloadsApi, healthUnknown, searchApi, sourceLabel,
  type BrowseView, type Item, type PackFile, type Result, type Seed,
} from "./api";
import { SORTS, sortResults, type Dir, type SortKey } from "./sort";
import { ResultRow } from "./Results";
import { Drawer } from "./Drawer";
import { Button } from "./Button";
import { SearchBox, isTorrentLink } from "./SearchBox";
import { Catalog, KINDS } from "./Catalog";
import { HOME, plainClick, routeUrl, useRoute, type Route } from "./route";

const CATEGORIES = [
  { v: "", l: "Todo" }, { v: "movies", l: "Películas" }, { v: "tv", l: "Series" },
  { v: "anime", l: "Anime" }, { v: "games", l: "Juegos" }, { v: "audio", l: "Audio" }, { v: "books", l: "Libros" },
];
// The lists shown while the search box is empty.
const VIEWS: { v: BrowseView; l: string }[] = [
  { v: "top", l: "Top 100" }, { v: "48h", l: "Últimas 48 h" }, { v: "recent", l: "Recientes" },
];
// Two services, one at a time: the torrent sources, and the catalogue.
const MODES: { v: Route["mode"]; l: string; hint: string }[] = [
  { v: "torrents", l: "Torrents", hint: "Busca en The Pirate Bay, YTS, EZTV, Nyaa y las demás fuentes" },
  { v: "catalog", l: "Catálogo", hint: "Películas, series y anime con pósters, y torrents de Torrentio" },
];
const isDead = (r: Result) => !healthUnknown(r) && r.seeders === 0;
// Delete is deferred this long so the toast's Undo is real; closing the tab inside the window deletes nothing.
const UNDO_MS = 8000;

// The search box travels between the start page and the top bar (styles: view-transition-name).
function travel(change: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) change();
  else document.startViewTransition(() => flushSync(change));
}

const msg = (e: unknown) => (e instanceof Error ? e.message : "error desconocido");

export default function App() {
  const [route, go] = useRoute();
  const inCatalog = route.mode === "catalog";
  const lastKind = useRef(route.kind);
  if (inCatalog) lastKind.current = route.kind;
  const [catalogQuery, setCatalogQuery] = useState("");
  const opened = useRef(false); // the catalogue loads on its first visit, then stays
  if (inCatalog) opened.current = true;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState("");
  const [sourceOff, setSourceOff] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>("seeders");
  const [dir, setDir] = useState<Dir>("desc");
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const hasResults = useRef(false);
  hasResults.current = results !== null;
  const [view, setView] = useState<BrowseView | null>(null);
  const [hideDead, setHideDead] = useState(true);
  const [listing, setListing] = useState<"browse" | "search">("browse");
  const [lastQuery, setLastQuery] = useState("");

  const [active, setActive] = useState<Item[]>([]);
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [offline, setOffline] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [wide, setWide] = useState(true);

  const searchRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timers = useRef(new Map<string, { t: ReturnType<typeof setTimeout>; toast: string }>());
  const prevActive = useRef<Map<string, string> | null>(null);

  // ---- downloads polling ----
  const refresh = useCallback(async () => {
    try {
      const d = await downloadsApi();
      setActive(d.downloads);
      setSeeds(d.seeds);
      setOffline(null);
      // A download that moved to the server list since the last poll just finished.
      const prev = prevActive.current;
      if (prev) {
        for (const s of d.seeds) {
          if (prev.has(s.id)) sileo.success({ title: "Descarga completa", description: s.name, duration: 6000 });
        }
      }
      prevActive.current = new Map(d.downloads.map((i) => [i.id, i.name]));
    } catch (e) {
      setOffline(msg(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => document.visibilityState === "visible" && void refresh(), 3000);
    return () => clearInterval(t);
  }, [refresh]);

  // Toasts sit at the bottom on desktop (the top is the search bar) and at the top on phones (the bottom has the sheet).
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 961px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // "/" focuses the search box, Escape closes the downloads
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet(false);
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- actions ----
  const add = useCallback(async (magnet: string, name: string, key: string, file?: PackFile) => {
    setAdding((s) => new Set(s).add(key));
    try {
      const r = await addApi(magnet, file);
      if (r.outcome === "added") sileo.success({ title: "Descarga añadida", description: file?.name ?? name, duration: 4000 });
      else sileo.info({ title: "Ya estaba en la lista", description: file?.name ?? name, duration: 4000 });
      void refresh();
    } catch (e) {
      sileo.error({ title: "No se pudo añadir", description: msg(e) });
    } finally {
      setAdding((s) => { const n = new Set(s); n.delete(key); return n; });
    }
  }, [refresh]);

  const control = useCallback(async (id: string, action: string) => {
    try { await controlApi(id, action); } catch (e) { sileo.error({ title: "Acción fallida", description: msg(e) }); }
    void refresh();
  }, [refresh]);

  const undo = useCallback((id: string) => {
    const p = timers.current.get(id);
    if (!p) return;
    clearTimeout(p.t);
    sileo.dismiss(p.toast);
    timers.current.delete(id);
    setPending((s) => { const n = new Set(s); n.delete(id); return n; });
  }, []);

  const del = useCallback((id: string, name: string) => {
    if (timers.current.has(id)) return;
    const toast = sileo.warning({
      title: "Se borrará del servidor",
      description: name,
      duration: UNDO_MS,
      autopilot: { expand: 100, collapse: UNDO_MS },
      button: { title: "Deshacer", onClick: () => undo(id) },
    });
    const t = setTimeout(async () => {
      timers.current.delete(id);
      try {
        await controlApi(id, "delete");
        sileo.success({ title: "Borrado", description: name, duration: 3500 });
      } catch (e) {
        sileo.error({ title: "No se pudo borrar", description: msg(e) });
      }
      setPending((s) => { const n = new Set(s); n.delete(id); return n; });
      void refresh();
    }, UNDO_MS);
    timers.current.set(id, { t, toast });
    setPending((s) => new Set(s).add(id));
  }, [refresh, undo]);

  // The page starts empty. Picking a list (top, last 48 hours or newest) shows what
  // is there in the chosen category; typing and pressing Enter is a normal search.
  const loadBrowse = useCallback(async (cat: string, v: BrowseView) => {
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setSearching(true);
    try {
      const d = await browseApi(cat, v, ctl.signal);
      setResults(d.results);
      setListing("browse");
      setSourceOff(new Set());
      setFilter("");
      setSortKey(v === "recent" ? "date" : "seeders");
      setDir("desc");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      sileo.error({ title: "No se pudo cargar la lista", description: msg(err) });
      if (!hasResults.current) setView(null); // back to the start page, where it can be asked for again
    }
    setSearching(false);
  }, []);

  const empty = query.trim() === "";
  useEffect(() => {
    if (view) void loadBrowse(category, view);
  }, [category, view, loadBrowse]);

  // The logo: back to the empty start page.
  const goHome = useCallback(() => {
    abortRef.current?.abort();
    travel(() => {
      setQuery("");
      setView(null);
      setResults(null);
      setListing("browse");
      setSearching(false);
      setFilter("");
      setSourceOff(new Set());
      setCategory("");
      setCatalogQuery("");
      setSheet(false);
      go(HOME);
    });
    window.scrollTo({ top: 0 });
  }, [go]);

  // What is typed goes along, so a title one service misses can be tried in the other.
  const switchMode = useCallback((mode: Route["mode"]) => {
    travel(() => {
      setSheet(false);
      if (mode === "catalog") setCatalogQuery(query.trim().length >= 2 ? query.trim() : "");
      go({ mode, kind: lastKind.current, id: null, ep: null });
    });
  }, [go, query]);

  useEffect(() => { if (empty) setCatalogQuery(""); }, [empty]);

  const searchFor = useCallback(async (q: string, cat: string) => {
    abortRef.current?.abort(); // a newer search replaces the old one (the server kills its child too)
    const ctl = new AbortController();
    abortRef.current = ctl;
    travel(() => { setSearching(true); setSheet(false); });
    window.scrollTo({ top: 0 });
    try {
      const d = await searchApi(q, cat, ctl.signal);
      setResults(d.results);
      setListing("search");
      setView(null);
      setLastQuery(q);
      setSortKey("seeders");
      setDir("desc");
      setSourceOff(new Set());
      setFilter("");
      const failed = Object.entries(d.sources).filter(([, s]) => !s.ok).map(([k]) => sourceLabel(k));
      if (failed.length) sileo.warning({ title: "Fuentes sin respuesta", description: [...new Set(failed)].join(", "), duration: 4500 });
    } catch (err) {
      if ((err as Error).name !== "AbortError") sileo.error({ title: "La búsqueda falló", description: msg(err) });
      else return;
    }
    setSearching(false);
  }, []);

  const runSearch = useCallback((e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (isTorrentLink(q)) {
      void add(q, "magnet pegado", "paste");
      setQuery("");
      return;
    }
    if (q.length < 2) return;
    if (inCatalog) {
      setCatalogQuery(q);
      go({ mode: "catalog", kind: route.kind, id: null, ep: null });
      window.scrollTo({ top: 0 });
      return;
    }
    void searchFor(q, category);
  }, [query, category, add, inCatalog, route.kind, go, searchFor]);

  // With results on screen, another category repeats what was asked in it.
  const pickCategory = useCallback((cat: string) => {
    setCategory(cat);
    if (listing === "search" && results !== null) void searchFor(query.trim() || lastQuery, cat);
  }, [listing, results, query, lastQuery, searchFor]);

  // ---- derived list: instant, client-side ----
  const sources = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of results ?? []) m.set(r.source, (m.get(r.source) ?? 0) + 1);
    return [...m.entries()];
  }, [results]);

  // Rows with no seeds are hidden on request, never a source that publishes no seed data (FitGirl).
  const { shown, hiddenDead } = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const base = (results ?? []).filter((r) => !sourceOff.has(r.source) && (!f || r.name.toLowerCase().includes(f)));
    const kept = hideDead ? base.filter((r) => !isDead(r)) : base;
    return { shown: sortResults(kept, sortKey, dir), hiddenDead: base.length - kept.length };
  }, [results, filter, sourceOff, sortKey, dir, hideDead]);

  const categoryLabel = CATEGORIES.find((c) => c.v === category)?.l ?? "Todo";
  const viewLabel = VIEWS.find((x) => x.v === view)?.l ?? "";
  const home = !inCatalog && results === null && !searching;

  const flipSort = (k: SortKey) => {
    if (k === sortKey) setDir(dir === "desc" ? "asc" : "desc");
    else { setSortKey(k); setDir(k === "name" || k === "source" ? "asc" : "desc"); }
  };

  const modes = (
    <nav className="seg modes" aria-label="Servicio">
      {MODES.map((m) => (
        <a key={m.v} href={routeUrl({ mode: m.v, kind: lastKind.current, id: null, ep: null })} title={m.hint} className={m.v === route.mode ? "on" : ""} aria-current={m.v === route.mode ? "page" : undefined}
          onClick={(e) => { if (!plainClick(e)) return; e.preventDefault(); switchMode(m.v); }}>
          {m.l}
        </a>
      ))}
    </nav>
  );
  const search = (
    <SearchBox big={home} query={query} setQuery={setQuery} onSubmit={runSearch} searching={searching && !inCatalog} inputRef={searchRef}
      placeholder={inCatalog ? `Buscar en ${KINDS.find((k) => k.v === route.kind)!.l}` : "Buscar o pegar un magnet"}
      categories={inCatalog ? undefined : CATEGORIES} category={category} onCategory={pickCategory} />
  );

  return (
    <div className={"shell" + (home ? " is-home" : "")}>
      <Toaster position={wide ? "bottom-center" : "top-center"} theme="light" offset={{ top: 16, bottom: 20 }} options={{ fill: "#1D1B27", roundness: 20 }} />
      {home ? <div className="dama" aria-hidden="true"><img src="/dama.webp" alt="" /></div> : <div className="glows" aria-hidden="true" />}

      <header className="topbar"><div className="topbar-in">
        <h1 className="brand">
          <a href="/" aria-label="torlink, inicio" onClick={(e) => { if (!plainClick(e)) return; e.preventDefault(); goHome(); }}>
            <img src="/logo.png" alt="" width="28" height="28" /><span>torlink</span>
          </a>
        </h1>
        {home ? (
          <Button className="open-downloads" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
            Descargas <span className="count count-on">{active.length + seeds.length}</span>
          </Button>
        ) : <>{modes}{search}</>}
        <form className="logout" method="post" action="/api/logout"><Button type="submit" variant="ghost">Salir</Button></form>
      </div></header>

      <div className="layout">
        <main className="main">
          {opened.current && <Catalog hidden={!inCatalog} q={catalogQuery} route={route} go={go} adding={adding} onAdd={add} />}

          {home && (
            <div className="home">
              {modes}
              <h2 className="display">¿Qué quieres bajar?</h2>
              {search}
              <div className="chips" role="group" aria-label="Listas">
                {VIEWS.map((x) => <button key={x.v} type="button" className="chip-btn" onClick={() => travel(() => { setSearching(true); setView(x.v); })}>{x.l}</button>)}
              </div>
            </div>
          )}

          {!home && (
            <div hidden={inCatalog}>
              <div className="chips only-narrow category-chips" role="group" aria-label="Categoría">
                {CATEGORIES.map((c) => (
                  <button key={c.v} type="button" className={"chip-btn" + (c.v === category ? " on" : "")} aria-pressed={c.v === category} onClick={() => { if (c.v !== category) pickCategory(c.v); }}>{c.l}</button>
                ))}
              </div>
              {view !== null && (
                <div className="tabs" role="group" aria-label="Lista">
                  {VIEWS.map((x) => (
                    <button key={x.v} type="button" className={x.v === view ? "on" : ""} aria-pressed={x.v === view} onClick={() => setView(x.v)}>{x.l}</button>
                  ))}
                </div>
              )}

              {results === null ? <p className="muted">{view ? "Cargando…" : "Buscando…"}</p> : (
                <div className={"stack" + (searching ? " stale" : "")} aria-busy={searching}>
                  <div className="toolbar">
                    <div className="seg" role="group" aria-label="Ordenar por">
                      {SORTS.map((s) => (
                        <button key={s.key} type="button" className={s.key === sortKey ? "on" : ""} onClick={() => flipSort(s.key)}
                          aria-pressed={s.key === sortKey}>
                          {s.label}{s.key === sortKey ? (dir === "desc" ? " ↓" : " ↑") : ""}
                        </button>
                      ))}
                    </div>
                    <input className="filter" type="text" value={filter} onChange={(e) => setFilter(e.target.value)}
                      placeholder="Filtrar resultados…" aria-label="Filtrar resultados" />
                  </div>
                  <div className="chips" role="group" aria-label="Filtros">
                    <Button variant={hideDead ? "tonal" : "secondary"} aria-pressed={hideDead} onClick={() => setHideDead(!hideDead)}>Ocultar sin seeds</Button>
                    {sources.length > 1 && sources.map(([id, n]) => (
                      <button key={id} type="button" className={"chip-btn" + (sourceOff.has(id) ? " off" : "")} aria-pressed={!sourceOff.has(id)}
                        onClick={() => setSourceOff((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; })}>
                        {sourceLabel(id)} {n}
                      </button>
                    ))}
                  </div>
                  <p className="muted">
                    {listing === "browse" ? `${viewLabel} en ${categoryLabel}: ` : `Resultados para «${lastQuery}»: `}
                    {shown.length} de {results.length}
                    {hiddenDead > 0 && `, ${hiddenDead} sin seeds ocultos`}
                  </p>
                  {shown.length === 0 ? (
                    <p className="muted">Sin resultados. Prueba con otra búsqueda o quita los filtros.</p>
                  ) : (
                    <ul className="results">
                      {shown.map((r) => (
                        <ResultRow key={r.infoHash + r.source} r={r} busy={adding.has(r.infoHash)} onAdd={(x) => add(x.magnet, x.name, x.infoHash)} />
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </main>

        <Drawer active={active} seeds={seeds} pending={pending} onControl={control} onDelete={del} onUndo={undo}
          open={sheet} onToggle={() => setSheet(!sheet)} error={offline} />
      </div>
      {sheet && <div className="scrim" onClick={() => setSheet(false)} />}
    </div>
  );
}
