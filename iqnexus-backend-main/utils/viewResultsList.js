import { STUDENT_LATEST } from "../models/newStudentModel.model.js";
import { KINDERGARTEN_STUDENT } from "../models/kindergarten.model.js";
import { School } from "../models/schoolModel.js";
import {
  normalizeKgClass,
  kgStudentsClassQuery,
} from "./kgHelpers.js";
import {
  resolveCalendarYear,
  applyCalendarYearFilter,
} from "../utils/resolveCalendarYear.js";
import { isAbsentAttendance } from "../utils/resultRankHelpers.js";
import { getResultSections } from "../utils/resultSections.js";

/** Display subject code → nested `result.*` key (keep in sync with resultController). */
export const VIEW_RESULTS_EXAM_FIELD_MAP = {
  IQEOL1: "IENGOL1",
  IQEOL2: "IENGOL2",
  IQROL1: "IAOL1",
  IQROL2: "IAOL2",
  IQSOL1: "ITSTL1",
  IQSOL2: "ITSTL2",
  IQMOL1: "IMOL1",
  IQMOL2: "IMOL2",
  IQGKOL1: "IGKOL1",
  IQGKOL2: "IGKOL2",
  IQKD1: "IQKD1",
  IQKD2: "IQKD2",
  IQKG1: "IQKD1",
  IQKG2: "IQKD2",
  IQKGL1: "IQKD1",
  IQKGL2: "IQKD2",
};

export const isViewResultsKgSubject = (subject) =>
  ["IQKD1", "IQKD2", "IQKG1", "IQKG2", "IQKGL1", "IQKGL2"].includes(subject);

const kgClassFilter = (studentClass) => {
  const normalized = normalizeKgClass(studentClass);
  if (normalized) return { class: normalized };
  return kgStudentsClassQuery();
};

/**
 * Shared MongoDB filter for View Results UI and Excel export.
 *
 * Applied filters: calendar year (session), school, class, section, roll search.
 * By default lists every student in that cohort; uploaded subject results are merged when present.
 * Pass `requireUploadedScore: true` to restrict to rows with `result.<key>.total.score`.
 */
export async function buildViewResultsListQuery(queryParams, options = {}) {
  const {
    schoolCode,
    studentClass,
    section,
    subject,
    rollNo,
    calendarYear,
  } = queryParams;

  const requireUploadedScore = options.requireUploadedScore === true;

  const resultKey = subject ? VIEW_RESULTS_EXAM_FIELD_MAP[subject] || subject : null;
  if (!resultKey) {
    return { error: "SUBJECT_REQUIRED", resultKey: null };
  }

  const isKG = isViewResultsKgSubject(subject);
  const StudentModel = isKG ? KINDERGARTEN_STUDENT : STUDENT_LATEST;

  const yearLabel = await resolveCalendarYear(calendarYear);
  const query = {};
  applyCalendarYearFilter(query, yearLabel);

  if (schoolCode && schoolCode !== "all") {
    query.schoolCode = Number(schoolCode);
  }

  if (isKG) {
    Object.assign(
      query,
      kgClassFilter(studentClass === "all" || !studentClass ? null : studentClass)
    );
  } else if (studentClass && studentClass !== "all") {
    query.class = studentClass;
  }

  if (section && section !== "all") {
    query.section = section;
  }

  if (rollNo) {
    query.rollNo = { $regex: rollNo, $options: "i" };
  }

  if (requireUploadedScore) {
    query[`result.${resultKey}.total.score`] = { $exists: true };
  }

  return {
    query,
    resultKey,
    isKG,
    StudentModel,
    yearLabel,
    subject,
  };
}

export function buildViewResultsSortObject(resultKey, sortBy = "total.score", sortOrder = "desc") {
  let sortField = sortBy;
  if (resultKey && sortBy.startsWith("total.")) {
    sortField = `result.${resultKey}.${sortBy}`;
  } else if (
    resultKey &&
    [
      "internationalRank",
      "nationalRank",
      "cityRank",
      "schoolRank",
      "classRank",
      "sectionRank",
    ].includes(sortBy)
  ) {
    sortField = `result.${resultKey}.ranks.${sortBy}`;
  }
  const sortObj = {};
  sortObj[sortField] = sortOrder === "asc" ? 1 : -1;
  sortObj.rollNo = 1;
  return sortObj;
}

