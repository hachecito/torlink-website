import { useEffect, useState } from "react";
import { filePath, listApi, zipPath, type Entry } from "./api";
import { fmtBytes } from "./format";

// Names come from torrents: React text only, never HTML.
export function FileTree({ segs, rootName }: { segs: string[]; rootName: string }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [single, setSingle] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    listApi(segs)
      .then((d) => {
        if (!live) return;
        if (d.file) setSingle(true);
        else setEntries(d.entries ?? []);
      })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [segs.join("/")]);

  if (failed) return <div className="muted small">No se pudo leer la carpeta.</div>;
  if (single) return <a className="file-link" href={filePath(segs) + "?dl=1"} download>Descargar {rootName}</a>;
  if (!entries) return <div className="muted small">Leyendo…</div>;
  return (
    <ul className="tree">
      {entries.map((e) =>
        e.type === "dir" ? (
          <Folder key={e.name} segs={[...segs, e.name]} name={e.name} rootName={rootName} />
        ) : (
          <li key={e.name}>
            <a className="file-link" href={filePath([...segs, e.name]) + "?dl=1"} download>{e.name}</a>
            <span className="muted small"> {fmtBytes(e.size ?? 0)}</span>
          </li>
        ),
      )}
    </ul>
  );
}

function Folder({ segs, name, rootName }: { segs: string[]; name: string; rootName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button className="link" type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "▾" : "▸"} {name}
      </button>
      <a className="file-link small" href={zipPath(segs)} download> Descargar .zip</a>
      {open && <FileTree segs={segs} rootName={rootName} />}
    </li>
  );
}
