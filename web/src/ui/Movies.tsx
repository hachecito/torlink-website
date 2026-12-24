import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { movieApi, moviesApi, type Movie, type MovieDoc, type MovieList, type MovieTorrent, type Period } from "./api";
import { Button } from "./Button";
import { ResultRow } from "./Results";
import { plainClick, routeUrl, type Route } from "./route";

const LISTS: { v: MovieList; l: string; by: string }[] = [
  { v: "popular", l: "Populares", by: "Cinemeta" },
  { v: "seeded", l: "Más sembradas", by: "Torrent Catalogs" },
];
const PERIODS: { v: Period; l: string }[] = [
  { v: "yesterday", l: "Ayer" }, { v: "week", l: "Esta semana" }, { v: "lastweek", l: "Semana pasada" },
  { v: "month", l: "Este mes" }, { v: "lastmonth", l: "Mes pasado" },
];
const QUALITIES: { v: MovieTorrent["quality"] | ""; l: string }[] = [
  { v: "", l: "Todas" }, { v: "4k", l: "4K" }, { v: "1080p", l: "1080p" }, { v: "720p", l: "720p" }, { v: "other", l: "Otras" },
];
const msg = (e: unknown) => (e instanceof Error ? e.message : "error desconocido");
const isAbort = (e: unknown) => (e as Error)?.name === "AbortError";

type Props = {
  hidden: boolean;
  q: string;
  id: string | null;
  go: (r: Route) => void;
  adding: Set<string>;
  onAdd: (magnet: string, name: string, key: string) => void;
};

export function Movies({ hidden, q, id, go, adding, onAdd }: Props) {
  const [which, setWhich] = useState<MovieList>("popular");
  const [period, setPeriod] = useState<Period>("yesterday");
  const [movies, setMovies] = useState<Movie[]>([]);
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
    if (from === 0) setMovies([]);
    try {
      const { movies: page } = await moviesApi({ q, list: which, period, skip: from }, ctl.signal);
      setMovies((old) => {
        const had = new Set(from === 0 ? [] : old.map((m) => m.id));
        return [...(from === 0 ? [] : old), ...page.filter((m) => !had.has(m.id))];
      });
      setSkip(from + page.length);
      setMore(!q && page.length > 0);
      setState("ready");
    } catch (e) {
      if (isAbort(e)) return;
      setError(msg(e));
      setState("failed");
    }
  }, [q, which, period]);

  useEffect(() => {
    void load(0);
    return () => abort.current?.abort();
  }, [load]);

  // The grid stays mounted behind a movie, so going back lands where it was.
  useLayoutEffect(() => {
    if (!hidden) window.scrollTo({ top: id ? 0 : scroll.current });
  }, [id, hidden]);

  const by = LISTS.find((x) => x.v === which)!.by;

  return (
    <div hidden={hidden}>
      {id && <MovieView key={id} id={id} go={go} adding={adding} onAdd={onAdd} />}

      <div hidden={id !== null}>
        {q ? (
          <h2 className="movies-title">Películas para «{q}»</h2>
        ) : (
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Lista de películas">
              {LISTS.map((x) => (
                <button key={x.v} type="button" className={x.v === which ? "on" : ""} aria-pressed={x.v === which} onClick={() => setWhich(x.v)}>
                  {x.l}
                </button>
              ))}
            </div>
            {which === "seeded" && (
              <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periodo">
                {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
              </select>
            )}
            <span className="muted small by">Lista de {by}</span>
          </div>
        )}

        <ul className="posters" aria-busy={state === "loading"}>
          {movies.map((m) => (
            <li key={m.id}>
              <a className="poster-card" href={routeUrl({ mode: "movies", id: m.id })}
                onClick={(e) => { if (!plainClick(e)) return; e.preventDefault(); scroll.current = window.scrollY; go({ mode: "movies", id: m.id }); }}>
                <Poster movie={m} />
                <span className="poster-name">{m.name}</span>
                <span className="muted small">{[m.year, m.rating && `★ ${m.rating}`].filter(Boolean).join("  ")}</span>
              </a>
            </li>
          ))}
          {state === "loading" && Array.from({ length: movies.length ? 5 : 15 }, (_, i) => <li key={`s${i}`} aria-hidden="true"><div className="poster skeleton" /></li>)}
        </ul>

        {state === "failed" && (
          <p className="muted">No se pudo cargar la lista: {error}. <button type="button" className="link" onClick={() => void load(skip)}>Reintentar</button></p>
        )}
        {state === "ready" && movies.length === 0 && (
          <p className="muted">{q ? "Ninguna película con ese título. Prueba con el título original o cambia a Torrents." : "Esta lista está vacía ahora mismo. Prueba con otro periodo."}</p>
        )}
        {state === "ready" && more && movies.length > 0 && (
          <div className="more"><Button onClick={() => void load(skip)}>Cargar más</Button></div>
        )}
      </div>
    </div>
  );
}

