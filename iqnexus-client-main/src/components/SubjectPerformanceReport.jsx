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
}) {
  if (!topicPerformance?.length) return null;

  const overallBand = ratingBandForPercent(totalPercentage ?? 0, ratingScale);
  const { yourScore: totalYour, maxScore: totalMax } = sumTopicScores(topicPerformance);
  const overallLabel =
    overallRatingDisplay ||
    (overallRatingEmoji ? `${overallRatingEmoji} ${overallRating}` : overallRating) ||
    formatRatingDisplay(overallBand);

  const thPad = compact ? "px-1 py-1.5 text-[9px]" : "px-2 py-2.5 text-xs";
  const tdPad = compact ? "px-1 py-1.5 text-[9px]" : "px-2 py-2.5 text-sm";

  const ratingPill = (row, labelOverride) => {
    const label = labelOverride || row.label;
    const emoji = row.emoji;
    return (
      <span
        className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold shadow-sm ${row.tw}`}
        style={row.color ? { backgroundColor: row.color } : undefined}
      >
        {emoji ? `${emoji} ` : ""}
        {label}
      </span>
    );
  };

  return (
    <div className="mb-6 overflow-hidden rounded-lg border border-violet-200 shadow-sm">
      <div
        className="px-3 py-2.5 text-center text-sm font-bold uppercase tracking-wide text-white"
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
              <th className={`${thPad} text-center font-bold w-10`}>#</th>
              <th className={`${thPad} text-left font-bold`}>TOPIC</th>
              <th className={`${thPad} text-center font-bold`}>YOUR SCORE</th>
              <th className={`${thPad} text-center font-bold`}>MAX SCORE</th>
              <th className={`${thPad} text-center font-bold`}>%</th>
              <th className={`${thPad} text-center font-bold`}>RATING</th>
              <th className={`${thPad} text-center font-bold min-w-[88px]`}>PERFORMANCE</th>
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
                  <td className={`${tdPad} border-t border-violet-100 text-center font-semibold text-violet-800`}>
                    {index + 1}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 font-semibold text-violet-950`}>
                    {topic.topicName?.toUpperCase() || `SECTION ${index + 1}`}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center font-bold text-violet-900`}>
                    {row.yourScore}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center font-medium text-violet-700`}>
                    {row.maxScore}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center font-bold`}>
                    {row.displayPct}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 text-center`}>
                    {ratingPill(row)}
                  </td>
                  <td className={`${tdPad} border-t border-violet-100 px-3`}>
                    <SprPerformanceBar percent={row.rounded} fillColor={row.color} />
                  </td>
                </tr>
              );
            })}
            <tr className="bg-gradient-to-r from-violet-100 to-fuchsia-100 font-bold">
              <td className={`${tdPad} border-t-2 border-violet-300`} />
              <td className={`${tdPad} border-t-2 border-violet-300 text-violet-950`}>TOTAL</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>{totalYour}</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>{totalMax}</td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                {overallBand.rounded}%
              </td>
              <td className={`${tdPad} border-t-2 border-violet-300 text-center`}>
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${overallBand.tw}`}
                  style={overallBand.color ? { backgroundColor: overallBand.color } : undefined}
                >
                  {overallLabel}
                </span>
              </td>
              <td className={`${tdPad} border-t-2 border-violet-300 px-3`}>
                <SprPerformanceBar percent={overallBand.rounded} fillColor={overallBand.color} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="px-3 py-2 text-[10px] leading-snug text-violet-800 bg-violet-50 border-t border-violet-100">
        <span className="font-bold">Rating scale: </span>
        {ratingLegendFromScale(ratingScale)}
      </div>
    </div>
  );
}