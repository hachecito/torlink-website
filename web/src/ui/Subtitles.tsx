import { useEffect, useState } from "react";
import { subtitlePath, subtitlesApi, type Kind, type Subtitle } from "./api";
import { Icon } from "./Icons";
import { Select } from "./Select";

export function Subtitles({ kind, video }: { kind: Kind; video: string }) {
  const [found, setFound] = useState<{ video: string; subtitles: Subtitle[] } | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [lang, setLang] = useState(() => localStorage.getItem("torlink-sub-lang") ?? "Español");

  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    subtitlesApi(kind, video, ctl.signal).then(
      (d) => setFound({ video, subtitles: d.subtitles }),
      (e) => { if ((e as Error).name !== "AbortError") setError(e instanceof Error ? e.message : "error desconocido"); },
    );
    return () => ctl.abort();
  }, [kind, video, tries]);

  const what = kind === "movie" ? "este título" : "este capítulo";
  if (error) return <p className="muted">{error}. <button type="button" className="link" onClick={() => setTries(tries + 1)}>Reintentar</button></p>;
  if (found?.video !== video) return <p className="muted">Buscando subtítulos…</p>;
  const all = found.subtitles;
  if (all.length === 0) return <p className="muted">OpenSubtitles no tiene subtítulos de {what}.</p>;

  const count = new Map<string, number>();
  for (const s of all) count.set(s.lang, (count.get(s.lang) ?? 0) + 1);
  // Spanish first, then the languages with more to choose from.
  const rank = (l: string) => ["Español", "Español latino"].indexOf(l) >>> 0;
  const langs = [...count].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]);
  const shown = lang ? all.filter((s) => s.lang === lang) : all;
  const pick = (l: string) => {
    setLang(l);
    localStorage.setItem("torlink-sub-lang", l); // the same choice for the next title
  };

  return (
    <div className="stack">
      <div className="toolbar">
        <Select label="Idioma de los subtítulos" value={lang} onPick={pick} options={[
          { v: "", l: "Cualquier idioma" },
          ...(lang && !count.has(lang) ? [{ v: lang, l: `${lang} (0)` }] : []),
          ...langs.map(([l, n]) => ({ v: l, l: `${l} (${n})` })),
        ]} />
      </div>
      <p className="muted">OpenSubtitles: {shown.length} de {all.length}. Elige el que más se parezca al nombre de tu torrent: es más probable que vaya sincronizado.</p>
      {shown.length > 0 ? (
        <ul className="results">
          {shown.map((s) => (
            <li key={s.file} className="result">
              <div className="result-main">
                <div className="name">{s.name}</div>
                <div className="meta">
                  <span className="tag">{s.lang}</span>
                  {s.format && <span className="tag">{s.format}</span>}
                  {s.fps && <span>{s.fps}</span>}
                </div>
              </div>
              <div className="result-actions">
                <a className="btn btn-tonal" href={subtitlePath(s)} download title="Se guarda en este ordenador, en formato .srt"><Icon name="download" />Descargar</a>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No hay subtítulos en {lang} de {what}. <button type="button" className="link" onClick={() => pick("")}>Ver todos los idiomas</button></p>
      )}
    </div>
  );
}
