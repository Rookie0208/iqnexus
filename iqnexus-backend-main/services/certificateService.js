import { MongoClient, GridFSBucket } from "mongodb";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import xlsx from "xlsx";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { drawDesignedCertificate } from "./certificateDesign.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const mongoURI = process.env.MONGO_URI;
const CERT_BUCKET = "certificates";
const EXCEL_ROWS_PER_PAGE = 30;

/** Normalize API type aliases (kept for API compatibility) */
export function normalizeCertType(type) {
  const t = String(type || "participation").toLowerCase().trim();
  if (t === "certificate" || t === "participation" || t === "part" || t === "appreciation")
    return "participation";
  if (t === "l1" || t === "basic" || t === "level1") return "l1";
  if (t === "l2" || t === "advance" || t === "advanced" || t === "level2") return "l2";
  if (t === "prize" || t === "merit" || t === "award") return "prize";
  if (t === "admitcard" || t === "admit_card") return "admitCard";
  return t;
}

export const CERT_TYPES = ["participation", "l1", "l2", "prize"];

const PDF_PAGE = {
  layout: "landscape",
  size: "A4",
  margins: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Classic certificate typography (PDF standard Times — formal serif) */
const CERT = {
  fontBody: "Times-Roman",
  fontBold: "Times-Bold",
  fontItalic: "Times-Italic",
  ink: "#000000",
  body: "#222222",
  title: "#0b3c87",
  accent: "#b8860b",
  muted: "#444444",
  paper: "#fffdf8",
  bodySize: 15,
  metaSize: 13,
  closingSize: 15,
  lineStep: 30,
  bodyInset: 52,
  titleMain: 32,
  titleSub: 14,
  brandSize: 17,
  taglineSize: 10.5,
};

function formatCertField(value, { upper = true } = {}) {
  const s = String(value ?? "—").trim();
  if (!s || s === "—") return "—";
  return upper ? s.toUpperCase() : s;
}

/** Type-specific certificate wording (participation = generic; others = achievement/prize) */
function certCopy(type, info = {}) {
  const t = normalizeCertType(type);
  const subject = info.subjectLabel || info.examLabel || info.subject || "Olympiad";
  const session = info.calendarYear || info.session || "";

  if (t === "l1") {
    return {
      subtitle: "OF ACHIEVEMENT",
      body1: `for meritorious performance in ${subject} at Basic Level (Level 1)`,
      body2: "in the International Olympiad Examinations conducted by IQ Nexus.",
      showDetails: true,
    };
  }
  if (t === "l2") {
    return {
      subtitle: "OF ACHIEVEMENT",
      body1: `for meritorious performance in ${subject} at Advance Level (Level 2)`,
      body2: "in the International Olympiad Examinations conducted by IQ Nexus.",
      showDetails: true,
    };
  }
  if (t === "prize") {
    const merit =
      info.specialAchievement || info.prize || "outstanding merit and excellence";
    return {
      subtitle: "OF MERIT",
      body1: `in recognition of ${merit} in ${subject}`,
      body2: "at the International Olympiad Examinations conducted by IQ Nexus.",
      showDetails: true,
    };
  }
  return {
    subtitle: "OF APPRECIATION",
    body1:
      "in recognition of valuable participation and contribution in the International Olympiad Examinations",
    body2: null,
    showDetails: false,
    sessionLine: session ? `Academic Session: ${session}` : "",
  };
}

function textBlockHeight(doc, text, width, font, fontSize) {
  doc.font(font).fontSize(fontSize);
  return doc.heightOfString(String(text || ""), { width });
}

function drawCenteredBlock(doc, text, y, margin, contentWidth, font, fontSize, color, maxHeight) {
  const h = Math.min(
    textBlockHeight(doc, text, contentWidth, font, fontSize),
    maxHeight || 120
  );
  doc.font(font).fontSize(fontSize).fillColor(color);
  doc.text(String(text), margin, y, {
    width: contentWidth,
    align: "center",
    height: h,
    lineGap: 2,
  });
  return y + h;
}

function sonDaughterWord(info) {
  const g = String(info.gender || info.Gender || "").toLowerCase();
  if (g.startsWith("f") || g === "girl" || g === "female") {
    return { child: "Daughter", pronoun: "her" };
  }
  if (g.startsWith("m") || g === "boy" || g === "male") {
    return { child: "Son", pronoun: "his" };
  }
  return { child: "Son/Daughter", pronoun: "his/her" };
}

function achievementLevelLabel(certType, info) {
  if (info.examLevel === "L2" || certType === "l2") return "Advance Level";
  if (info.examLevel === "L1" || certType === "l1") return "Basic Level";

  const label = String(info.levelLabel || "");
  if (/advance|advanced|level\s*2/i.test(label)) return "Advance Level";
  if (/basic|level\s*1/i.test(label)) return "Basic Level";
  if (label && !/^prize$/i.test(label) && !/^participation$/i.test(label)) {
    if (label.includes("Advance")) return "Advance Level";
    if (label.includes("Basic")) return "Basic Level";
  }

  const sub = String(
    info.subject || info.subjectLabel || info.examLabel || ""
  ).toUpperCase();
  if (/L2|OL2|KD2|KGL2/.test(sub)) return "Advance Level";
  if (/L1|OL1|KD1|KGL1/.test(sub)) return "Basic Level";

  return "Basic Level";
}

function stripHonorific(name, titles = ["Mr", "Mrs", "Ms", "Dr"]) {
  let n = String(name || "—").trim();
  for (const t of titles) {
    n = n.replace(new RegExp(`^${t}\\.?\\s+`, "i"), "");
  }
  return n || "—";
}

function formatHeldOnDate(info) {
  const raw = info.examDate || info.heldOn || "";
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime()) && /^\d{4}-\d{2}-\d{2}/.test(String(raw))) {
      return d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    return String(raw);
  }
  if (info.calendarYear || info.session) return String(info.calendarYear || info.session);
  return new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function scoreDisplay(info) {
  const scoreRaw = info.score;
  const pctRaw = info.percentage;
  const hasScore = scoreRaw !== "" && scoreRaw != null;
  const hasPct = pctRaw !== "" && pctRaw != null;

  if (!hasScore && !hasPct) return "—";

  const parseMark = (v) => {
    const n = Number(String(v).replace(/%/g, "").trim());
    return Number.isNaN(n) ? null : n;
  };
  const scoreNum = hasScore ? parseMark(scoreRaw) : null;
  const pctNum = hasPct ? parseMark(pctRaw) : null;

  if (hasScore && hasPct && scoreNum != null && pctNum != null) {
    if (scoreNum === pctNum) return `${pctNum}%`;
    return `${scoreRaw} (${pctRaw}%)`;
  }
  if (hasPct) {
    const s = String(pctRaw);
    return s.includes("%") ? s : `${s}%`;
  }
  return String(scoreRaw);
}

