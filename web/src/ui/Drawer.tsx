import { useState } from "react";
import { type Item, type Seed } from "./api";
import { fmtBytes } from "./format";
import { FileTree } from "./FileTree";
import { Button } from "./Button";
import { Icon } from "./Icons";
import { Progress } from "./Progress";
import { zipPath } from "./api";

const STATUS: Record<string, string> = {
  downloading: "Descargando", paused: "En pausa", failed: "Falló", queued: "En cola", seeding: "Compartiendo", stopped: "Detenido", checking: "Comprobando",
};
// What a partial download holds: its one file, or how many.
const Only = ({ files }: { files?: string[] }) =>
  files?.length ? <div className="inside">{files.length === 1 ? files[0] : `${files.length} archivos elegidos`}</div> : null;
const statusLabel = (s: string) => STATUS[s] ?? s;

type Props = {
  active: Item[];
  seeds: Seed[];
  pending: Set<string>;
  onControl: (id: string, action: string) => void;
  onDelete: (id: string, name: string) => void;
  onUndo: (id: string) => void;
  open: boolean;
  onToggle: () => void;
  error: string | null;
};

export function Drawer({ active, seeds, pending, onControl, onDelete, onUndo, open, onToggle, error }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <aside className={"drawer" + (open ? " open" : "")} aria-label="Descargas">
      <header className="drawer-head">
        <h2>Descargas</h2>
        <span className="count count-on only-narrow">{active.length + seeds.length}</span>
        <span className="muted small only-narrow drawer-sum">En curso {active.length} · Servidor {seeds.length}</span>
        {/* On a phone the whole head opens and closes the sheet. */}
        <button type="button" className="sheet-toggle only-narrow" aria-expanded={open} aria-label={open ? "Cerrar descargas" : "Abrir descargas"} onClick={onToggle} />
      </header>
      <div className="drawer-body">
      {error && <div className="notice">{error}</div>}

      <section>
        <h3>En curso <span className="count">{active.length}</span></h3>
        {active.length === 0 && <p className="muted small">Nada descargando. Busca algo y pulsa Descargar.</p>}
        {active.map((it) => {
          const pct = Math.max(0, Math.min(100, Math.round(it.progress ?? 0))); // API already reports 0-100
          const gone = pending.has(it.id);
          return (
            <div className={"item" + (gone ? " pending" : "")} key={it.id}>
              <div className="name">{it.name}</div>
              <Only files={it.only} />
              <p className="muted small">
                {[statusLabel(it.status), it.status === "downloading" && `${fmtBytes(it.speed)}/s`, it.status === "downloading" && `${it.peers} peers`, `${pct}%`, it.error].filter(Boolean).join(" · ")}
              </p>
              <Progress pct={pct} />
              <div className="actions">
                {gone ? (
                  <Button size="sm" onClick={() => onUndo(it.id)}>Deshacer</Button>
                ) : (
                  <>
                    {it.status === "paused"
                      ? <Button size="sm" onClick={() => onControl(it.id, "resume")}>Reanudar</Button>
                      : <Button size="sm" onClick={() => onControl(it.id, "pause")}>Pausar</Button>}
                    <Button size="sm" danger onClick={() => onDelete(it.id, it.name)}>Cancelar</Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section>
        <h3>En el servidor <span className="count">{seeds.length}</span></h3>
        {seeds.length === 0 && <p className="muted small">Aquí aparecen las descargas terminadas.</p>}
        {seeds.map((s) => {
          const gone = pending.has(s.id);
          const seeding = s.status === "seeding";
          return (
            <div className={"item" + (gone ? " pending" : "")} key={s.id}>
              <div className="name">{s.name}</div>
              <Only files={s.only} />
              <p className="muted small" title={s.only && "Solo está parte del torrent, así que no se comparte"}>
                {s.only ? "Descargado" : [statusLabel(s.status), `${s.peers} peers`, s.uploaded > 0 && `Subido ${fmtBytes(s.uploaded)}`].filter(Boolean).join(" · ")}
              </p>
              <div className="actions">
                {gone ? (
                  <Button size="sm" onClick={() => onUndo(s.id)}>Deshacer</Button>
                ) : (
                  <>
                    <a className="btn btn-tonal btn-sm" href={zipPath([s.name])} download><Icon name="download" size={16} />Descargar todo</a>
                    <Button size="sm" onClick={() => toggle(s.id)} aria-expanded={expanded.has(s.id)}>Archivos</Button>
                    {!s.only && (
                      <Button size="sm" onClick={() => onControl(s.id, seeding ? "stop-seed" : "start-seed")}>
                        {seeding ? "Dejar de compartir" : "Compartir"}
                      </Button>
                    )}
                    <Button size="sm" danger onClick={() => onDelete(s.id, s.name)}>Borrar</Button>
                  </>
                )}
              </div>
              {expanded.has(s.id) && !gone && <div className="files"><FileTree segs={[s.name]} rootName={s.name} /></div>}
            </div>
          );
        })}
      </section>
      </div>
    </aside>
  );
}
