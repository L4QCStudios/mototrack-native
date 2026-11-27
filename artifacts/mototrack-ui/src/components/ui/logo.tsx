import type { CSSProperties } from "react";
import tokens from "../../generated/tokens";
const mark = tokens.foundation.logo;
export function Logo({ size = mark["default-size"], wordmark = true, label = "MotoTrack" }: {
  size?: number; wordmark?: boolean; label?: string;
}) {
  const clampedSize = Math.max(size, parseInt(mark["min-size"]));
  return <span className="mt-logo" role="img" aria-label={label}
    style={{ "--logo-size": `${clampedSize}px`, minWidth: wordmark ? undefined : 0 } as CSSProperties}>
    <svg viewBox={mark.viewbox} xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <polyline points={mark.points} fill="none" stroke="currentColor" strokeWidth={mark.stroke}
        strokeLinecap="round" strokeLinejoin="round" className="mt-logo-mark" />
      <circle cx={mark["dot-x"]} cy={mark["dot-y"]} r={mark["dot-radius"]} fill="currentColor" className="mt-logo-dot" />
    </svg>
    {wordmark ? <span className="mt-logo-wordmark"><span className="mt-logo-moto">MOTO</span><span className="mt-logo-track">TRACK</span></span> : null}
  </span>;
}
