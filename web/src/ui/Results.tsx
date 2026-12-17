import { healthUnknown, sourceLabel, type Result } from "./api";
import { fmtBytes, fmtDate } from "./format";
import { Button } from "./Button";

const seedsLabel = (n: number) => `${n} ${n === 1 ? "seed" : "seeds"}`;

export function ResultRow({ r, onAdd, busy }: { r: Result; onAdd: (r: Result) => void; busy: boolean }) {
  const unknown = healthUnknown(r);
  return (
    <li className="result">
      <div className="result-main">
        <div className="name">{r.name}</div>
        <div className="meta">
          <span className="tag">{sourceLabel(r.source)}</span>
          <span>{r.sizeBytes > 0 ? fmtBytes(r.sizeBytes) : "Tamaño desconocido"}</span>
          {unknown ? (
            <span title="Esta fuente no publica datos de seeds">Seeds desconocidos</span>
          ) : (
            <span className={r.seeders > 0 ? "seeds" : "seeds dead"}>{seedsLabel(r.seeders)}</span>
          )}
          {fmtDate(r.added) && <span>{fmtDate(r.added)}</span>}
        </div>
      </div>
      <Button variant="tonal" disabled={busy} onClick={() => onAdd(r)}>Descargar</Button>
    </li>
  );
}
