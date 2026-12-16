import {
  getAchieverSection,
  getResultSections,
  sumOtherSectionScores,
} from "./resultSections.js";

/** Legacy default when subject has no custom tieBreakOrder */
export const DEFAULT_TIE_BREAK_ORDER = [
  "totalMarks",
  "achieversSection",
  "otherSectionsCombined",
  "age",
  "rollNumber",
];

/** Recommended olympiad-style chain (configure via Subject Management) */
export const OLYMPIAD_TIE_BREAK_TEMPLATE = [
  "totalMarks",
  "section:1",
  "section:2",
  "section:3",
  "section:4",
  "section:5",
  "section:6",
  "section:7",
  "totalCorrect",
  "totalIncorrect",
  "rollNumber",
];

export const VALID_TIE_BREAK_CRITERIA = [
  "totalMarks",
  "achieversSection",
  "otherSectionsCombined",
  "higherDifficulty",
  "level1Marks",
  "age",
  "totalCorrect",
  "totalIncorrect",
  "rollNumber",
];

const SECTION_CRITERION_RE = /^section:(\d+)$/;

export function isSectionCriterion(criterion) {
  return SECTION_CRITERION_RE.test(String(criterion || ""));
}

export function sectionIndexFromCriterion(criterion) {
  const m = String(criterion || "").match(SECTION_CRITERION_RE);
  return m ? Number(m[1]) : null;
}

export function isValidTieBreakCriterion(criterion) {
  const c = String(criterion || "");
  if (VALID_TIE_BREAK_CRITERIA.includes(c)) return true;
  if (isSectionCriterion(c)) {
    const idx = sectionIndexFromCriterion(c);
    return idx >= 1 && idx <= 20;
  }
  return false;
}

export function compareRollNumbers(a, b) {
  const rollA = String(a.rollNo ?? "").trim();
  const rollB = String(b.rollNo ?? "").trim();
  const numA = Number(rollA);
  const numB = Number(rollB);
  if (
    Number.isFinite(numA) &&
    Number.isFinite(numB) &&
    String(numA) === rollA &&
    String(numB) === rollB
  ) {
    return numA - numB;
  }
  return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: "base" });
}

function sumOtherSections(student, resultKey, achieverIdx) {
  const result = student.result?.[resultKey] || {};
  if (Array.isArray(result.sections) && result.sections.length > 0) {
    return sumOtherSectionScores(result, achieverIdx);
  }
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    if (i === achieverIdx) continue;
    sum += result[`section${i}`]?.score ?? 0;
  }
  return sum;
}

export function sectionScoreForStudent(student, resultKey, sectionIndex) {
  const idx = Number(sectionIndex);
  if (!idx || idx < 1) return 0;
  const result = student.result?.[resultKey];
  if (!result) return 0;
  const fromArr = getResultSections(result).find((s) => s.index === idx);
  if (fromArr) return Number(fromArr.score) || 0;
  return Number(result[`section${idx}`]?.score) || 0;
}

export function totalCorrectForStudent(student, resultKey) {
  return Number(student.result?.[resultKey]?.total?.correctCount) || 0;
}

export function totalIncorrectForStudent(student, resultKey) {
  const t = student.result?.[resultKey]?.total;
  if (!t) return 0;
  const wrong =
    (Number(t.totalCount) || 0) -
    (Number(t.correctCount) || 0) -
    (Number(t.unAttempted) || 0);
  return wrong > 0 ? wrong : 0;
}

/**
 * Normalize tie-break order: ensure rollNumber at end; legacy filler only when no section:N steps.
 */
