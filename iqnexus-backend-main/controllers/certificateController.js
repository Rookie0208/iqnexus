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
import { resolveRanksForCertificate } from "../utils/resultDisplayRanks.js";
import { ResultConfig } from "../models/resultConfigModel.js";
import {
  certTypeToPublishField,
  configSubjectForCertPublish,
  denyIfStudentCertificatesNotPublished,
  findCertificatePublishConfig,
  isCertificateTypePublished,
  isStudentPortalRequest,
} from "../utils/certificatePublish.js";

const KG_RESULT_KEYS = new Set(["IQKD1", "IQKD2"]);

function certStudentModel(subjectCode, resultKey) {
  if (
    isKgExamSubject(subjectCode || "") ||
    KG_RESULT_KEYS.has(resultKey)
  ) {
    return KINDERGARTEN_STUDENT;
  }
  return STUDENT_LATEST;
}

async function getSchoolCodesInCity(city, cache) {
  if (!city) return [];
  if (cache.has(city)) return cache.get(city);
  const codes = await School.find({ city }).distinct("schoolCode");
  cache.set(city, codes);
  return codes;
}

async function getSchoolCodesInCountry(country, cache) {
  const key = country || "INDIA";
  if (cache.has(key)) return cache.get(key);
  const codes = await School.find({ country: key }).distinct("schoolCode");
  cache.set(key, codes);
  return codes;
}

function mergeResolvedRanksIntoCertInfo(info, ranks) {
  const toDisplay = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : "";
  };
  info.internationalRank = toDisplay(ranks.internationalRank);
  info.nationalRank = toDisplay(ranks.nationalRank);
  info.cityRank = toDisplay(ranks.cityRank);
  info.classRank = toDisplay(ranks.classRank);
}

async function applyCertRankResolution(info, student, extras, ctx) {
  const resultKey = extras.resultKey;
  if (!resultKey || !student?.result?.[resultKey]) return;

  const resultData = student.result[resultKey];
  const StudentModel = certStudentModel(extras.subject, resultKey);

  let schoolCity = pickCertField(
    extras.city,
    student.city,
    student.City,
    student["School City"]
  );
  let schoolCountry = "INDIA";
  if (student.schoolCode && ctx.schoolByCode) {
    const sch = ctx.schoolByCode.get(Number(student.schoolCode));
    if (sch) {
      schoolCity = sch.city || schoolCity;
      schoolCountry = sch.country || schoolCountry;
    }
  }

  const citySchoolCodes = await getSchoolCodesInCity(schoolCity, ctx.cityCodesCache);
  const countrySchoolCodes = await getSchoolCodesInCountry(
    schoolCountry,
    ctx.countryCodesCache
  );

  const ranks = await resolveRanksForCertificate(
    student,
    resultData,
    resultKey,
    StudentModel,
    { citySchoolCodes, countrySchoolCodes }
  );
  mergeResolvedRanksIntoCertInfo(info, ranks);
}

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

const isBlankCertField = (v) => {
  const s = String(v ?? "").trim();
  return !s || /^(unknown|n\/a|na|—|-)$/i.test(s);
};

const pickCertField = (...values) => {
  for (const v of values) {
    if (!isBlankCertField(v)) return String(v).trim();
  }
  return "";
};

const normalizeRankValue = (v) => {
  if (v == null || v === "") return "";
  const s = String(v).trim();
  if (!s || s === "—" || s === "-") return "";
  const n = Number(s);
  if (Number.isFinite(n) && n <= 0) return "";
  return s;
};

const ranksFromBlock = (block = {}) => {
  const r = block.ranks || {};
  return {
    internationalRank: normalizeRankValue(r.internationalRank),
    nationalRank: normalizeRankValue(r.nationalRank),
    cityRank: normalizeRankValue(r.cityRank),
    classRank: normalizeRankValue(r.classRank),
  };
};

const hasAnyRank = (ranks) =>
  Boolean(
    ranks?.internationalRank ||
      ranks?.nationalRank ||
      ranks?.cityRank ||
      ranks?.classRank
  );