/** Exam conduct date only (not academic session). */
function formatExamConductDate(info) {
  const raw = info.examDate || info.heldOn;
  if (!raw) return null;
  const s = String(raw).trim();
  if (/\d{4}\s*[-–]\s*\d{4}/.test(s) && !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
  }
  return s;
}

function drawCertificateFrame(doc, W, H, margin) {
  const navy = CERT.title;
  const gold = CERT.accent;
  const contentWidth = W - 2 * margin;
  const innerBottomLine = H - margin - 18;
  const inner = margin + 8;

  doc.rect(0, 0, W, H).fill("#ffffff");
  doc.rect(inner, inner, contentWidth - 16, H - 2 * margin - 16).fill(CERT.paper);
  doc.lineWidth(3.5).strokeColor(navy);
  doc.rect(margin, margin, contentWidth, H - 2 * margin).stroke();
  doc.lineWidth(1.2).strokeColor(gold);
  doc.rect(margin + 6, margin + 6, contentWidth - 12, H - 2 * margin - 12).stroke();
  doc.lineWidth(1.5).strokeColor(gold);
  doc.moveTo(margin + 28, margin + 20).lineTo(W - margin - 28, margin + 20).stroke();
  doc.moveTo(margin + 28, innerBottomLine).lineTo(W - margin - 28, innerBottomLine).stroke();

  return { contentWidth, innerBottomLine };
}

function footerLayoutMetrics(W, H, margin) {
  const contentWidth = W - 2 * margin;
  const innerBottomLine = H - margin - 18;
  const footerY = innerBottomLine - 12;
  const sigY = footerY - 44;
  return { contentWidth, innerBottomLine, footerY, sigY };
}

