import {
  fetchImage,
  generateAndUploadDocument,
  generateBulkPdfBuffer,
  generateBulkExcelBuffer,
  normalizeCertType,
  CERT_TYPES,
  deleteStoredCertificate,
  lookupCertificateVerification,
  allocateCertificateId,
} from "../services/certificateService.js";
import { fetchDataByMobile } from "../services/studentService.js";
import { STUDENT_LATEST } from "../models/newStudentModel.model.js";
import { KINDERGARTEN_STUDENT } from "../models/kindergarten.model.js";
import { School } from "../models/schoolModel.js";
import { Subject } from "../models/subjectModel.js";
import {
  resolveCalendarYear,
  applyCalendarYearFilter,
} from "../utils/resolveCalendarYear.js";
import { isKgClass, kgStudentsClassQuery } from "../utils/kgHelpers.js";
import { isKgExamSubject, normalizeKgExamSubject } from "../utils/kgScoringConfig.js";

const studentCache = {};

const FALLBACK_SUBJECT_MAP = {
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

const getExamFieldMap = async () => {
  try {
    const subjects = await Subject.find({ isActive: true }).lean();
    if (subjects?.length) {
      const map = {};
      for (const s of subjects) {
        map[s.code] = s.resultFieldKey || s.code;
      }
      return { ...FALLBACK_SUBJECT_MAP, ...map };
    }
  } catch {
    /* ignore */
  }
  return FALLBACK_SUBJECT_MAP;
};

const toCertInfo = (student, extras = {}) => {
  const name = student.studentName || student["Student's Name"] || "";
  const mob = student.mobNo || student["Mob No"] || "";
  const resultKey = extras.resultKey;
  const resultBlock =
    (resultKey && student.result?.[resultKey]) ||
    extras.resultData ||
    {};
  const ranks = resultBlock.ranks || {};

  return {
    "Student's Name": name,
    studentName: name,
    "Mob No": mob,
    mobNo: mob,
    rollNo: student.rollNo || student["Roll No"] || "",
    schoolCode: student.schoolCode,
    School: extras.schoolName || student.schoolName || "",
    schoolName: extras.schoolName || student.schoolName || "",
    class: student.class,
    section: student.section,
    fatherName: student.fatherName || student["Father's Name"] || "",
    motherName: student.motherName || student["Mother's Name"] || "",
    city: extras.city || student.city || "",
    schoolCity: extras.city || student.city || "",
    subject: extras.subject || "",
    subjectLabel: extras.subjectLabel || extras.subject || "",
    examLabel: extras.subjectLabel || extras.subject || "",
    examLevel: extras.examLevel || "",
    levelLabel: extras.levelLabel || "",
    calendarYear: extras.calendarYear || "",
    session: extras.calendarYear || "",
  nationalRank: ranks.nationalRank ?? extras.nationalRank ?? "",
cityRank: ranks.cityRank ?? extras.cityRank ?? "",
classRank: ranks.classRank ?? extras.classRank ?? "",
specialAchievement:
  resultBlock.specialAchievement ||
  extras.specialAchievement ||
  resultBlock.prize ||
  extras.prize ||
  "",
    score: resultBlock.total?.score ?? extras.score ?? "",
    percentage: resultBlock.total?.percentage ?? extras.percentage ?? "",
    prize: resultBlock.prize || extras.prize || "",
    examDate: resultBlock.examDate || extras.examDate || "",
    heldOn: resultBlock.examDate || extras.heldOn || "",
  };
};

/**
 * GET /fetch-certificate/:mobNo?type=participation|l1|l2|prize
 */
export const fetchCertificate = async (req, res) => {
  const { mobNo } = req.params;
  const type = normalizeCertType(req.query.type || "participation");

  try {
    let studentData = studentCache[mobNo] || (await fetchDataByMobile(mobNo));
    const student = Array.isArray(studentData) ? studentData[0] : studentData;

    if (!student || !(student["Mob No"] || student.mobNo)) {
      return res
        .status(404)
        .json({ error: "No student found with this mobile number" });
    }
    studentCache[mobNo] = student;

    const studentName = student["Student's Name"] || student.studentName;
    if (!studentName) {
      return res.status(400).json({ error: "Invalid student details" });
    }

    fetchImage(type, studentName, res, {
      mobNo: student["Mob No"] || student.mobNo || mobNo,
      rollNo: student.rollNo || student["Roll No"],
    });
  } catch (error) {
    res
      .status(500)
      .json({ error: "Error fetching certificate", details: error.message });
  }
};

/**
 * POST /generate/:type
 * body: { mobNo, force? }
 */
export const generateDocument = async (req, res) => {
  const type = normalizeCertType(req.params.type);
  const { mobNo, force = false } = req.body;

  try {
    if (!CERT_TYPES.includes(type)) {
      return res.status(400).json({
        error: `Invalid type. Use: ${CERT_TYPES.join(", ")}`,
      });
    }
    if (!mobNo) {
      return res.status(400).json({ error: "mobNo is required" });
    }

    const rawData = studentCache[mobNo] || (await fetchDataByMobile(mobNo));
    const studentData = Array.isArray(rawData) ? rawData[0] : rawData;
    if (!studentData || !(studentData["Mob No"] || studentData.mobNo)) {
      return res
        .status(404)
        .json({ error: "No student found with this mobile number" });
    }

    studentCache[mobNo] = studentData;

    const info = toCertInfo(studentData, {
      schoolName: studentData.School || studentData.schoolName,
      city: studentData.City || studentData.city || studentData["School City"],
    });
    
    const uploadResult = await generateAndUploadDocument(info, type, {
      force: Boolean(force),
    });
    const fileName =
      typeof uploadResult === "string" ? uploadResult : uploadResult?.fileName;
    const certificateId =
      typeof uploadResult === "object" ? uploadResult?.certificateId : null;
    res.json({
      message: `${type} certificate generated successfully`,
      fileName,
      certificateId,
      type,
    });
  } catch (error) {
    res.status(500).json({
      error: `Error generating ${type} certificate`,
      details: error.message,
    });
  }
};

const enrollmentFilterForSubject = (resultKey, examLevel) => {
  if (resultKey) {
    return { [resultKey]: "1" };
  }
  if (examLevel === "L1") {
    return {
      $or: [
        { IAOL1: "1" },
        { ITSTL1: "1" },
        { IMOL1: "1" },
        { IGKOL1: "1" },
        { IENGOL1: "1" },
        { IQKD1: "1" },
      ],
    };
  }
  if (examLevel === "L2") {
    return {
      $or: [
        { IAOL2: "1" },
        { ITSTL2: "1" },
        { IMOL2: "1" },
        { IENGOL2: "1" },
        { IQKD2: "1" },
      ],
    };
  }
  return {};
};

/**
 * POST /generate-certificates-bulk
 * body: {
 *   schoolCode, type, format?: 'pdf'|'excel',
 *   calendarYear?, classes?, section?, subject?, examLevel?
 * }
 */
export const generateCertificatesBulk = async (req, res) => {
  try {
    const {
      schoolCode,
      type = "participation",
      format = "pdf",
      calendarYear,
      classes,
      section,
      subject,
      examLevel,
    } = req.body;

    const certType = normalizeCertType(type);
    const outFormat = String(format || "pdf").toLowerCase() === "excel" ? "excel" : "pdf";

    if (!CERT_TYPES.includes(certType)) {
      return res.status(400).json({
        error: `Invalid type. Use: ${CERT_TYPES.join(", ")}`,
      });
    }
    if (!schoolCode) {
      return res.status(400).json({ error: "schoolCode is required" });
    }

    const yearLabel = await resolveCalendarYear(calendarYear);
    const school = await School.findOne({
      schoolCode: Number(schoolCode),
    }).lean();
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }

    const fieldMap = await getExamFieldMap();
    const subjectCode = subject ? String(subject).trim() : "";
    const normalizedKg = subjectCode ? normalizeKgExamSubject(subjectCode) : null;
    const resultKey = subjectCode
      ? fieldMap[subjectCode] || normalizedKg || subjectCode
      : null;

    let subjectLabel = subjectCode || "All subjects";
    if (subjectCode) {
      try {
        const subDoc = await Subject.findOne({
          code: { $in: [subjectCode, resultKey].filter(Boolean) },
        }).lean();
        if (subDoc) subjectLabel = subDoc.label || subDoc.name || subjectCode;
      } catch {
        /* ignore */
      }
    }

    const query = { schoolCode: Number(schoolCode) };
    applyCalendarYearFilter(query, yearLabel);

    if (section && section !== "all") {
      query.section = String(section).trim().toUpperCase();
    }

    const classList = Array.isArray(classes)
      ? classes.map(String).filter((c) => c && c !== "all")
      : classes && classes !== "all"
        ? [String(classes)]
        : [];

    const effectiveLevel =
      examLevel ||
      (certType === "l1" ? "L1" : certType === "l2" ? "L2" : "");

    const enroll = enrollmentFilterForSubject(resultKey, effectiveLevel);

    const selectFields =
      "studentName mobNo rollNo schoolCode class section fatherName motherName city result";

    const students = [];
    const isKgSubject =
      isKgExamSubject(subjectCode) ||
      resultKey === "IQKD1" ||
      resultKey === "IQKD2";
    const regularClasses = classList.filter((c) => !isKgClass(c) && c !== "KD");
    const kgClasses = classList.filter((c) => isKgClass(c));
    const fetchRegular =
      !isKgSubject && (classList.length === 0 || regularClasses.length > 0);
    const fetchKg =
      isKgSubject || classList.length === 0 || kgClasses.length > 0;

    if (fetchRegular) {
      const regularQuery = { ...query };
      if (regularClasses.length > 0) {
        regularQuery.class = { $in: regularClasses };
      }
      const regularEnroll = enrollmentFilterForSubject(
        resultKey && !String(resultKey).startsWith("IQKD") ? resultKey : null,
        effectiveLevel
      );
      // Strip KG-only keys from shared enroll helper
      delete regularEnroll.IQKD1;
      delete regularEnroll.IQKD2;
      Object.assign(regularQuery, regularEnroll);
      const regs = await STUDENT_LATEST.find(regularQuery)
        .select(selectFields)
        .limit(5000)
        .lean();
      students.push(...regs);
    }

    if (fetchKg) {
      const kgQuery = { ...query, ...kgStudentsClassQuery() };
      if (kgClasses.length > 0) {
        kgQuery.class = { $in: kgClasses };
      }
      if (resultKey === "IQKD1") {
        kgQuery.IQKD1 = "1";
      } else if (resultKey === "IQKD2") {
        kgQuery.IQKD2 = "1";
      } else if (effectiveLevel === "L2" || certType === "l2") {
        kgQuery.IQKD2 = "1";
      } else if (effectiveLevel === "L1" || certType === "l1") {
        kgQuery.IQKD1 = "1";
      }
      const kgs = await KINDERGARTEN_STUDENT.find(kgQuery)
        .select(selectFields)
        .limit(5000)
        .lean();
      students.push(...kgs);
    }

    // Deduplicate by rollNo
    const seen = new Set();
    const unique = [];
    for (const s of students) {
      const key = String(s.rollNo || s._id);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(s);
    }

    if (unique.length === 0) {
      return res.status(404).json({
        error: "No students found for the selected filters",
      });
    }

    const levelLabel =
      effectiveLevel === "L2"
        ? "Level 2 (Advanced)"
        : effectiveLevel === "L1"
          ? "Level 1 (Basic)"
          : certType === "prize"
            ? "Prize"
            : certType === "participation"
              ? "Participation"
              : String(effectiveLevel || certType);

    const infos = unique.map((s) =>
      toCertInfo(s, {
        schoolName: school.schoolName,
        city: school.city || s.city || "",
        subject: subjectCode || resultKey || "",
        subjectLabel,
        resultKey,
        examLevel: effectiveLevel,
        levelLabel,
        calendarYear: yearLabel,
      })
    );

    for (const info of infos) {
      if (!info.certificateId) info.certificateId = allocateCertificateId();
    }

    // Persist individuals to GridFS (best-effort)
    for (const info of infos) {
      try {
        const uploadResult = await generateAndUploadDocument(info, certType, {
          force: false,
        });
        if (uploadResult?.certificateId) {
          info.certificateId = uploadResult.certificateId;
        }
      } catch (e) {
        console.warn("Cert upload skip:", info.rollNo, e.message);
      }
    }

    const filterMeta = {
      schoolName: school.schoolName,
      classes: classList,
      classLabel: classList.length ? classList.join(", ") : "All",
      section: section || "All",
      subject: subjectCode,
      subjectLabel,
      examLevel: effectiveLevel,
      levelLabel,
      calendarYear: yearLabel,
      session: yearLabel,
    };

    if (outFormat === "excel") {
      const buffer = generateBulkExcelBuffer(infos, certType, filterMeta);
      const filename = `${certType}_certificates_school_${schoolCode}.xlsx`;
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("X-Certificate-Count", String(infos.length));
      return res.send(buffer);
    }

    const buffer = await generateBulkPdfBuffer(infos, certType);
    const filename = `${certType}_certificates_school_${schoolCode}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Certificate-Count", String(infos.length));
    return res.send(buffer);
  } catch (error) {
    console.error("Bulk certificate error:", error);
    res.status(500).json({
      error: "Failed to generate bulk certificates",
      details: error.message,
    });
  }
};

/**
 * POST /delete-certificate
 * body: { mobNo, type } or { certificateId }
 */
export const deleteCertificate = async (req, res) => {
  try {
    const { mobNo, type, certificateId } = req.body || {};
    if (!certificateId && !mobNo) {
      return res.status(400).json({
        error: "Provide certificateId or mobNo (and optional type)",
      });
    }
    const result = await deleteStoredCertificate({
      mobNo,
      type: type ? normalizeCertType(type) : undefined,
      certificateId,
    });
    if (!result.deleted) {
      return res.status(404).json({
        error: "No certificate found for the given criteria",
      });
    }
    res.json({
      success: true,
      deleted: result.deleted,
      message: "Certificate(s) deleted from storage",
    });
  } catch (error) {
    res.status(500).json({
      error: "Failed to delete certificate",
      details: error.message,
    });
  }
};

/**
 * GET /verify-certificate/:certificateId
 * Public verification (for future QR scans).
 */
export const verifyCertificatePublic = async (req, res) => {
  try {
    const { certificateId } = req.params;
    if (!certificateId) {
      return res.status(400).json({ verified: false, error: "certificateId required" });
    }
    const record = await lookupCertificateVerification(certificateId);
    if (!record) {
      return res.status(404).json({
        verified: false,
        error: "Certificate not found or invalid",
      });
    }
    res.json({
      verified: true,
      certificateId: record.certificateId,
      studentName: record.studentName,
      type: record.type,
      rollNo: record.rollNo,
      schoolCode: record.schoolCode,
      session: record.session,
      subject: record.subject,
      issuedAt: record.createdAt,
    });
  } catch (error) {
    res.status(500).json({
      verified: false,
      error: "Verification failed",
      details: error.message,
    });
  }
};
