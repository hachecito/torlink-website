// From Uiverse.io by rust_1966 - https://uiverse.io/rust_1966/tall-fly-13
// MIT License, Copyright (c) rust_1966 (RustcodeWeb)
//
// Adapted to React: the fill width follows the real progress instead of the
// demo's fixed 40% animation, and the colors use the app's turquoise.
export function GlowProgress({ pct }: { pct: number }) {
  return (
    <div className="glow-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="glow-bar" style={{ width: `${pct}%` }} />
      <div className="glow-text">{pct}%</div>
      <div className="glow-particles" aria-hidden="true">
        <span /><span /><span /><span /><span />
      </div>
    </div>
  );
}
