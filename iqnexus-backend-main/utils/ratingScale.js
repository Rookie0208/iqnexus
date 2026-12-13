/**
 * Performance ratings: round percentage first, then pick band (high → low min).
 * Supports legacy 5-key object (excellent/good/…) or `bands[]` from ResultConfig.
 */

export const DEFAULT_RATING_BANDS = [
  { min: 90, max: 100, label: "Exceptional", emoji: "🌟", color: "#15803d" },
  { min: 80, max: 89, label: "Excellent", emoji: "⭐", color: "#22c55e" },
  { min: 70, max: 79, label: "Very Good", emoji: "👍", color: "#3b82f6" },
  { min: 60, max: 69, label: "Good", emoji: "😊", color: "#06b6d4" },
  { min: 50, max: 59, label: "Progressing", emoji: "📈", color: "#eab308" },
  { min: 40, max: 49, label: "Developing", emoji: "🌱", color: "#f97316" },
  { min: 0, max: 39, label: "Emerging", emoji: "💪", color: "#ef4444" },
];

const LEGACY_TO_BANDS = [
  { key: "excellent", min: 80 },
  { key: "good", min: 70 },
  { key: "average", min: 60 },
  { key: "improve", min: 45 },
  { key: "bad", min: 0 },
];

/** @returns {{ bands: Array<{min,max,label,emoji?,color?}> }} */
export function normalizeRatingScale(scale) {
  if (!scale || typeof scale !== "object") {
    return { bands: [...DEFAULT_RATING_BANDS] };
  }
  if (Array.isArray(scale.bands) && scale.bands.length > 0) {
    const bands = [...scale.bands]
      .map((b) => ({
        min: Number(b.min),
        max: b.max != null ? Number(b.max) : undefined,
        label: String(b.label || "").trim() || "—",
        emoji: b.emoji != null ? String(b.emoji) : "",
        color: b.color || "#64748b",
      }))
      .filter((b) => Number.isFinite(b.min))
      .sort((a, b) => b.min - a.min);
    return { bands: bands.length ? bands : [...DEFAULT_RATING_BANDS] };
  }
  const bands = [];
  for (const { key, min } of LEGACY_TO_BANDS) {
    const entry = scale[key];
    if (entry && entry.label != null) {
      bands.push({
        min,
        max: entry.max != null ? Number(entry.max) : undefined,
        label: String(entry.label),
        emoji: entry.emoji != null ? String(entry.emoji) : "",
        color: entry.color || "#64748b",
      });
    }
  }
  if (bands.length) {
    bands.sort((a, b) => b.min - a.min);
    return { bands };
  }
  return { bands: [...DEFAULT_RATING_BANDS] };
}

/**
 * @param {number} percentage raw % (will be rounded to integer before band lookup)
 * @param {object} ratingScale config.ratingScale from ResultConfig
 */
export function getRatingForPercentage(percentage, ratingScale) {
  const { bands } = normalizeRatingScale(ratingScale);
  const rounded =
    percentage == null || Number.isNaN(Number(percentage))
      ? 0
      : Math.round(Number(percentage));

  for (const band of bands) {
    if (rounded >= band.min) {
      return {
        label: band.label,
        emoji: band.emoji || "",
        color: band.color || "#64748b",
        min: band.min,
        max: band.max,
        roundedPercentage: rounded,
      };
    }
  }
  const last = bands[bands.length - 1];
  return {
    label: last?.label || "Emerging",
    emoji: last?.emoji || "",
    color: last?.color || "#ef4444",
    roundedPercentage: rounded,
  };
}

export function formatRatingDisplay(rating) {
  if (!rating) return "";
  const e = rating.emoji ? `${rating.emoji} ` : "";
  return `${e}${rating.label}`.trim();
}