function drawCertificateHeader(doc, margin, contentWidth, W, subtitle, startY) {
  const gold = CERT.accent;
  let y = startY;

  const logoPath = path.join(__dirname, "..", "assets", "logo.png");
  if (fs.existsSync(logoPath)) {
    doc.image(logoPath, W / 2 - 55, y, { width: 110 });
    y += 58;
  }

  doc.font(CERT.fontBold).fontSize(CERT.brandSize).fillColor(CERT.title);
  doc.text("IQ NEXUS", margin, y, { width: contentWidth, align: "center", lineBreak: false });
  y += 18;

  doc.font(CERT.fontItalic).fontSize(CERT.taglineSize).fillColor(CERT.muted);
  doc.text("Registered Organization By Govt. of India", margin, y, {
    width: contentWidth,
    align: "center",
    lineBreak: false,
  });
  y += 14;

  doc.font(CERT.fontBody).fontSize(CERT.taglineSize).fillColor(CERT.muted);
  doc.text("INTERNATIONAL OLYMPIAD EXAMINATIONS", margin, y, {
    width: contentWidth,
    align: "center",
    lineBreak: false,
  });
  y += 20;

  doc.font(CERT.fontBold).fontSize(CERT.titleMain).fillColor(CERT.title);
  doc.text("CERTIFICATE", margin, y, { width: contentWidth, align: "center", lineBreak: false });
  y += 28;

  doc.font(CERT.fontBold).fontSize(CERT.titleSub).fillColor(CERT.muted);
  doc.text(subtitle, margin, y, { width: contentWidth, align: "center", lineBreak: false });
  y += 16;

  const lineCenter = W / 2;
  doc.lineWidth(1.2).strokeColor(gold);
  doc.moveTo(lineCenter - 110, y).lineTo(lineCenter + 110, y).stroke();
  y += 18;

  return y;
}

function drawSignaturesAndFooter(doc, info, layout, pageMeta) {
  const W = doc.page.width;
  const { margin, contentWidth, innerBottomLine } = layout;
  const darkGray = "#222222";
  const medGray = "#555555";
  const studentName = studentDisplayName(info);
  const pageNum = pageMeta.pageNumber || 1;
  const pageTotal = pageMeta.pageTotal || 1;

  const footerY = innerBottomLine - 12;
  const sigY = footerY - 44;
  const sigLineW = 140;

  doc.lineWidth(0.5).strokeColor(darkGray);

  const leftSigX = margin + 48;
  doc.moveTo(leftSigX, sigY).lineTo(leftSigX + sigLineW, sigY).stroke();
  doc.font(CERT.fontBold).fontSize(9).fillColor(darkGray);
  doc.text("Exam Incharge", leftSigX, sigY + 5, { width: sigLineW, align: "center", lineBreak: false });
  doc.font(CERT.fontBody).fontSize(7.5).fillColor(medGray);
  doc.text("(Signature & Stamp)", leftSigX, sigY + 16, { width: sigLineW, align: "center", lineBreak: false });

  const centerSigX = W / 2 - sigLineW / 2;
  doc.moveTo(centerSigX, sigY).lineTo(centerSigX + sigLineW, sigY).stroke();
  doc.font(CERT.fontBold).fontSize(9).fillColor(darkGray);
  doc.text(studentName, centerSigX, sigY + 5, { width: sigLineW, align: "center", lineBreak: false });
  doc.font(CERT.fontBody).fontSize(7.5).fillColor(medGray);
  doc.text("(Student)", centerSigX, sigY + 16, { width: sigLineW, align: "center", lineBreak: false });

  const rightSigX = W - margin - 48 - sigLineW;
  doc.moveTo(rightSigX, sigY).lineTo(rightSigX + sigLineW, sigY).stroke();
  doc.font(CERT.fontBold).fontSize(9).fillColor(darkGray);
  doc.text("Director", rightSigX, sigY + 5, { width: sigLineW, align: "center", lineBreak: false });
  doc.font(CERT.fontBody).fontSize(7.5).fillColor(medGray);
  doc.text("(IQ Nexus)", rightSigX, sigY + 16, { width: sigLineW, align: "center", lineBreak: false });

  const footerText = `© ${new Date().getFullYear()} IQ NEXUS — All Rights Reserved.    Page ${pageNum} of ${pageTotal}`;
  doc.font(CERT.fontItalic).fontSize(7).fillColor(medGray);
  doc.text(footerText, margin, footerY, {
    width: contentWidth,
    align: "center",
    lineBreak: false,
    height: 8,
  });

  return sigY;
}

