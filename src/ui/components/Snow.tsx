import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Box, Text, Transform } from "ink";
import { SNOW_TICK_MS, drawSnow, newSnow, stepSnow } from "../snow";
import { RULE } from "../theme";

// The tick lives here, so a frame re-renders this one node and no input. The
// text is a fixed column of single spaces and the flakes go in as each row is
// written: Ink measures a text whenever it changes and keeps every one it has
// measured, which a new frame of text three times a second would never stop
// feeding.
function Flakes({ cols, rows }: { cols: number; rows: number }) {
  const snow = useMemo(() => newSnow(cols, rows), [cols, rows]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      stepSnow(snow);
      setTick((t) => t + 1);
    }, SNOW_TICK_MS);
    timer.unref?.();
    return () => clearInterval(timer);
  }, [snow]);

  const lines = drawSnow(snow);
  return (
    <Box position="absolute" top={0} left={0} width={cols} height={rows} aria-hidden>
      <Transform transform={(line, row) => line.replace(" ", () => lines[row] ?? "")}>
        <Text color={RULE}>{Array<string>(rows).fill(" ").join("\n")}</Text>
      </Transform>
    </Box>
  );
}

// Snow over a cols x rows area, falling behind the children: Ink draws in
// order, so the flakes go down first, then a blank `clear` cells wide and as
// tall as the children, then the children themselves.
export function Snowfall({
  cols,
  rows,
  clear,
  children,
}: {
  cols: number;
  rows: number;
  clear: number;
  children: ReactNode;
}) {
  return (
    <>
      <Flakes cols={cols} rows={rows} />
      <Box alignSelf="stretch" flexDirection="column" justifyContent="center" alignItems="center">
        <Box position="absolute" top={0} width={clear} height="100%" overflowY="hidden">
          <Text>{`${" ".repeat(clear)}\n`.repeat(rows)}</Text>
        </Box>
        {children}
      </Box>
    </>
  );
}
