export const MAX_EXAM_SECTIONS = 10;

export function defaultTopicNames(count = 5) {
  const n = Math.min(MAX_EXAM_SECTIONS, Math.max(1, Number(count) || 5));
  const out = {};
  for (let i = 1; i <= n; i++) {
    out[`section${i}`] = `Section ${i}`;
  }
  return out;
}

function plainTopicNames(topicNames) {
  if (!topicNames) return {};
  if (typeof topicNames.toObject === "function") {
    return topicNames.toObject();
  }
  return { ...topicNames };
}

/** Highest section index with a non-empty name, or explicit topicCount. */
export function inferTopicCount(topicNames, topicCount) {
  const n = Number(topicCount);
  if (Number.isFinite(n) && n >= 1 && n <= MAX_EXAM_SECTIONS) {
    return n;
  }
  const plain = plainTopicNames(topicNames);
  let maxIdx = 0;
  for (const key of Object.keys(plain)) {
    const m = /^section(\d+)$/.exec(key);
    if (!m) continue;
    const idx = Number(m[1]);
    const val = String(plain[key] ?? "").trim();
    if (val && idx > maxIdx) maxIdx = idx;
  }
  if (maxIdx > 0) return Math.min(maxIdx, MAX_EXAM_SECTIONS);
  return 5;
}

/**
 * Keep only section1…sectionN; fill missing slots with defaults.
 * Strips sectionN+1… so lowering topic count does not leave stale keys.
 */
export function normalizeTopicNamesConfig(topicNames, topicCount) {
  const plain = plainTopicNames(topicNames);
  const count = inferTopicCount(plain, topicCount);
  const out = {};
  for (let i = 1; i <= count; i++) {
    const key = `section${i}`;
    const val = plain[key];
    out[key] =
      val != null && String(val).trim() !== ""
        ? String(val).trim()
        : `Section ${i}`;
  }
  return { topicNames: out, topicCount: count };
}

export function legacySectionLoopMax(config = {}) {
  return inferTopicCount(config.topicNames, config.topicCount);
}