const ACH_LINE_HEIGHT = CERT.lineStep;
const ACH_BODY_INSET = CERT.bodyInset;

function drawDottedBaseline(doc, x1, x2, baselineY) {
  doc.save();
  doc.lineWidth(0.65);
  doc.dash(1.5, { space: 3 });
  doc.strokeColor("#333333");
  doc.moveTo(x1, baselineY).lineTo(x2, baselineY).stroke();
  doc.undash();
  doc.restore();
}

function drawCenteredValueOnDots(doc, x1, x2, y, value, fontSize, { upper = true } = {}) {
  const baselineY = y + fontSize + 2;
  if (x2 - x1 > 8) drawDottedBaseline(doc, x1, x2, baselineY);
  doc.font(CERT.fontBold).fontSize(fontSize).fillColor(CERT.ink);
  doc.text(formatCertField(value, { upper }), x1 + 2, y - 1, {
    width: Math.max(0, x2 - x1 - 4),
    align: "center",
    lineBreak: false,
  });
}

/** One line: prefix + dotted field (value centered) filling to suffix at right. */
function drawAchievementLine(
  doc,
  y,
  margin,
  contentWidth,
  prefix,
  value,
  suffix,
  fontSize = CERT.bodySize,
  fieldOpts = {}
) {
  const x = margin + ACH_BODY_INSET;
  const right = margin + contentWidth - ACH_BODY_INSET;

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  doc.text(prefix, x, y, { lineBreak: false });
  const prefixW = doc.widthOfString(prefix);
  const suffixW = suffix ? doc.widthOfString(suffix) : 0;
  const fieldStart = x + prefixW + 2;
  const fieldEnd = right - suffixW;

  drawCenteredValueOnDots(doc, fieldStart, fieldEnd, y, value, fontSize, fieldOpts);

  if (suffix) {
    doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
    doc.text(suffix, fieldEnd + 1, y, { lineBreak: false });
  }

  return y + ACH_LINE_HEIGHT;
}

function drawAchievementParentsLine(
  doc,
  y,
  margin,
  contentWidth,
  child,
  father,
  mother,
  fontSize = CERT.bodySize
) {
  const x = margin + ACH_BODY_INSET;
  const right = margin + contentWidth - ACH_BODY_INSET;
  const suffix = ",";

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  const p1 = `${child} of Mr `;
  doc.text(p1, x, y, { lineBreak: false });
  let cx = x + doc.widthOfString(p1);
  const midLabel = " & Mrs ";
  const suffixW = doc.widthOfString(suffix);
  const tail = right - suffixW;
  const midW = doc.widthOfString(midLabel);
  const half = (tail - cx - midW) / 2;

  drawCenteredValueOnDots(doc, cx, cx + half, y, father, fontSize);
  cx += half;
  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  doc.text(midLabel, cx, y, { lineBreak: false });
  cx += midW;
  drawCenteredValueOnDots(doc, cx, tail, y, mother, fontSize);
  doc.text(suffix, tail + 1, y, { lineBreak: false });

  return y + ACH_LINE_HEIGHT;
}

function drawAchievementStudyLine(
  doc,
  y,
  margin,
  contentWidth,
  cls,
  sec,
  school,
  fontSize = CERT.bodySize
) {
  const x = margin + ACH_BODY_INSET;
  const right = margin + contentWidth - ACH_BODY_INSET;
  const suffix = ",";

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  const prefix = `studying in Class ${cls} Sec. ${sec} of School `;
  doc.text(prefix, x, y, { lineBreak: false });
  const fieldStart = x + doc.widthOfString(prefix);
  const fieldEnd = right - doc.widthOfString(suffix);
  drawCenteredValueOnDots(doc, fieldStart, fieldEnd, y, school, fontSize);
  doc.text(suffix, fieldEnd + 1, y, { lineBreak: false });

  return y + ACH_LINE_HEIGHT;
}

