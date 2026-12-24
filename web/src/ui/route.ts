import { useCallback, useEffect, useState } from "react";

// Which service is on screen, kept in the address so Back, reload and links work:
//   /                          torrents (the search)
//   /?modo=peliculas           the movie catalogue
//   /?modo=peliculas&id=tt123  one movie
export type Route = { mode: "torrents" | "movies"; id: string | null };

export const routeUrl = (r: Route) => (r.mode === "torrents" ? "/" : `/?modo=peliculas${r.id ? `&id=${r.id}` : ""}`);

function read(): Route {
  const p = new URLSearchParams(location.search);
  if (p.get("modo") !== "peliculas") return { mode: "torrents", id: null };
  const id = p.get("id") ?? "";
  return { mode: "movies", id: /^tt\d{5,10}$/.test(id) ? id : null };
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
