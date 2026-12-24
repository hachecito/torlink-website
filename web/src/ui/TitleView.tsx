import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { titleApi, type Episode, type PackFile, type Title, type TitleDetail } from "./api";
import { Button } from "./Button";
import { Icon } from "./Icons";
import { Select } from "./Select";
import { plainClick, routeUrl, type Route } from "./route";
import { Subtitles } from "./Subtitles";
import { Torrents } from "./Torrents";

const msg = (e: unknown) => (e instanceof Error ? e.message : "error desconocido");
const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
};
// Untitled episodes come as "Episode 7", which only repeats the number.
const named = (e: Episode) => (/^episode \d+$/i.test(e.name) ? "" : e.name);
const unaired = (e: Episode) => Date.parse(e.released) > Date.now();

export function Poster({ title }: { title: Pick<Title, "name" | "poster"> }) {
  const [broken, setBroken] = useState(false);
  if (!title.poster || broken) return <span className="poster poster-none">{title.name}</span>;
  return <img className="poster" src={title.poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}

// Seasons, with the endless ones (One Piece has 1400 episodes in one) cut in hundreds.
const PART = 100;
type Group = { key: string; label: string; episodes: Episode[] };
function groupsOf(episodes: Episode[]): Group[] {
  const seasons = new Map<number, Episode[]>();
  for (const e of episodes) seasons.set(e.season, [...(seasons.get(e.season) ?? []), e]);
  return [...seasons].flatMap(([n, list]) => {
    const name = n === 0 ? "Especiales" : `Temporada ${n}`;
    if (list.length <= PART) return [{ key: `${n}`, label: name, episodes: list }];
    return Array.from({ length: Math.ceil(list.length / PART) }, (_, i) => {
      const part = list.slice(i * PART, (i + 1) * PART);
      const range = `capítulos ${part[0]!.number} a ${part.at(-1)!.number}`;
      return { key: `${n}.${i}`, label: seasons.size > 1 ? `${name}, ${range}` : range[0]!.toUpperCase() + range.slice(1), episodes: part };
    });
  });
}

type Props = {
  route: Route;
  go: (r: Route) => void;
  adding: Set<string>;
  onAdd: (magnet: string, name: string, key: string, file?: PackFile) => void;
};

export function TitleView({ route, go, adding, onAdd }: Props) {
  const { kind, ep } = route;
  const id = route.id!;
  const [title, setTitle] = useState<TitleDetail | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [full, setFull] = useState(false);
  const [noBanner, setNoBanner] = useState(false);
  const [noLogo, setNoLogo] = useState(false);
  const [subs, setSubs] = useState(false);
  const [groupKey, setGroupKey] = useState<string | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    titleApi(kind, id, ctl.signal).then((d) => setTitle(d.title), (e) => { if ((e as Error).name !== "AbortError") setError(msg(e)); });
    return () => ctl.abort();
  }, [kind, id, tries]);

  useLayoutEffect(() => { window.scrollTo({ top: 0 }); }, [ep]);

  const episodes = title?.episodes ?? [];
  const groups = useMemo(() => groupsOf(episodes), [episodes]);
  const at = episodes.findIndex((e) => e.id === ep);
  const episode = at < 0 ? null : episodes[at]!;
  const group = groups.find((g) => (groupKey ? g.key === groupKey : ep && g.episodes.some((e) => e.id === ep))) ?? groups[0];
  // One video: a movie. Its torrents do not need the details, so they are asked for at once.
  const video = kind === "movie" ? id : ep ?? (title && episodes.length === 0 ? id : null);
  const banner = !!title?.background && !noBanner;
  // The logo already says the name; without one, the poster and the name in text.
  const logo = !!title?.logo && !noLogo;
  const toEpisode = (e: Episode): Route => ({ ...route, ep: e.id });
  const open = (e: Episode) => {
    setGroupKey(groups.find((g) => g.episodes.includes(e))?.key ?? null);
    go(toEpisode(e));
  };

  return (
    <article className="stack">
      {banner && (
        <div className="banner" aria-hidden="true">
          <img src={title!.background} alt="" referrerPolicy="no-referrer" onLoad={(e) => e.currentTarget.classList.add("in")} onError={() => setNoBanner(true)} />
        </div>
      )}
      <Button variant="ghost" className="back" onClick={() => go({ ...route, id: ep ? id : null, ep: null })}>
        <Icon name="back" />{ep ? "Todos los capítulos" : "Volver al catálogo"}
      </Button>

      {!title && !error && <p className="muted">Cargando la ficha…</p>}
      {error && <p className="muted">No se pudo cargar la ficha: {error}. <button type="button" className="link" onClick={() => setTries(tries + 1)}>Reintentar</button></p>}

      {title && (
        <div className={"title-head" + (logo ? "" : " with-poster")}>
          {!logo && <Poster title={title} />}
          <div className="title-info">
            <h2>{logo ? <img className="title-logo" src={title.logo} alt={title.name} referrerPolicy="no-referrer" onError={() => setNoLogo(true)} /> : title.name}</h2>
            {ep ? (
              <>
                <p className="episode-title">{episode ? `${episode.season === 0 ? "Especial" : kind === "series" ? `Temporada ${episode.season}, capítulo` : "Capítulo"} ${episode.number}${named(episode) && `: ${named(episode)}`}` : "Capítulo"}</p>
                {episode && (
                  <div className="actions">
                    <Button disabled={at === 0} onClick={() => open(episodes[at - 1]!)}>Anterior</Button>
                    <Button disabled={at === episodes.length - 1} onClick={() => open(episodes[at + 1]!)}>Siguiente</Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="rated muted">
                  {title.year && <span>{title.year}</span>}
                  {title.runtime && <span>{title.runtime}</span>}
                  {title.rating && <span className="rated"><Icon name="star" size={16} />{title.rating}</span>}
                </p>
                {title.genres.length > 0 && <p className="genres">{title.genres.slice(0, 5).map((g) => <span key={g} className="tag">{g}</span>)}</p>}
                {title.description && <p className={"title-text" + (full ? "" : " clamp")}>{title.description}</p>}
                {title.description.length > 300 && (
                  <button type="button" className="link" aria-expanded={full} onClick={() => setFull(!full)}>{full ? "Leer menos" : "Leer más"}</button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {!ep && group && (
        <>
          <div className="toolbar">
            {groups.length > 1 ? (
              <Select label="Temporada" options={groups.map((g) => ({ v: g.key, l: g.label }))} value={group.key} onPick={setGroupKey} />
            ) : <h3>{group.label}</h3>}
            <span className="muted small by">{group.episodes.length} capítulos</span>
          </div>
          <ul className="results episodes">
            {group.episodes.map((e) => (
              <li key={e.id}>
                <a className={"episode" + (unaired(e) ? " unaired" : "")} href={routeUrl(toEpisode(e))}
                  onClick={(ev) => { if (!plainClick(ev)) return; ev.preventDefault(); open(e); }}>
                  <span className="episode-n">{e.number}</span>
                  <span className="episode-name">{named(e) || `Capítulo ${e.number}`}</span>
                  <span className="muted small">{unaired(e) ? `Se estrena el ${day(e.released)}` : day(e.released)}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      {video && (
        <>
          <div className="tabs" role="group" aria-label="Qué buscar">
            <button type="button" className={subs ? "" : "on"} aria-pressed={!subs} onClick={() => setSubs(false)}>Torrents</button>
            <button type="button" className={subs ? "on" : ""} aria-pressed={subs} onClick={() => setSubs(true)}>Subtítulos</button>
          </div>
          {/* The torrents stay in place, so coming back keeps their filters. */}
          <div hidden={subs}><Torrents kind={kind} video={video} episodic={ep !== null} adding={adding} onAdd={onAdd} /></div>
          {subs && <Subtitles kind={kind} video={video} />}
        </>
      )}
    </article>
  );
}