export function normalizeTieBreakOrder(order) {
  const base =
    Array.isArray(order) && order.length > 0
      ? order.filter((c) => isValidTieBreakCriterion(c))
      : [...DEFAULT_TIE_BREAK_ORDER];

  const usesSectionSteps = base.some((c) => isSectionCriterion(c));
  const usesModernCounts =
    base.includes("totalCorrect") || base.includes("totalIncorrect");

  if (
    !usesSectionSteps &&
    !usesModernCounts &&
    !base.includes("otherSectionsCombined") &&
    !base.includes("higherDifficulty")
  ) {
    const ai = base.indexOf("achieversSection");
    base.splice(ai >= 0 ? ai + 1 : 1, 0, "otherSectionsCombined");
  }

  if (!base.includes("rollNumber")) {
    base.push("rollNumber");
  }
  return base;
}

/**
 * Compare students for ranking. Returns <0 if a ranks higher than b.
 */
export function compareStudents(a, b, tieBreakOrder, resultKey, subjectConfig = {}) {
  const order = normalizeTieBreakOrder(tieBreakOrder);
  const achieverIdx = subjectConfig?.achieversSectionIndex || 5;

  for (const criterion of order) {
    let diff = 0;
    const sectionIdx = sectionIndexFromCriterion(criterion);

    if (sectionIdx != null) {
      const scoreA = sectionScoreForStudent(a, resultKey, sectionIdx);
      const scoreB = sectionScoreForStudent(b, resultKey, sectionIdx);
      diff = scoreB - scoreA;
    } else {
      switch (criterion) {
        case "totalMarks": {
          const scoreA = a.result?.[resultKey]?.total?.score ?? 0;
          const scoreB = b.result?.[resultKey]?.total?.score ?? 0;
          diff = scoreB - scoreA;
          break;
        }
        case "achieversSection": {
          const achieverA =
            getAchieverSection(a.result?.[resultKey], achieverIdx)?.score ??
            a.result?.[resultKey]?.[`section${achieverIdx}`]?.score ??
            0;
          const achieverB =
            getAchieverSection(b.result?.[resultKey], achieverIdx)?.score ??
            b.result?.[resultKey]?.[`section${achieverIdx}`]?.score ??
            0;
          diff = achieverB - achieverA;
          break;
        }
        case "otherSectionsCombined": {
          const achA = getAchieverSection(a.result?.[resultKey], achieverIdx);
          const achB = getAchieverSection(b.result?.[resultKey], achieverIdx);
          const idxA = achA?.index ?? achieverIdx;
          const idxB = achB?.index ?? achieverIdx;
          diff = sumOtherSections(b, resultKey, idxB) - sumOtherSections(a, resultKey, idxA);
          break;
        }
        case "higherDifficulty": {
          const diffIdx = subjectConfig?.higherDifficultyIndex || 4;
          const diffA = a.result?.[resultKey]?.[`section${diffIdx}`]?.score ?? 0;
          const diffB = b.result?.[resultKey]?.[`section${diffIdx}`]?.score ?? 0;
          diff = diffB - diffA;
          break;
        }
        case "level1Marks": {
          const l1Key = subjectConfig?.linkedLevel1ResultKey;
          if (l1Key) {
            diff =
              (b.result?.[l1Key]?.total?.score ?? 0) -
              (a.result?.[l1Key]?.total?.score ?? 0);
          }
          break;
        }
        case "totalCorrect": {
          diff =
            totalCorrectForStudent(b, resultKey) - totalCorrectForStudent(a, resultKey);
          break;
        }
        case "totalIncorrect": {
          diff =
            totalIncorrectForStudent(a, resultKey) - totalIncorrectForStudent(b, resultKey);
          break;
        }
        case "age": {
          const dobA = a.dob ? new Date(a.dob) : new Date(0);
          const dobB = b.dob ? new Date(b.dob) : new Date(0);
          const tA = Number.isNaN(dobA.getTime()) ? 0 : dobA.getTime();
          const tB = Number.isNaN(dobB.getTime()) ? 0 : dobB.getTime();
          diff = tB - tA;
          break;
        }
        case "rollNumber":
          diff = compareRollNumbers(a, b);
          break;
        default:
          break;
      }
    }

    if (diff !== 0) return diff;
  }

  return compareRollNumbers(a, b);
}