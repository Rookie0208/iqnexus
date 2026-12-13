/** Cleared ranks for absent / disqualified students */
export const ZERO_RANKS = {
  internationalRank: 0,
  nationalRank: 0,
  cityRank: 0,
  schoolRank: 0,
  classRank: 0,
  sectionRank: 0,
};

export function isAbsentAttendance(attendance) {
  const att = String(attendance || "").toUpperCase();
  return att === "ABSENT" || att === "DISQUALIFIED";
}

export function percentileFromIntlRank(rank, poolSize) {
  const r = Number(rank);
  const n = Number(poolSize);
  if (!n || n < 1 || !r || r < 1) return 0;
  return Math.round(((n - r + 1) / n) * 1000) / 10;
}