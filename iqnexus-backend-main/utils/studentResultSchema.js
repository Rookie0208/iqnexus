import mongoose from "mongoose";

const { Schema } = mongoose;

const sectionScore = {
  score: Number,
  percentage: Number,
  correctCount: Number,
  totalCount: Number,
  unAttempted: Number,
};

/** Stored by POST /calculate-ranks */
export const resultRanksShape = {
  internationalRank: Number,
  nationalRank: Number,
  cityRank: Number,
  schoolRank: Number,
  classRank: Number,
  sectionRank: Number,
};

/**
 * Per-exam result subdocument (olympiad-style section1–5 + ranking fields).
 * Must include ranks/percentile or Mongoose strict mode strips calculate-ranks writes.
 */
export function buildOlympiadExamResultSchema() {
  return new Schema(
    {
      attendance: { type: String, enum: ["PRESENT", "ABSENT", "DISQUALIFIED"] },
      section1: sectionScore,
      section2: sectionScore,
      section3: sectionScore,
      section4: sectionScore,
      section5: sectionScore,
      sections: { type: Schema.Types.Mixed },
      scoringPattern: { type: Schema.Types.Mixed },
      total: {
        score: Number,
        rank: Number,
        percentage: Number,
        percentile: Number,
        correctCount: Number,
        totalCount: Number,
        unAttempted: Number,
      },
      ranks: resultRanksShape,
      percentileScore: Number,
      passOrFail: String,
      examDate: String,
    },
    { _id: false }
  );
}

export function buildKgExamResultSchema() {
  return new Schema(
    {
      attendance: { type: String, enum: ["PRESENT", "ABSENT", "DISQUALIFIED"] },
      scoringPattern: { type: Schema.Types.Mixed },
      sections: [
        {
          index: Number,
          label: String,
          isAchiever: Boolean,
          score: Number,
          percentage: Number,
          correctCount: Number,
          totalCount: Number,
          unAttempted: Number,
          maxScore: Number,
        },
      ],
      section1: sectionScore,
      section2: sectionScore,
      section3: sectionScore,
      section4: sectionScore,
      section5: sectionScore,
      total: {
        score: Number,
        rank: Number,
        percentage: Number,
        percentile: Number,
        correctCount: Number,
        totalCount: Number,
        unAttempted: Number,
      },
      ranks: resultRanksShape,
      percentileScore: Number,
      passOrFail: String,
      examDate: String,
    },
    { _id: false }
  );
}