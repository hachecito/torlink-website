import { healthUnknown, type Result } from "./api";

export type SortKey = "seeders" | "size" | "date" | "name" | "source";
export type Dir = "desc" | "asc";

export const SORTS: { key: SortKey; label: string }[] = [
  { key: "seeders", label: "Seeds" },
  { key: "size", label: "Tamaño" },
  { key: "date", label: "Fecha" },
  { key: "name", label: "Nombre" },
  { key: "source", label: "Fuente" },
];

// Unknown values (FitGirl has no seeds or size) always sink to the bottom, in either direction.
function value(r: Result, key: SortKey): number | string | null {
  switch (key) {
    case "seeders": return healthUnknown(r) ? null : r.seeders;
    case "size": return r.sizeBytes > 0 ? r.sizeBytes : null;
    case "date": return r.added ? r.added : null;
    case "name": return r.name.toLowerCase();
    case "source": return r.source;
  }
}

export function sortResults(list: Result[], key: SortKey, dir: Dir): Result[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    const va = value(a, key);
    const vb = value(b, key);
    if (va === null && vb !== null) return 1;
    if (vb === null && va !== null) return -1;
    if (va !== null && vb !== null && va !== vb) return (va < vb ? -1 : 1) * sign;
    return (b.added ?? 0) - (a.added ?? 0) || a.name.localeCompare(b.name);
  });
}
