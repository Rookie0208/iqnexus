import React from "react";

/** Horizontal progress bar for SPR (% width = rounded performance). */
export default function SprPerformanceBar({ percent = 0, fillColor, className = "" }) {
  const p = Math.min(100, Math.max(0, Number(percent) || 0));
  const bg = fillColor || "#7c3aed";
  return (
    <div
      className={`h-2.5 w-full min-w-[72px] rounded-full bg-violet-100 overflow-hidden ${className}`}
      title={`${p}%`}
      role="progressbar"
      aria-valuenow={p}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${p}%`, backgroundColor: bg }}
      />
    </div>
  );
}