export const MAX_EXAM_SECTIONS = 10;

export function defaultTopicNames(count = 5) {
  const n = Math.min(MAX_EXAM_SECTIONS, Math.max(1, Number(count) || 5));
  const out = {};
  for (let i = 1; i <= n; i++) {
    out[`section${i}`] = `Section ${i}`;
  }
  return out;
}

export function inferTopicCount(topicNames, topicCount) {
  const n = Number(topicCount);
  if (Number.isFinite(n) && n >= 1 && n <= MAX_EXAM_SECTIONS) return n;
  if (!topicNames) return 5;
  let maxIdx = 0;
  for (const [key, val] of Object.entries(topicNames)) {
    const m = /^section(\d+)$/.exec(key);
    if (!m) continue;
    const idx = Number(m[1]);
    if (String(val ?? "").trim() && idx > maxIdx) maxIdx = idx;
  }
  return maxIdx > 0 ? Math.min(maxIdx, MAX_EXAM_SECTIONS) : 5;
}

export function topicNameEntries(topicNames, topicCount) {
  const count = inferTopicCount(topicNames, topicCount);
  const entries = [];
  for (let i = 1; i <= count; i++) {
    const key = `section${i}`;
    entries.push([key, topicNames?.[key] ?? `Section ${i}`]);
  }
  return entries;
}

export function buildTopicNamesForSave(topicNames, topicCount) {
  const count = inferTopicCount(topicNames, topicCount);
  const out = {};
  for (let i = 1; i <= count; i++) {
    const key = `section${i}`;
    const val = topicNames?.[key];
    out[key] = val != null && String(val).trim() !== "" ? String(val).trim() : `Section ${i}`;
  }
  return { topicNames: out, topicCount: count };
}