function resolveAttendanceLabel(resultData) {
  if (!resultData) return "No result";
  if (isAbsentAttendance(resultData.attendance)) return "Absent";
  if (resultData.attendance) return resultData.attendance;
  const hasScore =
    resultData.total?.score != null && String(resultData.total.score).trim() !== "";
  return hasScore ? "PRESENT" : "No result";
}

function hasUploadedResultForSubject(resultData) {
  if (!resultData) return false;
  if (resultData.total?.score != null) return true;
  if (resultData.attendance != null && String(resultData.attendance).trim() !== "") return true;
  return false;
}

export const VIEW_RESULTS_STUDENT_PROJECTION = {
  rollNo: 1,
  mobNo: 1,
  "Student's Name": 1,
  "Father's Name": 1,
  "Mother's Name": 1,
  studentName: 1,
  fatherName: 1,
  motherName: 1,
  class: 1,
  section: 1,
  schoolCode: 1,
  school: 1,
  city: 1,
  country: 1,
  calendarYear: 1,
  _id: 1,
};

export function buildSchoolMap(schools = []) {
  const schoolMap = {};
  for (const s of schools) {
    schoolMap[Number(s.schoolCode)] = s;
    schoolMap[String(s.schoolCode)] = s;
  }
  return schoolMap;
}

export async function loadSchoolMapForStudents(students) {
  const rawSchoolCodes = [...new Set(students.map((s) => s.schoolCode).filter((c) => c != null))];
  if (rawSchoolCodes.length === 0) return {};
  const schoolCodeNumbers = rawSchoolCodes.map((c) => Number(c));
  const schoolCodeStrings = rawSchoolCodes.map((c) => String(c));
  const schools = await School.find({
    schoolCode: { $in: [...schoolCodeNumbers, ...schoolCodeStrings] },
  }).lean();
  return buildSchoolMap(schools);
}

function makeCalculateGlobalRank(StudentModel, resultKey) {
  return async (studentScore, additionalQuery = {}) => {
    if (studentScore <= 0) return 0;
    const higherCount = await StudentModel.countDocuments({
      ...additionalQuery,
      [`result.${resultKey}.attendance`]: "PRESENT",
      [`result.${resultKey}.total.score`]: { $gt: studentScore },
    });
    return higherCount + 1;
  };
}

/**
 * Map lean student docs to View Results rows (UI + Excel).
 */
