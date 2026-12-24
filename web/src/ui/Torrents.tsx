import { useEffect, useMemo, useState } from "react";
import { torrentsApi, type CatalogTorrent, type Kind, type PackFile } from "./api";
import { Button } from "./Button";
import { Icon } from "./Icons";
import { ResultRow } from "./Results";

const QUALITIES: { v: CatalogTorrent["quality"] | ""; l: string }[] = [
  { v: "", l: "Todas" }, { v: "4k", l: "4K" }, { v: "1080p", l: "1080p" }, { v: "720p", l: "720p" }, { v: "other", l: "Otras" },
];
const dead = (t: CatalogTorrent) => t.healthKnown && t.seeders === 0;
const none: CatalogTorrent[] = [];
// Only the first few languages fit in a row: the one asked for leads, then the Spanish ones.
const langsFirst = (t: CatalogTorrent, lang: string) => {
  const rank = (l: string) => [lang, "Español", "Latino"].indexOf(l) >>> 0;
  return [...t.langs].sort((a, b) => rank(a) - rank(b));
};

type Props = {
  kind: Kind;
  video: string;
  episodic: boolean;
  adding: Set<string>;
  onAdd: (magnet: string, name: string, key: string, file?: PackFile) => void;
};

// The torrents of one movie or episode. It stays mounted from one episode to the
// next, so quality and language only have to be picked once.
export function Torrents({ kind, video, episodic, adding, onAdd }: Props) {
  const [found, setFound] = useState<{ video: string; torrents: CatalogTorrent[] } | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [quality, setQuality] = useState<CatalogTorrent["quality"] | "">("");
  const [lang, setLang] = useState(() => localStorage.getItem("torlink-lang") ?? "");
  const [hideDead, setHideDead] = useState(true);
  const [bySize, setBySize] = useState(false);
  const [packs, setPacks] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    torrentsApi(kind, video, ctl.signal).then(
      (d) => setFound({ video, torrents: d.torrents }),
      (e) => { if ((e as Error).name !== "AbortError") setError(e instanceof Error ? e.message : "error desconocido"); },
    );
    return () => ctl.abort();
  }, [kind, video, tries]);

  const ready = found?.video === video;
  const all = ready ? found.torrents : none;
  const langs = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of all) for (const l of t.langs) n.set(l, (n.get(l) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [all]);

  const matching = useMemo(
    () => all.filter((t) => (!quality || t.quality === quality) && (!lang || t.langs.includes(lang))),
    [all, quality, lang],
  );
  const visible = hideDead ? matching.filter((t) => !dead(t)) : matching;
  const inTab = (t: CatalogTorrent) => !episodic || t.multi === packs;
  const shown = visible.filter(inTab).sort((a, b) => (bySize ? b.sizeBytes - a.sizeBytes : b.seeders - a.seeders));
  const hidden = matching.filter(inTab).length - shown.length;
  const otherTab = visible.length - shown.length;

  const pickLang = (l: string) => {
    setLang(l);
    localStorage.setItem("torlink-lang", l); // the same choice for the next title
  };

  if (error) return <p className="muted">{error}. <button type="button" className="link" onClick={() => setTries(tries + 1)}>Reintentar</button></p>;
  if (!ready) return <p className="muted">Buscando torrents…</p>;
  if (all.length === 0) return <p className="muted">Torrentio todavía no tiene torrents de {episodic ? "este capítulo" : "este título"}.</p>;

  return (
    <div className="stack">
      {episodic && (
        <div className="seg pack-switch" role="group" aria-label="Qué descargar">
          <button type="button" className={packs ? "" : "on"} aria-pressed={!packs} onClick={() => setPacks(false)}>
            Capítulos sueltos <span className="muted">{visible.filter((t) => !t.multi).length}</span>
          </button>
          <button type="button" className={packs ? "on" : ""} aria-pressed={packs} onClick={() => setPacks(true)}>
            Dentro de un pack <span className="muted">{visible.filter((t) => t.multi).length}</span>
          </button>
        </div>
      )}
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
        <Button variant={hideDead ? "tonal" : "secondary"} aria-pressed={hideDead} onClick={() => setHideDead(!hideDead)}>Ocultar sin seeds</Button>
      </div>

      {episodic && packs && shown.length > 0 && (
        <p className="row-warning"><Icon name="warning" size={16} />El tamaño que ves es el del capítulo; el pack entero ocupa más. «En mi PC» abre siempre el pack entero.</p>
      )}
      <p className="muted">
        Torrentio: {shown.length} de {all.length}{hidden > 0 && `, ${hidden} sin seeds ocultos`}
      </p>

      {shown.length > 0 ? (
        <ul className="results">
          {shown.map((t) => (
            <ResultRow key={t.infoHash} r={t} busy={adding.has(t.infoHash)} onAdd={(x) => onAdd(x.magnet, x.name, x.infoHash)}
              only={t.multi && t.file ? { label: episodic ? "Solo el capítulo" : "Solo la película", name: t.file.name, add: () => onAdd(t.magnet, t.name, t.infoHash, t.file) } : undefined}
              tags={t.tags} notes={langsFirst(t, lang)}
              warning={!episodic && t.multi ? "Trae más archivos. El tamaño es el de la película." : undefined} />
          ))}
        </ul>
      ) : (
        <p className="muted">
          Nada con estos filtros{lang && ` en ${lang}`}.{" "}
          {otherTab > 0 && <button type="button" className="link" onClick={() => setPacks(!packs)}>Ver {otherTab} en {packs ? "capítulos sueltos" : "packs"}</button>}
          {otherTab > 0 && (hidden > 0 || quality || lang) && ", "}
          {hidden > 0 && <button type="button" className="link" onClick={() => setHideDead(false)}>mostrar {hidden} sin seeds</button>}
          {hidden > 0 && (quality || lang) && ", "}
          {(quality || lang) && <button type="button" className="link" onClick={() => { setQuality(""); pickLang(""); }}>quitar calidad e idioma</button>}
        </p>
      )}
    </div>
  );
}