function drawAchievementScoreLine(
  doc,
  y,
  margin,
  contentWidth,
  score,
  level,
  subject,
  examDate,
  fontSize = CERT.bodySize
) {
  const x = margin + ACH_BODY_INSET;
  const right = margin + contentWidth - ACH_BODY_INSET;
  const suffix = ".";

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  const head = "has secured ";
  doc.text(head, x, y, { lineBreak: false });
  let cx = x + doc.widthOfString(head);

  const scoreW = 76;
  drawCenteredValueOnDots(doc, cx, cx + scoreW, y, score, fontSize, { upper: false });
  cx += scoreW;

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  const mid = ` in the ${level} of ${subject} held on `;
  doc.text(mid, cx, y, { lineBreak: false });
  cx += doc.widthOfString(mid);

  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  const dateEnd = right - doc.widthOfString(suffix);
  if (dateEnd > cx + 48) {
    drawCenteredValueOnDots(doc, cx, dateEnd, y, examDate || "—", fontSize, { upper: false });
  } else {
    doc.font(CERT.fontBold).fontSize(fontSize).fillColor(CERT.ink);
    doc.text(formatCertField(examDate || "—", { upper: false }), cx, y, { lineBreak: false });
  }
  doc.text(suffix, right - doc.widthOfString(suffix) + 1, y, { lineBreak: false });

  return y + ACH_LINE_HEIGHT;
}

function drawAchievementClosingLine(doc, y, margin, contentWidth, pronoun, fontSize = CERT.closingSize) {
  const x = margin + ACH_BODY_INSET;
  const width = contentWidth - ACH_BODY_INSET * 2;
  const text = `This certificate is awarded for ${pronoun} distinctive performance.`;
  doc.font(CERT.fontBody).fontSize(fontSize).fillColor(CERT.body);
  doc.text(text, x, y, { width, align: "left", lineGap: 4, lineBreak: false });
  return y + ACH_LINE_HEIGHT + 10;
}

function drawAchievementMetaBlock(doc, y, margin, contentWidth, info) {
  const special =
    info.specialAchievement ||
    info.prize ||
    (info.nationalRank ? `National Rank ${info.nationalRank}` : "") ||
    "—";
  const roll = studentRoll(info) || "—";
  y = drawAchievementLine(doc, y, margin, contentWidth, "Special Achievement", special, "", CERT.metaSize, {
    upper: false,
  });
  y = drawAchievementLine(doc, y, margin, contentWidth, "Roll No.", roll, "", CERT.metaSize, {
    upper: false,
  });
  return y + 8;
}

function drawAchievementCertificatePage(doc, info, certType, pageMeta) {
  const W = doc.page.width;
  const H = doc.page.height;
  const margin = 36;
  const { contentWidth, innerBottomLine, sigY } = footerLayoutMetrics(W, H, margin);
  drawCertificateFrame(doc, W, H, margin);
  const layout = { margin, contentWidth, innerBottomLine, sigY };

  const subtitle = certType === "prize" ? "OF MERIT" : "OF ACHIEVEMENT";
  let y = drawCertificateHeader(doc, margin, contentWidth, W, subtitle, margin + 26);

  const studentName = studentDisplayName(info);
  const schoolName = studentSchool(info);
  const father = stripHonorific(info.fatherName || info["Father's Name"] || "—");
  const mother = stripHonorific(info.motherName || info["Mother's Name"] || "—", [
    "Mrs",
    "Ms",
    "Mr",
  ]);
  const cls = info.class || "—";
  const sec = info.section || "—";
  const subject = info.subjectLabel || info.examLabel || info.subject || "Olympiad";
  const level = achievementLevelLabel(certType, info);
  const { child, pronoun } = sonDaughterWord(info);
  const examDate = formatExamConductDate(info) || "—";

  y += 8;
  y = drawAchievementLine(
    doc,
    y,
    margin,
    contentWidth,
    "This is to certify that ",
    studentName,
    ","
  );
  y = drawAchievementParentsLine(doc, y, margin, contentWidth, child, father, mother);
  y = drawAchievementStudyLine(doc, y, margin, contentWidth, cls, sec, schoolName);
  y = drawAchievementScoreLine(
    doc,
    y,
    margin,
    contentWidth,
    scoreDisplay(info),
    level,
    subject,
    examDate
  );
  y = drawAchievementClosingLine(doc, y, margin, contentWidth, pronoun);
  y = drawAchievementMetaBlock(doc, y, margin, contentWidth, info);

  drawSignaturesAndFooter(doc, info, layout, pageMeta);
}

