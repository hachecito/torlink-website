// The path after a route prefix, one decoded name per segment.
//
// Astro decodes route params with decodeURI, which leaves %40 (@), %26 (&), %2B (+),
// %2C, %3B, %3D, %24 and %3A as they came. A name like "Foo@x.mkv" then reached the
// file server as "Foo%2540x.mkv" and came back 404. Decoding the raw pathname once,
// segment by segment, gives the exact name for every character.
export function pathSegments(request: Request, prefix: string): string[] | null {
  const path = new URL(request.url).pathname;
  if (!path.startsWith(prefix)) return null;
  const out: string[] = [];
  for (const part of path.slice(prefix.length).split("/")) {
    if (!part) continue;
    try {
      out.push(decodeURIComponent(part));
    } catch {
      return null; // a malformed % sequence
    }
  }
  return out;
}
