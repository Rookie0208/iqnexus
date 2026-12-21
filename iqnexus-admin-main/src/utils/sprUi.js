/** SPR ratings: always use Math.round(%) before band lookup. */

export const DEFAULT_RATING_BANDS_EXPORT = [
  { min: 90, max: 100, label: "Exceptional", emoji: "🌟", color: "#059669" },
  { min: 80, max: 89, label: "Excellent", emoji: "⭐", color: "#22c55e" },
  { min: 70, max: 79, label: "Very Good", emoji: "👍", color: "#3b82f6" },
  { min: 60, max: 69, label: "Good", emoji: "😊", color: "#06b6d4" },
  { min: 50, max: 59, label: "Progressing", emoji: "📈", color: "#eab308" },
  { min: 40, max: 49, label: "Developing", emoji: "🌱", color: "#f97316" },
  { min: 0, max: 39, label: "Emerging", emoji: "💪", color: "#f43f5e" },
];

export function defaultRatingScale() {
  return { bands: DEFAULT_RATING_BANDS_EXPORT.map((b) => ({ ...b })) };
}

export function ratingLegendFromScale(ratingScale) {
  const bands = normalizeBands(ratingScale);
  return bands
    .map((b) => {
      const em = b.emoji ? `${b.emoji} ` : "";
      const max =
        b.max != null && b.max < 100 ? `${b.min}–${b.max}%` : b.min >= 90 ? `${b.min}–100%` : `${b.min}%+`;
      return `${em}${b.label} (${max})`;
    })
    .join(" | ");
}

export function roundPercent(percentage) {
  if (percentage == null || Number.isNaN(Number(percentage))) return 0;
  return Math.round(Number(percentage));
}

function normalizeBands(ratingScale) {
  if (ratingScale?.bands?.length) {
    return [...ratingScale.bands].sort((a, b) => b.min - a.min);
  }
  return DEFAULT_RATING_BANDS_EXPORT.map((b) => ({ ...b, tw: badgeTwForLabel(b.label) }));
}

export function ratingBandForPercent(percentage, ratingScale) {
  const rounded = roundPercent(percentage);
  const bands = normalizeBands(ratingScale);
  for (const band of bands) {
    if (rounded >= band.min) {
      return {
        rounded,
        label: band.label,
        emoji: band.emoji || "",
        color: band.color,
        tw: badgeTwForLabel(band.label),
      };
    }
  }
  const last = bands[bands.length - 1];
  return {
    rounded,
    label: last?.label || "Emerging",
    emoji: last?.emoji || "",
    color: last?.color,
    tw: badgeTwForLabel(last?.label),
  };
}

export function badgeTwForLabel(label) {
  const r = String(label || "").toUpperCase();
  if (r.includes("EXCEPTIONAL")) return "bg-emerald-600 text-white";
  if (r.includes("EXCELLENT")) return "bg-green-500 text-white";
  if (r.includes("VERY GOOD")) return "bg-blue-500 text-white";
  if (r === "GOOD" || r.startsWith("GOOD")) return "bg-cyan-500 text-white";
  if (r.includes("PROGRESS")) return "bg-amber-500 text-white";
  if (r.includes("DEVELOP")) return "bg-orange-500 text-white";
  if (r.includes("EMERG")) return "bg-rose-500 text-white";
  return "bg-slate-500 text-white";
}

export function formatRatingDisplay(band) {
  if (!band) return "N/A";
  const emoji = band.emoji || band.ratingEmoji;
  const label = band.label || band.rating;
  if (emoji) return `${emoji} ${label}`.trim();
  return label || "N/A";
}

export function sprRowMeta(topic, ratingScale) {
  const raw = topic?.percentage ?? 0;
  const band = ratingBandForPercent(raw, ratingScale);
  const rounded = topic?.roundedPercentage ?? band.rounded;
  return {
    ...band,
    rounded,
    label: topic?.rating || band.label,
    emoji: topic?.ratingEmoji || band.emoji,
    color: topic?.ratingColor || band.color,
    tw: badgeTwForLabel(topic?.rating || band.label),
    displayPct: `${rounded}%`,
    rawPercent: raw,
    yourScore: topic?.marks ?? 0,
    maxScore: topic?.totalMarks ?? topic?.totalQuestions ?? 0,
  };
}

export function sumTopicScores(topicPerformance = []) {
  const yourScore = topicPerformance.reduce((s, t) => s + (Number(t.marks) || 0), 0);
  const maxScore = topicPerformance.reduce((s, t) => s + (Number(t.totalMarks) || Number(t.totalQuestions) || 0), 0);
  return { yourScore, maxScore };
}

/** jsPDF: performance as tenths (e.g. 87% → 9/10). */
export function pdfPerformanceBarText(percent) {
  const filled = Math.round(Math.min(100, Math.max(0, Number(percent) || 0)) / 10);
  return `${filled}/10`;
}

/** jsPDF: rating text without emoji (standard fonts cannot render emoji). */
const PDF_STRIP_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

export function pdfRatingLabelText(rowMeta) {
  if (!rowMeta) return "";
  if (typeof rowMeta === "string") {
    return rowMeta.replace(PDF_STRIP_EMOJI_RE, "").trim();
  }
  return String(rowMeta.label || "").trim();
}

/** Rating scale legend for PDF (labels only, no emoji). */
export function ratingLegendForPdf(ratingScale) {
  const bands = normalizeBands(ratingScale);
  return bands
    .map((b) => {
      const max =
        b.max != null && b.max < 100
          ? `${b.min}-${b.max}%`
          : b.min >= 90
            ? `${b.min}-100%`
            : `${b.min}%+`;
      return `${b.label} (${max})`;
    })
    .join(" | ");
}