function drawParticipationCertificatePage(doc, info, pageMeta) {
  const copy = certCopy("participation", info);
  const W = doc.page.width;
  const H = doc.page.height;
  const margin = 36;

  const { contentWidth, innerBottomLine, sigY } = footerLayoutMetrics(W, H, margin);
  drawCertificateFrame(doc, W, H, margin);
  const layout = { margin, contentWidth, innerBottomLine, sigY };

  const studentName = studentDisplayName(info);
  const schoolName = studentSchool(info);
  let y = drawCertificateHeader(doc, margin, contentWidth, W, copy.subtitle, margin + 32);

  const lineCenter = W / 2;
  doc.font(CERT.fontBody).fontSize(14).fillColor(CERT.muted);
  doc.text("This certificate is proudly presented to", margin, y, {
    width: contentWidth,
    align: "center",
    lineBreak: false,
  });
  y += 24;

  const nameUpper = formatCertField(studentName);
  let nameSize = nameUpper.length > 28 ? 22 : nameUpper.length > 22 ? 24 : 26;
  while (
    nameSize >= 16 &&
    textBlockHeight(doc, nameUpper, contentWidth, CERT.fontBold, nameSize) > 52
  ) {
    nameSize -= 2;
  }
  y = drawCenteredBlock(
    doc,
    nameUpper,
    y,
    margin,
    contentWidth,
    CERT.fontBold,
    nameSize,
    CERT.ink,
    52
  );
  y += 8;

  doc.lineWidth(0.5).strokeColor(CERT.accent);
  doc.moveTo(lineCenter - 110, y).lineTo(lineCenter + 110, y).stroke();
  y += 14;

  if (y < sigY - 50) {
    y = drawCenteredBlock(
      doc,
      copy.body1,
      y,
      margin + 60,
      contentWidth - 120,
      CERT.fontBody,
      13,
      CERT.body,
      36
    );
    y += 4;
    y = drawCenteredBlock(
      doc,
      `conducted by IQ Nexus at ${schoolName}.`,
      y,
      margin + 60,
      contentWidth - 120,
      CERT.fontBody,
      13,
      CERT.body,
      28
    );
  }

  const classLine = [info.class, info.section].filter(Boolean).join(" - ");
  if (classLine && y < sigY - 28) {
    y = drawCenteredBlock(
      doc,
      `Class / Section: ${classLine}`,
      y,
      margin,
      contentWidth,
      CERT.fontBody,
      12,
      CERT.muted,
      20
    );
  }
  if (copy.sessionLine && y < sigY - 18) {
    drawCenteredBlock(
      doc,
      copy.sessionLine,
      y,
      margin,
      contentWidth,
      CERT.fontItalic,
      11,
      CERT.muted,
      18
    );
  }

  drawSignaturesAndFooter(doc, info, layout, pageMeta);
}

async function getMongoBucket() {
  const dbName = process.env.DATABASE_NAME;
  const client = await MongoClient.connect(mongoURI);
  const db = client.db(dbName);
  return { bucket: new GridFSBucket(db, { bucketName: CERT_BUCKET }), client, db };
}

function studentDisplayName(info) {
  return info["Student's Name"] || info.studentName || info.name || "Student";
}

function studentSchool(info) {
  return info["School"] || info.schoolName || info.school || "their school";
}

function studentMob(info) {
  return String(info["Mob No"] || info.mobNo || info.mobile || "").trim();
}

function studentRoll(info) {
  return String(info.rollNo || info["Roll No"] || "").trim();
}

export function buildCertFilename(type, info) {
  const certType = normalizeCertType(type);
  const mob = studentMob(info).replace(/\D/g, "") || "unknown";
  const roll = studentRoll(info).replace(/[^\w.-]/g, "") || "noroll";
  return `${certType}_${mob}_${roll}.pdf`;
}

export function allocateCertificateId() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  return `IQN-${year}-${suffix}`;
}

