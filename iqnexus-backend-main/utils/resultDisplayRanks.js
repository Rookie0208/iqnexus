import { isAbsentAttendance } from "./resultRankHelpers.js";

/**
 * Same "stored ranks" gate as View Results — official ranks from Calculate Ranks.
 */
export function hasStoredRanks(stored) {
  return (
    stored &&
    (stored.internationalRank > 0 ||
      stored.nationalRank > 0 ||
      stored.schoolRank > 0)
  );
}

export function ranksObjectFromStored(stored = {}) {
  return {
    internationalRank: Number(stored.internationalRank) || 0,
    nationalRank: Number(stored.nationalRank) || 0,
    cityRank: Number(stored.cityRank) || 0,
    schoolRank: Number(stored.schoolRank) || 0,
    classRank: Number(stored.classRank) || 0,
    sectionRank: Number(stored.sectionRank) || 0,
  };
}

/** Score-based rank (View Results fallback) — higher score = better rank */
export async function calculateGlobalRank(
  StudentModel,
  studentScore,
  resultKey,
  additionalQuery = {}
) {
  if (!StudentModel || !resultKey || studentScore <= 0) return 0;
  const higherCount = await StudentModel.countDocuments({
    ...additionalQuery,
    [`result.${resultKey}.attendance`]: "PRESENT",
    [`result.${resultKey}.total.score`]: { $gt: studentScore },
  });
  return higherCount + 1;
}

/**
 * Resolve ranks for certificates: stored ranks first, else View Results-style counts.
 */
export async function resolveRanksForCertificate(
  student,
  resultData,
  resultKey,
  StudentModel,
  { citySchoolCodes = [], countrySchoolCodes = [] } = {}
) {
  const empty = ranksObjectFromStored({});

  if (!resultData || !resultKey) return empty;

  const stored = resultData.ranks;
  if (hasStoredRanks(stored)) {
    return ranksObjectFromStored(stored);
  }

  if (isAbsentAttendance(resultData.attendance)) {
    return empty;
  }

  const studentScore = Number(resultData.total?.score) || 0;
  if (studentScore <= 0 || resultData.attendance !== "PRESENT") {
    return empty;
  }

  const [intlRank, nationalRank, cityRank, schoolRank, classRank, sectionRank] =
    await Promise.all([
      calculateGlobalRank(StudentModel, studentScore, resultKey, {}),
      countrySchoolCodes.length > 0
        ? calculateGlobalRank(StudentModel, studentScore, resultKey, {
            schoolCode: { $in: countrySchoolCodes },
          })
        : Promise.resolve(0),
      citySchoolCodes.length > 0
        ? calculateGlobalRank(StudentModel, studentScore, resultKey, {
            schoolCode: { $in: citySchoolCodes },
          })
        : Promise.resolve(0),
      calculateGlobalRank(StudentModel, studentScore, resultKey, {
        schoolCode: student.schoolCode,
      }),
      calculateGlobalRank(StudentModel, studentScore, resultKey, {
        schoolCode: student.schoolCode,
        class: student.class,
      }),
      calculateGlobalRank(StudentModel, studentScore, resultKey, {
        schoolCode: student.schoolCode,
        class: student.class,
        section: student.section,
      }),
    ]);

  return {
    internationalRank: intlRank,
    nationalRank: nationalRank,
    cityRank: cityRank,
    schoolRank: schoolRank,
    classRank: classRank,
    sectionRank: sectionRank,
  };
}