function Poster({ movie }: { movie: Pick<Movie, "name" | "poster"> }) {
  const [broken, setBroken] = useState(false);
  if (!movie.poster || broken) return <span className="poster poster-none">{movie.name}</span>;
  return <img className="poster" src={movie.poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}

function MovieView({ id, go, adding, onAdd }: Pick<Props, "go" | "adding" | "onAdd"> & { id: string }) {
  const [doc, setDoc] = useState<MovieDoc | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [quality, setQuality] = useState<MovieTorrent["quality"] | "">("");
  const [lang, setLang] = useState(() => localStorage.getItem("torlink-lang") ?? "");
  const [hideDead, setHideDead] = useState(true);
  const [bySize, setBySize] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    movieApi(id, ctl.signal).then(setDoc, (e) => { if (!isAbort(e)) setError(msg(e)); });
    return () => ctl.abort();
  }, [id, tries]);

  const all = doc?.torrents ?? [];
  const langs = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of all) for (const l of t.langs) n.set(l, (n.get(l) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [all]);

  const { shown, dead } = useMemo(() => {
    const base = all.filter((t) => (!quality || t.quality === quality) && (!lang || t.langs.includes(lang)));
    const alive = hideDead ? base.filter((t) => !t.healthKnown || t.seeders > 0) : base;
    return {
      dead: base.length - alive.length,
      shown: [...alive].sort((a, b) => (bySize ? b.sizeBytes - a.sizeBytes : b.seeders - a.seeders)),
    };
  }, [all, quality, lang, hideDead, bySize]);

  const pickLang = (l: string) => {
    setLang(l);
    localStorage.setItem("torlink-lang", l); // the same choice for the next movie
  };

  const m = doc?.movie;
  return (
    <article>
      <Button variant="ghost" className="back" onClick={() => go({ mode: "movies", id: null })}>← Volver al catálogo</Button>

      {!doc && !error && <p className="muted">Buscando la película y sus torrents…</p>}
      {error && <p className="muted">No se pudo cargar la película: {error}. <button type="button" className="link" onClick={() => setTries(tries + 1)}>Reintentar</button></p>}

      {m && (
        <div className="movie">
          <Poster movie={m} />
          <div>
            <h2 className="hero-title">{m.name}</h2>
            <p className="meta">
              {m.year && <span>{m.year}</span>}
              {m.runtime && <span>{m.runtime}</span>}
              {m.rating && <span>★ {m.rating} en IMDb</span>}
              {m.genres.length > 0 && <span>{m.genres.join(", ")}</span>}
            </p>
            {m.description && <p className="movie-text">{m.description}</p>}
          </div>
        </div>
      )}

      {doc && doc.torrents === null && (
        <p className="muted">Torrentio no responde. <button type="button" className="link" onClick={() => setTries(tries + 1)}>Reintentar</button></p>
      )}
      {doc && doc.torrents !== null && all.length === 0 && <p className="muted">Torrentio no tiene torrents de esta película todavía.</p>}

      {all.length > 0 && (
        <>
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Calidad">
              {QUALITIES.map((x) => (
                <button key={x.v} type="button" className={x.v === quality ? "on" : ""} aria-pressed={x.v === quality} onClick={() => setQuality(x.v)}>{x.l}</button>
              ))}
            </div>
            <select value={lang} onChange={(e) => pickLang(e.target.value)} aria-label="Idioma">
              <option value="">Cualquier idioma</option>
              {lang && !langs.some(([l]) => l === lang) && <option value={lang}>{lang} (0)</option>}
              {langs.map(([l, n]) => <option key={l} value={l}>{l} ({n})</option>)}
            </select>
            <select value={bySize ? "size" : "seeds"} onChange={(e) => setBySize(e.target.value === "size")} aria-label="Ordenar por">
              <option value="seeds">Más seeds primero</option>
              <option value="size">Más grandes primero</option>
            </select>
            <button type="button" className={"chip-btn" + (hideDead ? " on" : "")} aria-pressed={hideDead} onClick={() => setHideDead(!hideDead)}>Ocultar sin seeds</button>
          </div>
          <p className="muted small count-line">
            Torrentio: {shown.length} de {all.length}{dead > 0 && `, ${dead} sin seeds ocultos`}
          </p>
          {shown.length === 0 ? (
            <p className="muted">
              Ningún torrent con estos filtros. <button type="button" className="link" onClick={() => { setQuality(""); pickLang(""); setHideDead(false); }}>Quitar filtros</button>
            </p>
          ) : (
            <ul className="results">
              {shown.map((t) => (
                <ResultRow key={t.infoHash} r={t} busy={adding.has(t.infoHash)} onAdd={(x) => onAdd(x.magnet, x.name, x.infoHash)}
                  tags={t.tags} notes={t.langs}
                  warning={t.multi ? "Trae más archivos: se descarga el torrent entero, que puede ocupar más de lo indicado." : undefined} />
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}