/** A4 landscape — participation appreciation or formal achievement (L1/L2/prize). */
export function drawCertificatePage(doc, info, type, pageMeta = {}) {
  drawDesignedCertificate(doc, info, normalizeCertType(type), pageMeta);
}

async function generatePDF(info, outputPath, type) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ ...PDF_PAGE });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);
    drawCertificatePage(doc, info, type, { pageNumber: 1, pageTotal: 1 });
    doc.end();
    stream.on("finish", () => resolve(outputPath));
    stream.on("error", reject);
  });
}

export async function generateBulkPdfBuffer(students, type) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      ...PDF_PAGE,
      autoFirstPage: false,
    });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const total = students.length || 1;
    if (!students.length) {
      doc.addPage({ ...PDF_PAGE });
      doc.font("Helvetica").fontSize(14).text("No students found for certificate generation.", 50, 50);
    } else {
      students.forEach((info, idx) => {
        doc.addPage({ ...PDF_PAGE });
        drawCertificatePage(doc, info, type, {
          pageNumber: idx + 1,
          pageTotal: total,
        });
      });
    }
    doc.end();
  });
}

/** Simple Excel list (no rank columns) */
export function generateBulkExcelBuffer(students, type, filterMeta = {}) {
  const school =
    filterMeta.schoolName || students[0]?.schoolName || students[0]?.School || "";
  const session = filterMeta.calendarYear || filterMeta.session || "";

  const aoa = [
    ["IQ NEXUS — Certificate of Appreciation Export"],
    [`School: ${school}`],
    [`Session: ${session}`],
    [`Generated: ${new Date().toLocaleString("en-IN")}`],
    [],
  ];

  const columns = ["Page", "Roll No", "Student Name", "School", "Class", "Section", "Mobile"];

  students.forEach((s, idx) => {
    const page = Math.floor(idx / EXCEL_ROWS_PER_PAGE) + 1;
    if (idx % EXCEL_ROWS_PER_PAGE === 0) {
      aoa.push([`--- Page ${page} ---  School: ${studentSchool(s) || school}`]);
      aoa.push(columns);
    }
    aoa.push([
      page,
      s.rollNo || "",
      studentDisplayName(s),
      studentSchool(s),
      s.class || "",
      s.section || "",
      studentMob(s),
    ]);
  });

  if (!students.length) {
    aoa.push(columns);
    aoa.push(["", "No students found"]);
  }

  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet(aoa);
  ws["!cols"] = columns.map(() => ({ wch: 18 }));
  xlsx.utils.book_append_sheet(wb, ws, "Certificates");
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
}

async function generateAndUploadDocument(info, type, { force = false } = {}) {
  const certType = normalizeCertType(type);
  if (certType === "admitCard") {
    throw new Error("Use admit-card endpoints for admit cards");
  }
  if (!CERT_TYPES.includes(certType)) {
    throw new Error(`Invalid certificate type: ${type}`);
  }

  const fileName = buildCertFilename(certType, info);
  const outputDir = path.join(__dirname, "outputs");
  const outputPath = path.join(outputDir, fileName);
  let client = null;

  try {
    const result = await getMongoBucket();
    const bucket = result.bucket;
    client = result.client;

    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

    const existingFile = await bucket.find({ filename: fileName }).toArray();
    if (existingFile.length > 0 && !force) {
      return {
        fileName,
        certificateId: existingFile[0]?.metadata?.certificateId || null,
      };
    }

    let certificateId = existingFile[0]?.metadata?.certificateId;
    if (!certificateId || force) {
      certificateId = info.certificateId || allocateCertificateId();
    }
    const infoWithId = { ...info, certificateId };

    for (const f of existingFile) {
      try {
        await bucket.delete(f._id);
      } catch {
        /* ignore */
      }
    }
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

    await generatePDF(infoWithId, outputPath, certType);

    await new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(outputPath);
      const uploadStream = bucket.openUploadStream(fileName, {
        metadata: {
          type: certType,
          mobNo: studentMob(info),
          rollNo: studentRoll(info),
          studentName: studentDisplayName(info),
          schoolCode: info.schoolCode || null,
          certificateId,
          session: info.session || info.calendarYear || "",
          subject: info.subjectLabel || info.subject || "",
          createdAt: new Date(),
        },
      });
      readStream.pipe(uploadStream);
      uploadStream.on("finish", () => resolve(fileName));
      uploadStream.on("error", reject);
    });

    return { fileName, certificateId };
  } finally {
    if (client) {
      try {
        client.close();
      } catch {
        /* ignore */
      }
    }
  }
}

