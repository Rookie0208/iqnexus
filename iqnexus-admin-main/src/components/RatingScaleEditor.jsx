import React from "react";
import { DEFAULT_RATING_BANDS_EXPORT } from "../utils/sprUi";

/**
 * Edit ResultConfig ratingScale.bands (min %, label, emoji, color).
 */
export default function RatingScaleEditor({ bands = [], onChange }) {
  const sorted = [...bands].sort((a, b) => b.min - a.min);

  const updateBand = (index, field, value) => {
    const next = sorted.map((b, i) => (i === index ? { ...b, [field]: value } : b));
    onChange(next.sort((a, b) => b.min - a.min));
  };

  const resetDefaults = () => {
    onChange(
      DEFAULT_RATING_BANDS_EXPORT.map((b) => ({
        min: b.min,
        max: b.max,
        label: b.label,
        emoji: b.emoji,
        color: b.color,
      }))
    );
  };

  if (!sorted.length) {
    return (
      <button
        type="button"
        onClick={resetDefaults}
        className="text-sm text-purple-600 underline"
      >
        Load default rating scale
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-12 gap-1 text-[10px] font-semibold text-gray-500 uppercase px-1">
        <span className="col-span-2">Min %</span>
        <span className="col-span-2">Emoji</span>
        <span className="col-span-4">Label</span>
        <span className="col-span-3">Bar color</span>
        <span className="col-span-1" />
      </div>
      {sorted.map((band, idx) => (
        <div
          key={`${band.min}-${idx}`}
          className="grid grid-cols-12 gap-1 items-center bg-gray-50 rounded-lg p-1.5 border border-gray-100"
        >
          <input
            type="number"
            min={0}
            max={100}
            value={band.min ?? 0}
            onChange={(e) => updateBand(idx, "min", Number(e.target.value))}
            className="col-span-2 text-xs border rounded px-1 py-1"
          />
          <input
            type="text"
            value={band.emoji ?? ""}
            onChange={(e) => updateBand(idx, "emoji", e.target.value)}
            className="col-span-2 text-center text-lg border rounded px-1 py-0.5"
            maxLength={4}
            placeholder="🌟"
          />
          <input
            type="text"
            value={band.label ?? ""}
            onChange={(e) => updateBand(idx, "label", e.target.value)}
            className="col-span-4 text-xs border rounded px-2 py-1"
          />
          <input
            type="color"
            value={band.color?.startsWith("#") ? band.color : "#7c3aed"}
            onChange={(e) => updateBand(idx, "color", e.target.value)}
            className="col-span-3 h-8 w-full border rounded cursor-pointer"
          />
          <span className="col-span-1 text-center text-sm" title="Preview">
            {band.emoji}
          </span>
        </div>
      ))}
      <button
        type="button"
        onClick={resetDefaults}
        className="text-xs text-gray-500 hover:text-purple-600"
      >
        Reset to defaults
      </button>
    </div>
  );
}