import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { catalogApi, type CatalogList, type Kind, type PackFile, type Period, type Title } from "./api";
import { Button } from "./Button";
import { Icon } from "./Icons";
import { Poster, TitleView } from "./TitleView";
import { plainClick, routeUrl, type Route } from "./route";

export const KINDS: { v: Kind; l: string; none: string }[] = [
  { v: "movie", l: "Películas", none: "Ninguna película" },
  { v: "series", l: "Series", none: "Ninguna serie" },
  { v: "anime", l: "Anime", none: "Ningún anime" },
];
const LISTS: { v: CatalogList; l: string }[] = [{ v: "popular", l: "Populares" }, { v: "seeded", l: "Más sembrados" }];
const PERIODS: { v: Period; l: string }[] = [
  { v: "yesterday", l: "Ayer" }, { v: "week", l: "Esta semana" }, { v: "lastweek", l: "Semana pasada" },
  { v: "month", l: "Este mes" }, { v: "lastmonth", l: "Mes pasado" },
];
const msg = (e: unknown) => (e instanceof Error ? e.message : "error desconocido");

type Props = {
  hidden: boolean;
  q: string;
  route: Route;
  go: (r: Route) => void;
  adding: Set<string>;
  onAdd: (magnet: string, name: string, key: string, file?: PackFile) => void;
};

export function Catalog({ hidden, q, route, go, adding, onAdd }: Props) {
  const { id } = route;
  // Leaving for the torrents side forgets the kind in the address; keep showing the last one.
  const last = useRef(route.kind);
  if (!hidden) last.current = route.kind;
  const kind = last.current;

  const [which, setWhich] = useState<CatalogList>("popular");
  const [period, setPeriod] = useState<Period>("yesterday");
  const [titles, setTitles] = useState<Title[]>([]);
  const [skip, setSkip] = useState(0);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const scroll = useRef(0);

  const load = useCallback(async (from: number) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setState("loading");
    if (from === 0) { setTitles([]); setSkip(0); }
    try {
      const { titles: page } = await catalogApi({ kind, q, list: which, period, skip: from }, ctl.signal);
      setTitles((old) => {
        const had = new Set(from === 0 ? [] : old.map((m) => m.id));
        return [...(from === 0 ? [] : old), ...page.filter((m) => !had.has(m.id))];
      });
      setSkip(from + page.length);
      setMore(!q && page.length > 0);
      setState("ready");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(msg(e));
      setState("failed");
    }
  }, [kind, q, which, period]);

  useEffect(() => {
    void load(0);
    return () => abort.current?.abort();
  }, [load]);

  // The grid stays mounted behind a title, so going back lands where it was.
  useLayoutEffect(() => {
    if (!hidden) window.scrollTo({ top: id ? 0 : scroll.current });
  }, [id, hidden]);

  const by = useMemo(() => (which === "seeded" && !q ? "Torrent Catalogs" : kind === "anime" ? "Kitsu" : "Cinemeta"), [which, q, kind]);
  const pickKind = (k: Kind) => { scroll.current = 0; go({ mode: "catalog", kind: k, id: null, ep: null }); };

  return (
    <div hidden={hidden}>
      {id && <TitleView key={id} route={route} go={go} adding={adding} onAdd={onAdd} />}

      <div hidden={id !== null}>
        <div className="tabs" role="group" aria-label="Tipo">
          {KINDS.map((k) => (
            <button key={k.v} type="button" className={k.v === kind ? "on" : ""} aria-pressed={k.v === kind} onClick={() => pickKind(k.v)}>{k.l}</button>
          ))}
        </div>

        <div className="toolbar">
          {q ? (
            <h2 className="results-for">Resultados para «{q}»</h2>
          ) : (
            <>
              <div className="seg" role="group" aria-label="Lista">
                {LISTS.map((x) => (
                  <button key={x.v} type="button" className={x.v === which ? "on" : ""} aria-pressed={x.v === which} onClick={() => setWhich(x.v)}>{x.l}</button>
                ))}
              </div>
              {which === "seeded" && (
                <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periodo">
                  {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
                </select>
              )}
            </>
          )}
          <span className="muted small by">De {by}</span>
        </div>

        <ul className="posters" aria-busy={state === "loading"}>
          {titles.map((m) => {
            const to: Route = { mode: "catalog", kind, id: m.id, ep: null };
            return (
              <li key={m.id}>
                <a className="poster-card" href={routeUrl(to)} title={m.name}
                  onClick={(e) => { if (!plainClick(e)) return; e.preventDefault(); scroll.current = window.scrollY; go(to); }}>
                  <Poster title={m} />
                  <span className="poster-name">{m.name}</span>
                  <span className="muted small rated">{m.year}{m.rating && <><Icon name="star" size={14} />{m.rating}</>}</span>
                </a>
              </li>
            );
          })}
          {state === "loading" && Array.from({ length: titles.length ? 5 : 15 }, (_, i) => <li key={`s${i}`} aria-hidden="true"><div className="poster skeleton" /></li>)}
        </ul>

        {state === "failed" && (
          <p className="muted">No se pudo cargar la lista: {error}. <button type="button" className="link" onClick={() => void load(skip)}>Reintentar</button></p>
        )}
        {state === "ready" && titles.length === 0 && (
          <p className="muted">{q
            ? `${KINDS.find((k) => k.v === kind)!.none} con ese título. Prueba en otra pestaña, con el título original o en Torrents.`
            : "Esta lista está vacía ahora mismo. Prueba con otro periodo."}</p>
        )}
        {state === "ready" && more && titles.length > 0 && (
          <div className="more"><Button onClick={() => void load(skip)}>Cargar más</Button></div>
        )}
      </div>
    </div>
  );
}