async function fetchImage(type, nameOrFileHint, res, { mobNo, rollNo } = {}) {
  const certType = normalizeCertType(type);
  if (certType === "admitCard") {
    return res.status(400).json({ error: "Use admit-card endpoints for admit cards" });
  }

  let client = null;
  try {
    const result = await getMongoBucket();
    const bucket = result.bucket;
    client = result.client;

    let files = [];
    if (mobNo || rollNo) {
      const metaQuery = { "metadata.type": certType };
      if (mobNo) metaQuery["metadata.mobNo"] = String(mobNo);
      if (rollNo) metaQuery["metadata.rollNo"] = String(rollNo);
      files = await bucket.find(metaQuery).sort({ uploadDate: -1 }).limit(1).toArray();
    }

    if (files.length === 0 && nameOrFileHint) {
      const candidates = [
        buildCertFilename(certType, { "Mob No": mobNo, rollNo, "Student's Name": nameOrFileHint }),
        `certificate_${nameOrFileHint}.pdf`,
        `participation_${nameOrFileHint}.pdf`,
      ];
      for (const fn of candidates) {
        const found = await bucket.find({ filename: fn }).toArray();
        if (found.length) {
          files = found;
          break;
        }
      }
    }

    if (files.length === 0) {
      client.close();
      return res.status(404).json({ error: "File not found" });
    }

    const file = files[0];
    const downloadStream = bucket.openDownloadStream(file._id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${file.filename}"`);
    downloadStream.on("end", () => client.close());
    downloadStream.on("error", () => {
      client.close();
      if (!res.headersSent) res.status(500).json({ error: "Error retrieving file" });
    });
    downloadStream.pipe(res);
  } catch (error) {
    if (client)
      try {
        client.close();
      } catch {
        /* ignore */
      }
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error", details: error.message });
    }
  }
}

export async function deleteStoredCertificate({ mobNo, type, certificateId }) {
  const certType = type ? normalizeCertType(type) : null;
  const result = await getMongoBucket();
  const bucket = result.bucket;
  const client = result.client;
  try {
    const query = {};
    if (certificateId) {
      query["metadata.certificateId"] = String(certificateId).trim();
    } else {
      if (!mobNo) throw new Error("mobNo or certificateId is required");
      query["metadata.mobNo"] = String(mobNo).trim();
      if (certType) query["metadata.type"] = certType;
    }
    const files = await bucket.find(query).toArray();
    if (!files.length) return { deleted: 0 };
    for (const f of files) {
      try {
        await bucket.delete(f._id);
      } catch {
        /* ignore */
      }
    }
    const fileName = buildCertFilename(
      certType || files[0]?.metadata?.type || "participation",
      {
        mobNo: mobNo || files[0]?.metadata?.mobNo,
        rollNo: files[0]?.metadata?.rollNo,
      }
    );
    const outputPath = path.join(__dirname, "outputs", fileName);
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    return { deleted: files.length };
  } finally {
    if (client)
      try {
        client.close();
      } catch {
        /* ignore */
      }
  }
}

export async function lookupCertificateVerification(certificateId) {
  const id = String(certificateId || "").trim();
  if (!id) return null;
  const result = await getMongoBucket();
  const bucket = result.bucket;
  const client = result.client;
  try {
    const files = await bucket
      .find({ "metadata.certificateId": id })
      .sort({ uploadDate: -1 })
      .limit(1)
      .toArray();
    if (!files.length) return null;
    const meta = files[0].metadata || {};
    return {
      certificateId: meta.certificateId,
      studentName: meta.studentName,
      type: meta.type,
      mobNo: meta.mobNo,
      rollNo: meta.rollNo,
      schoolCode: meta.schoolCode,
      session: meta.session,
      subject: meta.subject,
      createdAt: meta.createdAt || files[0].uploadDate,
    };
  } finally {
    if (client)
      try {
        client.close();
      } catch {
        /* ignore */
      }
  }
}

export { generateAndUploadDocument, fetchImage, generatePDF };
