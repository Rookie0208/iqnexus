import React from "react";
import SprPerformanceBar from "./SprPerformanceBar";
import {
  formatRatingDisplay,
  ratingBandForPercent,
  ratingLegendFromScale,
  sprRowMeta,
  sumTopicScores,
} from "../utils/sprUi";

export default function SubjectPerformanceReport({
  topicPerformance = [],
  totalPercentage,
  overallRatingDisplay,
  overallRating,
  overallRatingEmoji,
  ratingScale,
  compact = false,
  showDetailedView = false,
}) {
  if (!topicPerformance?.length) return null;

  const overallBand = ratingBandForPercent(totalPercentage ?? 0, ratingScale);
  const { yourScore: totalYour, maxScore: totalMax } = sumTopicScores(topicPerformance);
  const overallLabel =
    overallRatingDisplay ||
    (overallRatingEmoji ? `${overallRatingEmoji} ${overallRating}` : overallRating) ||
    formatRatingDisplay(overallBand);

  const thPad = compact ? "px-1 py-1 text-[8px]" : "px-2 py-2 text-xs";
  const tdPad = compact ? "px-1 py-1 text-[8px]" : "px-2 py-2 text-sm";

  const ratingPill = (row, labelText) => {
    const label = labelText || row.label;
    return (
      <span
        className={`inline-block rounded-full px-1.5 py-px text-[9px] font-bold md:px-2 md:py-0.5 md:text-xs ${row.tw}`}
        style={row.color ? { backgroundColor: row.color } : undefined}
      >
        {row.emoji ? `${row.emoji} ` : ""}
        {label}
      </span>
    );
  };

  return (
    <div className="mb-6 overflow-hidden rounded-lg border border-violet-200 shadow-sm">
      <div
        className="px-2 py-2 text-center text-xs font-bold uppercase tracking-wide text-white"
        style={{
          background: "linear-gradient(90deg, #5b21b6 0%, #7c3aed 50%, #6d28d9 100%)",
        }}
      >
        Subject Performance Report (SPR)
      </div>
      <div className="overflow-x-auto bg-white">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-violet-800 text-white">
              <th className={`${thPad} text-center font-bold w-8`}>#</th>
              <th className={`${thPad} text-left font-bold`}>TOPIC</th>
              <th className={`${thPad} text-center font-bold`}>YOUR</th>
              <th className={`${thPad} text-center font-bold`}>MAX</th>
              <th className={`${thPad} text-center font-bold`}>%</th>
              {showDetailedView && (
                <>
                  <th className={`${thPad} text-center font-bold`}>CORR</th>
                  <th className={`${thPad} text-center font-bold`}>WRG</th>
                  <th className={`${thPad} text-center font-bold`}>N/A</th>
                </>
              )}
              <th className={`${thPad} text-center font-bold`}>RATING</th>
              <th className={`${thPad} text-center font-bold min-w-[64px]`}>PERF</th>
            </tr>
          </thead>
          <tbody>
            {topicPerformance.map((topic, index) => {
              const row = sprRowMeta(topic, ratingScale);
              return (
                <tr
                  key={topic.sectionNumber ?? index}
                  className={index % 2 === 0 ? "bg-violet-50/40" : "bg-white"}
                >
                  <td className={`${tdPad} border-t border-violet-100 text-center font-semibold`}>
                    {index + 1}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 font-semibold text-violet-950`}>
                    {topic.topicName?.toUpperCase() || `SECTION ${index + 1}`}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center font-bold`}>
                    {row.yourScore}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center`}>{row.maxScore}</td>
                  <td className={`${tdPad} border-t border-violet-100 text-center font-bold`}>
                    {row.displayPct}
                  </td>
                  {showDetailedView && (
                    <>
                      <td className={`${tdPad} border-t border-violet-100 text-center`}>{topic.correct}</td>
                      <td className={`${tdPad} border-t border-violet-100 text-center`}>{topic.wrong}</td>
                      <td className={`${tdPad} border-t border-violet-100 text-center`}>
                        {topic.notAttempted}
                      </td>
                    </>
                  )}
                  <td className={`${tdPad} border-t border-violet-100 text-center`}>
                    {ratingPill(row)}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 px-2`}>
                    <SprPerformanceBar percent={row.rounded} fillColor={row.color} />
                  </td>
                </tr>
              );
            })}
            <tr className="bg-gradient-to-r from-violet-100 to-fuchsia-100 font-bold">
              <td className={`${tdPad} border-t-2 border-violet-300`} />
              <td className={`${tdPad} border-t-2 border-violet-300`}>TOTAL</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>{totalYour}</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>{totalMax}</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                {overallBand.rounded}%
              </td>
              {showDetailedView && (
                <>
                  <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                    {topicPerformance.reduce((s, t) => s + (t.correct || 0), 0)}
                  </td>
                  <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                    {topicPerformance.reduce((s, t) => s + (t.wrong || 0), 0)}
                  </td>
                  <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                    {topicPerformance.reduce((s, t) => s + (t.notAttempted || 0), 0)}
                  </td>
                </>
              )}
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                {ratingPill(overallBand)}
              </td>
              <td className={`${tdPad} border-t-2 border-violet-300 px-2`}>
                <SprPerformanceBar percent={overallBand.rounded} fillColor={overallBand.color} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="px-2 py-1.5 text-[9px] text-violet-800 bg-violet-50 border-t border-violet-100">
        <span className="font-bold">Rating scale: </span>
        {ratingLegendFromScale(ratingScale)}
      </div>
    </div>
  );
}