const pickResultBlock = (student, extras = {}) => {
  const result = student?.result;
  if (extras.resultKey && result?.[extras.resultKey]) {
    return { block: result[extras.resultKey], key: extras.resultKey };
  }
  if (extras.resultData) {
    return { block: extras.resultData, key: extras.resultKey || "" };
  }
  if (result && typeof result === "object") {
    for (const [key, block] of Object.entries(result)) {
      const ranks = ranksFromBlock(block);
      if (hasAnyRank(ranks)) {
        return { block, key };
      }
    }
    const keys = Object.keys(result);
    if (keys.length === 1) return { block: result[keys[0]], key: keys[0] };
  }
  return { block: {}, key: extras.resultKey || "" };
};

const resolveResultBlockAndRanks = (student, extras = {}) => {
  const result = student?.result;
  const resultKey = extras.resultKey;
  let block = {};
  if (resultKey && result?.[resultKey]) {
    block = result[resultKey];
  } else {
    block = pickResultBlock(student, extras).block;
  }

  let ranks = ranksFromBlock(block);
  if (!hasAnyRank(ranks) && result && typeof result === "object") {
    for (const b of Object.values(result)) {
      const r = ranksFromBlock(b);
      if (hasAnyRank(r)) {
        ranks = r;
        if (!resultKey) block = b;
        break;
      }
    }
  }
  return { block, ranks };
};

