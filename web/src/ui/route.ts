import { useCallback, useEffect, useState } from "react";
import type { Kind } from "./api";

// Which service is on screen, kept in the address so Back, reload and links work:
//   /                                               torrents (the search)
//   /?modo=catalogo&tipo=series                     the catalogue, one kind at a time
//   /?modo=catalogo&tipo=series&id=tt1              one title
//   /?modo=catalogo&tipo=series&id=tt1&cap=tt1:1:2  one episode
export type Route = { mode: "torrents" | "catalog"; kind: Kind; id: string | null; ep: string | null };
export const HOME: Route = { mode: "torrents", kind: "movie", id: null, ep: null };

const KIND_PARAM: Record<Kind, string> = { movie: "peliculas", series: "series", anime: "anime" };

export function routeUrl(r: Route): string {
  if (r.mode === "torrents") return "/";
  const p = new URLSearchParams({ modo: "catalogo", tipo: KIND_PARAM[r.kind] });
  if (r.id) p.set("id", r.id);
  if (r.id && r.ep) p.set("cap", r.ep);
  return `/?${p}`;
}

function read(): Route {
  const p = new URLSearchParams(location.search);
  if (p.get("modo") !== "catalogo") return HOME;
  const kind = (Object.keys(KIND_PARAM) as Kind[]).find((k) => KIND_PARAM[k] === p.get("tipo")) ?? "movie";
  const id = p.get("id");
  return { mode: "catalog", kind, id, ep: id && p.get("cap") };
}

export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    history.scrollRestoration = "manual"; // the catalogue restores its own position
    const on = () => setRoute(read());
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  const go = useCallback((r: Route) => {
    if (routeUrl(r) !== location.pathname + location.search) history.pushState(null, "", routeUrl(r));
    setRoute(r);
  }, []);
  return [route, go];
}

// A plain click navigates in place; Ctrl, Shift or the middle button keep the link's own behaviour.
export const plainClick = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; button: number }) =>
  !(e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0);