export async function mapStudentsToViewResultRows(
  students,
  { subject, resultKey, StudentModel },
  schoolMap
) {
  const calculateGlobalRank = makeCalculateGlobalRank(StudentModel, resultKey);

  return Promise.all(
    students.map(async (student) => {
      const resultData = resultKey ? student.result?.[resultKey] : null;
      const uploaded = hasUploadedResultForSubject(resultData);
      const studentScore = uploaded ? (resultData?.total?.score ?? 0) : 0;
      const schoolInfo = schoolMap[student.schoolCode] || {};
      const studentCity = schoolInfo.city || student.city || "";
      const studentCountry = schoolInfo.country || student.country || "INDIA";

      let citySchoolCodes = [];
      let countrySchoolCodes = [];

      if (studentCity) {
        citySchoolCodes = await School.find({ city: studentCity }).distinct("schoolCode");
      }
      if (studentCountry) {
        countrySchoolCodes = await School.find({ country: studentCountry }).distinct(
          "schoolCode"
        );
      }

      let intlRank = 0,
        nationalRank = 0,
        cityRank = 0,
        schoolRank = 0,
        classRank = 0,
        sectionRank = 0;
      const stored = resultData?.ranks;
      const hasStored =
        stored &&
        (stored.internationalRank > 0 ||
          stored.nationalRank > 0 ||
          stored.schoolRank > 0);

      if (!uploaded) {
        // no ranks
      } else if (isAbsentAttendance(resultData?.attendance)) {
        // ranks stay 0
      } else if (hasStored) {
        intlRank = stored.internationalRank || 0;
        nationalRank = stored.nationalRank || 0;
        cityRank = stored.cityRank || 0;
        schoolRank = stored.schoolRank || 0;
        classRank = stored.classRank || 0;
        sectionRank = stored.sectionRank || 0;
      } else if (resultData?.attendance === "PRESENT" && studentScore > 0) {
        [intlRank, nationalRank, cityRank, schoolRank, classRank, sectionRank] =
          await Promise.all([
            calculateGlobalRank(studentScore, {}),
            countrySchoolCodes.length > 0
              ? calculateGlobalRank(studentScore, {
                  schoolCode: { $in: countrySchoolCodes },
                })
              : Promise.resolve(0),
            citySchoolCodes.length > 0
              ? calculateGlobalRank(studentScore, { schoolCode: { $in: citySchoolCodes } })
              : Promise.resolve(0),
            calculateGlobalRank(studentScore, { schoolCode: student.schoolCode }),
            calculateGlobalRank(studentScore, {
              schoolCode: student.schoolCode,
              class: student.class,
            }),
            calculateGlobalRank(studentScore, {
              schoolCode: student.schoolCode,
              class: student.class,
              section: student.section,
            }),
          ]);
      }

      return {
        rollNo: student.rollNo,
        studentName: student["Student's Name"] || student.studentName || "",
        fatherName: student["Father's Name"] || student.fatherName || "",
        motherName: student["Mother's Name"] || student.motherName || "",
        studentClass: student.class,
        section: student.section,
        schoolCode: student.schoolCode,
        schoolName: schoolInfo.schoolName || student.school || "",
        city: studentCity,
        country: studentCountry,
        calendarYear: student.calendarYear || "",
        subject: subject || "N/A",
        examDate: uploaded ? resultData?.examDate || "" : "",
        attendance: resolveAttendanceLabel(resultData),
        hasResult: uploaded,
        score: uploaded ? studentScore : "",
        percentage: uploaded ? (resultData?.total?.percentage ?? 0) : "",
        correctCount: uploaded ? (resultData?.total?.correctCount ?? 0) : "",
        totalQuestions: uploaded ? (resultData?.total?.totalCount ?? 0) : "",
        unAttempted: uploaded ? (resultData?.total?.unAttempted ?? 0) : "",
        rank: uploaded ? (resultData?.total?.rank ?? 0) : "",
        internationalRank: intlRank,
        nationalRank: nationalRank,
        cityRank: cityRank,
        schoolRank: schoolRank,
        classRank: classRank,
        sectionRank: sectionRank,
        passOrFail: uploaded ? resultData?.passOrFail || "N/A" : "",
        prize: uploaded ? resultData?.prize || "" : "",
        section1: resultData?.section1 || null,
        section2: resultData?.section2 || null,
        section3: resultData?.section3 || null,
        section4: resultData?.section4 || null,
        section5: resultData?.section5 || null,
        sections: getResultSections(resultData),
        scoringPattern: resultData?.scoringPattern || null,
      };
    })
  );
}

/** Flatten a view-result row for Excel download. */
export function viewResultRowToExcelColumns(row) {
  return {
    "Calendar Year": row.calendarYear,
    Subject: row.subject,
    "Roll No": row.rollNo,
    "Student Name": row.studentName,
    "Father Name": row.fatherName,
    "Mother Name": row.motherName,
    "School Code": row.schoolCode ?? "",
    "School Name": row.schoolName,
    City: row.city,
    Country: row.country,
    Class: row.studentClass,
    Section: row.section,
    "Exam Date": row.examDate,
    Attendance: row.attendance,
    Score: row.score,
    Percentage: row.percentage,
    Correct: row.correctCount,
    "Total Questions": row.totalQuestions,
    Unattempted: row.unAttempted,
    "International Rank": row.internationalRank,
    "National Rank": row.nationalRank,
    "City Rank": row.cityRank,
    "School Rank": row.schoolRank,
    "Class Rank": row.classRank,
    "Section Rank": row.sectionRank,
    "Pass / Fail": row.passOrFail,
    Prize: row.prize,
  };
}

/** Human-readable summary of the Mongo query (for logs / docs). */
export function describeViewResultsQuery(query, resultKey, yearLabel, options = {}) {
  const requireUploadedScore = options.requireUploadedScore === true;
  return {
    calendarYear: yearLabel || "(all years)",
    cohort: "all students matching session + filters",
    resultUploadedOnly: requireUploadedScore,
    resultField: requireUploadedScore
      ? `result.${resultKey}.total.score exists`
      : `optional result.${resultKey}`,
    filters: { ...query },
  };
}