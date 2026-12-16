import { getResultSections } from "./resultSections.js";
import { getRatingForPercentage } from "./ratingScale.js";
import { legacySectionLoopMax } from "./topicNamesConfig.js";

/**
 * Build topic-wise rows for student result / portal (KG sections[] or legacy section1–5).
 */
export function buildTopicPerformance(resultData, config = {}) {
  const topicNamesObj = config.topicNames?.toObject
    ? config.topicNames.toObject()
    : config.topicNames || {};
  const ratingScale = config.ratingScale;
  const dynamicSections = getResultSections(resultData);
  const topicPerformance = [];

  if (dynamicSections.length > 0) {
    for (const sec of dynamicSections) {
      const idx = sec.index;
      const configName = topicNamesObj?.[`section${idx}`];
      const defaultName = `Section ${idx}`;
      const topicName =
        (sec.label && sec.label.trim() && sec.label !== defaultName
          ? sec.label
          : null) ||
        (configName && configName.trim() !== defaultName ? configName : null) ||
        sec.label ||
        defaultName;

      const hasData =
        (sec.totalCount > 0) ||
        (sec.score > 0) ||
        (sec.percentage > 0) ||
        (sec.correctCount > 0);
      const configCustom =
        configName &&
        configName.trim().toLowerCase() !== defaultName.toLowerCase();
      if (!hasData && !configCustom && !sec.label) continue;

      const percentage =
        sec.percentage ||
        (sec.maxScore > 0
          ? Math.round((sec.score / sec.maxScore) * 10000) / 100
          : sec.correctCount && sec.totalCount
            ? Math.round((sec.correctCount / sec.totalCount) * 100)
            : 0);

      const rating = getRatingForPercentage(percentage, ratingScale);
      const wrong =
        (sec.totalCount || 0) - (sec.correctCount || 0) - (sec.unAttempted || 0);

      topicPerformance.push({
        sectionNumber: idx,
        topicName,
        totalQuestions: sec.totalCount || 0,
        correct: sec.correctCount || 0,
        wrong: wrong > 0 ? wrong : 0,
        notAttempted: sec.unAttempted || 0,
        marks: sec.score || 0,
        totalMarks: sec.maxScore || sec.totalCount || 0,
        percentage,
        roundedPercentage: rating.roundedPercentage,
        displayPercentage: `${rating.roundedPercentage}%`,
        rating: rating.label,
        ratingEmoji: rating.emoji,
        ratingColor: rating.color,
      });
    }
    return topicPerformance;
  }

  const sectionMax = legacySectionLoopMax(config);
  for (let i = 1; i <= sectionMax; i++) {
    const section = resultData[`section${i}`];
    const topicName = topicNamesObj?.[`section${i}`] || `Section ${i}`;
    const defaultName = `Section ${i}`;
    const isConfigured =
      topicName && topicName.trim().toLowerCase() !== defaultName.toLowerCase();
    const hasData =
      section &&
      (section.totalCount > 0 ||
        section.score > 0 ||
        section.percentage > 0 ||
        section.correctCount > 0);
    if (!hasData && !isConfigured) continue;

    const percentage =
      section?.percentage ||
      (section?.correctCount && section?.totalCount
        ? Math.round((section.correctCount / section.totalCount) * 100)
        : 0);
    const rating = getRatingForPercentage(percentage, ratingScale);
    const wrong =
      (section?.totalCount || 0) -
      (section?.correctCount || 0) -
      (section?.unAttempted || 0);

    topicPerformance.push({
      sectionNumber: i,
      topicName,
      totalQuestions: section?.totalCount || 0,
      correct: section?.correctCount || 0,
      wrong: wrong > 0 ? wrong : 0,
      notAttempted: section?.unAttempted || 0,
      marks: section?.score || 0,
      totalMarks: section?.totalCount || 0,
      percentage,
      roundedPercentage: rating.roundedPercentage,
      displayPercentage: `${rating.roundedPercentage}%`,
      rating: rating.label,
      ratingEmoji: rating.emoji,
      ratingColor: rating.color,
    });
  }

  return topicPerformance;
}