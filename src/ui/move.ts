/**
 * Where the cursor lands after the list identity changes under it (a source
 * streaming in mid-search, a sort cycle, the z filter). Follows the row the
 * user selected by infohash; a user who never navigated stays pinned to the
 * top so the best result keeps the pointer as arrivals reshuffle the order.
 */
export function stickCursor(
  results: readonly { infoHash: string }[],
  selected: string | null,
  cursor: number,
): number {
  if (!selected) return 0;
  const idx = results.findIndex((r) => r.infoHash === selected);
  if (idx >= 0) return idx;
  return Math.min(cursor, Math.max(0, results.length - 1));
}

export function wrapStep(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((current + delta) % length) + length) % length;
}

/**
 * Where PgUp, PgDn, Home or End takes the cursor, or undefined for any other
 * key. These stop at the ends instead of wrapping, so a page never lands on
 * rows the user has not passed.
 */
export function pageStep(
  key: { pageUp: boolean; pageDown: boolean; home: boolean; end: boolean },
  current: number,
  length: number,
  page: number,
): number | undefined {
  const last = Math.max(0, length - 1);
  if (key.home) return 0;
  if (key.end) return last;
  if (key.pageUp) return Math.max(0, current - page);
  if (key.pageDown) return Math.min(last, current + page);
  return undefined;
}

/**
 * How many lines Ink wraps text to in a box this wide. Ink breaks between
 * words and keeps the spaces, so dividing the length by the width comes up
 * short.
 */
export function wrappedLines(text: string, width: number): number {
  const w = Math.max(1, width);
  let lines = 1;
  let len = 0;
  text.split(" ").forEach((word, i) => {
    if (i > 0) {
      if (len >= w) {
        lines++;
        len = 0;
      }
      len++;
    }
    if (len > 0 && len + word.length > w) {
      lines++;
      len = 0;
    }
    // A word wider than the box is cut across lines.
    lines += Math.floor(Math.max(0, word.length - 1) / w);
    len = word.length > w ? ((word.length - 1) % w) + 1 : len + word.length;
  });
  return lines;
}

export function windowStart(cursor: number, total: number, height: number): number {
  if (total <= height) return 0;
  const half = Math.floor(height / 2);
  return Math.max(0, Math.min(cursor - half, total - height));
}

/**
 * Outer height of the results panel given the body's row budget.
 *
 * The results view stacks a search bar (`searchH` rows) + a one-row gap on top
 * of the panel. We intentionally subtract one extra row so the view never
 * *exactly* fills the parent `overflow: "hidden"` body box. An exact fit
 * desyncs Ink's incremental terminal renderer and makes it swallow a row while
 * scrolling — the "highlighted numbering is wrong" bug (issue #21). Downloads
 * and Seeding already leave this slack via `listRows - 1`; this keeps Results
 * consistent with them.
 */
export function resultsPanelOuter(listRows: number, searchH: number): number {
  return Math.max(5, listRows - searchH - 2);
}