const toCertInfo = (student, extras = {}) => {
  const name = pickCertField(student.studentName, student["Student's Name"]);
  const mob = pickCertField(student.mobNo, student["Mob No"]);
  const { block: resultBlock, ranks } = resolveResultBlockAndRanks(student, extras);

  return {
    "Student's Name": name,
    studentName: name,
    "Mob No": mob,
    mobNo: mob,
    rollNo: pickCertField(student.rollNo, student["Roll No"]),
    schoolCode: student.schoolCode,
    School: pickCertField(extras.schoolName, student.schoolName, student.School),
    schoolName: pickCertField(extras.schoolName, student.schoolName, student.School),
    class: pickCertField(student.class, student.Class, extras.class),
    section: pickCertField(student.section, student.Section, extras.section),
    fatherName: pickCertField(student.fatherName, student["Father's Name"]),
    motherName: pickCertField(student.motherName, student["Mother's Name"]),
    city: pickCertField(extras.city, student.city, student.City, student["School City"]),
    schoolCity: pickCertField(extras.city, student.city, student.City, student["School City"]),
    subject: extras.subject || "",
    subjectLabel: extras.subjectLabel || extras.subject || "",
    examLabel: extras.subjectLabel || extras.subject || "",
    examLevel: extras.examLevel || "",
    subjectExamLevel: extras.subjectExamLevel || "",
    levelLabel: extras.levelLabel || "",
    calendarYear: extras.calendarYear || extras.session || "",
    session: extras.calendarYear || extras.session || "",
    internationalRank:
      ranks.internationalRank || normalizeRankValue(extras.internationalRank),
    nationalRank: ranks.nationalRank || normalizeRankValue(extras.nationalRank),
    cityRank: ranks.cityRank || normalizeRankValue(extras.cityRank),
    classRank: ranks.classRank || normalizeRankValue(extras.classRank),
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
  const batchId = req.query.batchId || "2024-25";
  const subject = req.query.subject;

  try {
    if (isStudentPortalRequest(req)) {
      if (type !== "participation" && !subject) {
        return res.status(400).json({
          error: "subject is required for this certificate type",
        });
      }
      const denied = await denyIfStudentCertificatesNotPublished(req, res, {
        certType: type,
        subject,
        batchId,
      });
      if (denied) return;
    }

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
  const { mobNo, force = false, subject, examLevel, calendarYear } = req.body;

  try {
    if (!req.body.adminRequest) {
      return res.status(403).json({
        error: "Certificate generation is restricted to administrators",
        message:
          "Students can view certificates only after your school publishes them.",
      });
    }

    if (!CERT_TYPES.includes(type)) {
      return res.status(400).json({
        error: `Invalid type. Use: ${CERT_TYPES.join(", ")}`,
      });
    }
    if (!mobNo) {
      return res.status(400).json({ error: "mobNo is required" });
    }

    const mob = String(mobNo).trim();
    let studentDoc = await STUDENT_LATEST.findOne({ mobNo: mob }).lean();
    if (!studentDoc) {
      studentDoc = await KINDERGARTEN_STUDENT.findOne({ mobNo: mob }).lean();
    }

    let mapped = null;
    if (!studentDoc) {
      const rawData = studentCache[mob] || (await fetchDataByMobile(mob));
      mapped = Array.isArray(rawData) ? rawData[0] : rawData;
    }

    const studentData = studentDoc || mapped;
    if (!studentData || !(studentData["Mob No"] || studentData.mobNo)) {
      return res
        .status(404)
        .json({ error: "No student found with this mobile number" });
    }

    studentCache[mob] = studentData;

    let schoolName = pickCertField(
      mapped?.School,
      studentData.schoolName,
      studentData.School
    );
    let city = pickCertField(
      mapped?.City,
      mapped?.["School City"],
      studentData.city,
      studentData.City,
      studentData["School City"]
    );
    if (studentData.schoolCode) {
      const school = await School.findOne({
        schoolCode: Number(studentData.schoolCode),
      }).lean();
      if (school) {
        schoolName = school.schoolName || schoolName;
        city = school.city || city;
      }
    }

    const extras = {
      schoolName,
      city,
      examLevel: examLevel || "",
      calendarYear: calendarYear || "",
    };

    if (subject) {
      const fieldMap = await getExamFieldMap();
      const subjectCode = String(subject).trim();
      const normalizedKg = normalizeKgExamSubject(subjectCode);
      extras.subject = subjectCode;
      extras.resultKey = fieldMap[subjectCode] || normalizedKg || subjectCode;
      extras.subjectLabel = subjectCode;
      try {
        const subDoc = await Subject.findOne({
          code: { $in: [subjectCode, extras.resultKey].filter(Boolean) },
        }).lean();
        if (subDoc) {
          extras.subjectLabel = subDoc.label || subDoc.name || subjectCode;
          extras.subjectExamLevel = subDoc.examLevel || "";
          if (!extras.examLevel && subDoc.examLevel) {
            extras.examLevel = subDoc.examLevel;
          }
        }
      } catch {
        /* ignore */
      }
    }

    const info = toCertInfo(studentData, extras);

    if (extras.resultKey) {
      const schoolByCode = new Map();
      if (studentData.schoolCode) {
        const sch = await School.findOne({
          schoolCode: Number(studentData.schoolCode),
        }).lean();
        if (sch) schoolByCode.set(Number(sch.schoolCode), sch);
      }
      await applyCertRankResolution(info, studentData, extras, {
        schoolByCode,
        cityCodesCache: new Map(),
        countryCodesCache: new Map(),
      });
    }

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
      storeOnly = false,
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
    let subjectExamLevel = "";
    let subDoc = null;
    if (subjectCode) {
      try {
        subDoc = await Subject.findOne({
          code: { $in: [subjectCode, resultKey].filter(Boolean) },
        }).lean();
        if (subDoc) {
          subjectLabel = subDoc.label || subDoc.name || subjectCode;
          subjectExamLevel = subDoc.examLevel || "";
        }
      } catch {
        /* ignore */
      }
    }

    if (["prize", "l1", "l2"].includes(certType) && !subjectCode) {
      return res.status(400).json({
        error:
          "Subject is required for Prize/Merit and Achievement certificates (needed for ranks and level/subject text).",
      });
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
      (certType === "l1" ? "L1" : certType === "l2" ? "L2" : "") ||
      subjectExamLevel ||
      "";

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

    const certExtras = {
      schoolName: school.schoolName,
      subject: subjectCode || resultKey || "",
      subjectLabel,
      resultKey,
      examLevel: effectiveLevel,
      subjectExamLevel,
      levelLabel,
      calendarYear: yearLabel,
    };

    const schoolCodes = [...new Set(unique.map((s) => Number(s.schoolCode)).filter(Boolean))];
    const schoolRows = await School.find({
      schoolCode: { $in: schoolCodes },
    }).lean();
    const schoolByCode = new Map(schoolRows.map((s) => [Number(s.schoolCode), s]));
    const rankCtx = {
      schoolByCode,
      cityCodesCache: new Map(),
      countryCodesCache: new Map(),
    };

    const infos = [];
    for (const s of unique) {
      const info = toCertInfo(s, {
        ...certExtras,
        city: schoolByCode.get(Number(s.schoolCode))?.city || school.city || s.city || "",
      });
      if (resultKey) {
        await applyCertRankResolution(info, s, certExtras, rankCtx);
      }
      infos.push(info);
    }

    for (const info of infos) {
      if (!info.certificateId) info.certificateId = allocateCertificateId();
    }

    // Persist individuals to GridFS (best-effort)
    for (const info of infos) {
      try {
        const uploadResult = await generateAndUploadDocument(info, certType, {
          force: true,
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

    if (storeOnly) {
      return res.status(200).json({
        success: true,
        storedCount: infos.length,
        message: `Generated and saved ${infos.length} certificate(s) for the student portal. Publish when students should see them.`,
      });
    }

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

/**
 * POST /publish-certificates
 * body: { certType, publish, batchId, subject?, adminId? }
 */
export const publishCertificates = async (req, res) => {
  try {
    const {
      subject,
      batchId = "2024-25",
      certType,
      publish = true,
      adminId,
    } = req.body;

    const field = certTypeToPublishField(certType);
    if (!field) {
      return res.status(400).json({
        success: false,
        error: `Invalid certType. Use: participation, l1, l2, prize`,
      });
    }

    const normalizedType = normalizeCertType(certType);
    const publishSubject = configSubjectForCertPublish(normalizedType, subject);
    if (normalizedType !== "participation" && !publishSubject) {
      return res.status(400).json({
        success: false,
        error: "Subject is required for this certificate type",
      });
    }

    const update = {
      [`certificatePublish.${field}`]: Boolean(publish),
    };
    if (publish) {
      update.certificatesPublishedAt = new Date();
      update.certificatesPublishedBy = adminId || "admin";
    }

    const config = await ResultConfig.findOneAndUpdate(
      { subject: publishSubject, classLevel: "all", batchId },
      { $set: update },
      { new: true, upsert: true }
    );

    const typeLabel =
      normalizedType === "participation"
        ? "Participation"
        : normalizedType.toUpperCase();

    res.status(200).json({
      success: true,
      message: publish
        ? `${typeLabel} certificates published to students for this session`
        : `${typeLabel} certificates unpublished (hidden from students)`,
      config,
      published: Boolean(config.certificatePublish?.[field]),
    });
  } catch (error) {
    console.error("Error publishing certificates:", error);
    res.status(500).json({ success: false, error: "Failed to publish certificates" });
  }
};

/**
 * GET /certificate-publish-status?certType=&batchId=&subject=
 */
export const getCertificatePublishStatus = async (req, res) => {
  try {
    const { subject, batchId = "2024-25", certType } = req.query;
    if (!certType) {
      return res.status(400).json({ success: false, error: "certType is required" });
    }

    const field = certTypeToPublishField(certType);
    if (!field) {
      return res.status(400).json({ success: false, error: "Invalid certType" });
    }

    const normalizedType = normalizeCertType(certType);
    if (normalizedType !== "participation" && !subject) {
      return res.status(400).json({
        success: false,
        error: "subject is required for this certificate type",
      });
    }

    const config = await findCertificatePublishConfig({
      subject,
      certType: normalizedType,
      batchId,
    });
    const published = await isCertificateTypePublished({
      subject,
      certType: normalizedType,
      batchId,
    });

    res.status(200).json({
      success: true,
      published,
      certType: normalizedType,
      batchId,
      subject:
        normalizedType === "participation"
          ? configSubjectForCertPublish(normalizedType, subject)
          : subject,
      certificatePublish: config?.certificatePublish || {
        participation: false,
        l1: false,
        l2: false,
        prize: false,
      },
      certificatesPublishedAt: config?.certificatesPublishedAt || null,
    });
  } catch (error) {
    console.error("Error getting certificate publish status:", error);
    res.status(500).json({ success: false, error: "Failed to get publish status" });
  }
};
