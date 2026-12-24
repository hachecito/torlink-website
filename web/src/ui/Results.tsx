import { healthUnknown, sourceLabel, type Result } from "./api";
import { fmtBytes, fmtDate } from "./format";
import { Button } from "./Button";

const seedsLabel = (n: number) => `${n} ${n === 1 ? "seed" : "seeds"}`;

type RowProps = { r: Result; onAdd: (r: Result) => void; busy: boolean; tags?: string[]; notes?: string[]; warning?: string; only?: { label: string; name: string; add: () => void } };

export function ResultRow({ r, onAdd, busy, tags = [], notes = [], warning, only }: RowProps) {
  const unknown = healthUnknown(r);
  return (
    <li className="result">
      <div className="result-main">
        <div className="name">{r.name}</div>
        <div className="meta">
          {tags.map((t) => <span key={t} className="tag tag-strong">{t}</span>)}
          <span className="tag">{sourceLabel(r.source)}</span>
          <span>{r.sizeBytes > 0 ? fmtBytes(r.sizeBytes) : "Tamaño desconocido"}</span>
          {unknown ? (
            <span title="Esta fuente no publica datos de seeds">Seeds desconocidos</span>
          ) : (
            <span className={r.seeders > 0 ? "seeds" : "seeds dead"}>{seedsLabel(r.seeders)}</span>
          )}
          {fmtDate(r.added) && <span>{fmtDate(r.added)}</span>}
          {notes.length > 0 && <span>{notes.join(", ")}</span>}
        </div>
        {only && <div className="inside">{only.name}</div>}
        {warning && <p className="row-warning">{warning}</p>}
      </div>
      <div className="result-actions">
        {/* A magnet link is not a file: the browser hands it to the torrent program installed on this computer. */}
        {/^magnet:\?/i.test(r.magnet) && (
          <a className="btn btn-secondary" href={r.magnet} title="Se abre en tu programa de torrents (qBittorrent, Transmission…) y se descarga directo a este ordenador, sin pasar por el servidor">
            En mi PC
          </a>
        )}
        <Button variant={only ? "secondary" : "tonal"} disabled={busy} onClick={() => onAdd(r)} title="Se descarga en el servidor; luego lo bajas a tu ordenador desde aquí">{only ? "Todo" : "Descargar"}</Button>
        {only && <Button variant="tonal" disabled={busy} onClick={only.add} title="Se descarga en el servidor solo ese archivo, no el resto del torrent">{only.label}</Button>}
      </div>
    </li>
  );
}
