import fs from "fs";
import path from "path";
import QRCode from "qrcode";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * All coordinates below are in "design pixels" taken from the reference image
 * (1490 x 1054). The page is scaled once, so A4 landscape fits exactly.
 */
const DW = 1490;
const DH = 1054;

const C = {
  navy: "#10215e",
  navyDark: "#0a1642",
  gold: "#c8962a",
  goldLight: "#f1d27a",
  goldText: "#f6e3a0",
  brown: "#9a5b12",
  ink: "#10215e",
  white: "#ffffff",
};

const F = {
  regular: "Times-Roman",
  bold: "Times-Bold",
  italic: "Times-Italic",
  boldItalic: "Times-BoldItalic",
};

const LOGO_PATH = path.join(__dirname, "..", "assets", "logo.png");
// Optional script font for the student name (e.g. Great Vibes). Falls back to Times-BoldItalic.
const SCRIPT_FONT_PATH = path.join(__dirname, "..", "assets", "fonts", "GreatVibes-Regular.ttf");

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function measure(doc, text, font, size, sp = 0) {
  doc.font(font).fontSize(size);
  return doc.widthOfString(text) + sp * Math.max(0, text.length - 1);
}

/** Shrink letter-spacing first, then font size, until text fits maxW. */
function fit(doc, text, font, size, sp, maxW) {
  let s = size;
  let g = sp;
  while (maxW && measure(doc, text, font, s, g) > maxW) {
    if (g > 1) g -= 0.5;
    else if (s > 10) s -= 1;
    else break;
  }
  return { size: s, sp: g };
}

/** Draw text centred on (cx, cy) — cy is the visual middle of the line. */
function centerText(doc, text, cx, cy, { font = F.regular, size = 24, color = C.ink, sp = 0, maxW } = {}) {
  const str = String(text ?? "");
  const f = fit(doc, str, font, size, sp, maxW);
  const w = measure(doc, str, font, f.size, f.sp);
  doc.font(font).fontSize(f.size).fillColor(color);
  doc.text(str, cx - w / 2, cy - f.size * 0.4, { lineBreak: false, characterSpacing: f.sp });
}

/** Draw mixed regular/bold runs on one centred line. */
function centerRuns(doc, runs, cx, cy, size, maxW) {
  let s = size;
  const total = () =>
    runs.reduce((a, r) => a + measure(doc, r.t, r.font, s), 0);
  while (maxW && total() > maxW && s > 12) s -= 1;
  let x = cx - total() / 2;
  for (const r of runs) {
    doc.font(r.font).fontSize(s).fillColor(r.color || C.ink);
    doc.text(r.t, x, cy - s * 0.4, { lineBreak: false });
    x += measure(doc, r.t, r.font, s);
  }
}

function starPoints(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return pts;
}

function star(doc, cx, cy, r, color = C.gold) {
  doc.polygon(...starPoints(cx, cy, r)).fill(color);
}

function diamond(doc, cx, cy, r, color = C.gold) {
  doc.polygon([cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]).fill(color);
}

function hLine(doc, x1, x2, y, w = 2, color = C.gold) {
  doc.lineWidth(w).strokeColor(color).moveTo(x1, y).lineTo(x2, y).stroke();
}

/* ------------------------------------------------------------------ */
/* decorative pieces                                                   */
/* ------------------------------------------------------------------ */

function drawFrame(doc) {
  doc.rect(0, 0, DW, DH).fill(C.white);

  doc.lineWidth(3).strokeColor(C.gold).rect(10, 10, DW - 20, DH - 20).stroke();
  doc.lineWidth(10).strokeColor(C.navy).rect(24, 24, DW - 48, DH - 48).stroke();
  doc.lineWidth(2).strokeColor(C.gold).rect(36, 36, DW - 72, DH - 72).stroke();

  // corner arcs + diamonds
  const r = 76;
  const corners = [
    { cx: 46, cy: 46, sx: 1, sy: 1 },
    { cx: DW - 46, cy: 46, sx: -1, sy: 1 },
    { cx: 46, cy: DH - 46, sx: 1, sy: -1 },
    { cx: DW - 46, cy: DH - 46, sx: -1, sy: -1 },
  ];
  for (const { cx, cy, sx, sy } of corners) {
    const sweep = sx * sy > 0 ? 1 : 0;
    doc
      .lineWidth(2)
      .strokeColor(C.gold)
      .path(`M ${cx + sx * r} ${cy} A ${r} ${r} 0 0 ${sweep} ${cx} ${cy + sy * r}`)
      .stroke();
    diamond(doc, cx + sx * 4, cy + sy * 4, 9);
  }

  // scattered stars
  star(doc, 306, 88, 10);
  star(doc, 246, 146, 15);
  star(doc, 181, 212, 9);
  star(doc, 1183, 88, 9);
  star(doc, 1243, 145, 15);
  star(doc, 1308, 212, 9);
}

function drawHeader(doc, bannerText) {
  const cx = DW / 2;

  if (fs.existsSync(LOGO_PATH)) {
    doc.image(LOGO_PATH, cx - 210, 44, { fit: [420, 118], align: "center", valign: "center" });
  } else {
    centerText(doc, "IQNEXUS", cx, 100, { font: F.bold, size: 70, color: C.navy, sp: 2 });
  }

  // tagline with gold side lines
  centerText(doc, "CHALLENGING MINDS, BUILDING FUTURES", cx, 172, {
    font: F.bold, size: 17, color: C.navy, sp: 3,
  });
  const tagW = measure(doc, "CHALLENGING MINDS, BUILDING FUTURES", F.bold, 17, 3);
  hLine(doc, cx - tagW / 2 - 70, cx - tagW / 2 - 14, 172, 1.5);
  hLine(doc, cx + tagW / 2 + 14, cx + tagW / 2 + 70, 172, 1.5);

  // banner ribbon
  const pts = [
    [288, 193], [1202, 193], [1176, 230], [1202, 267], [288, 267], [314, 230],
  ];
  const grad = doc.linearGradient(0, 193, 0, 267);
  grad.stop(0, "#1a2f7a").stop(1, C.navyDark);
  doc.polygon(...pts).fill(grad);
  doc.lineWidth(4).strokeColor(C.gold).polygon(...pts).stroke();
  hLine(doc, 340, 1150, 201, 1);
  hLine(doc, 340, 1150, 259, 1);

  centerText(doc, bannerText, cx, 231, {
    font: F.bold, size: 44, color: C.goldText, sp: 4, maxW: 800,
  });
}

function drawBookIcon(doc, cx, cy) {
  doc.lineWidth(3).strokeColor(C.gold).circle(cx, cy, 26).stroke();
  doc.lineWidth(2.2).strokeColor(C.gold);
  doc.polygon([cx - 16, cy - 11], [cx, cy - 6], [cx, cy + 12], [cx - 16, cy + 8]).stroke();
  doc.polygon([cx + 16, cy - 11], [cx, cy - 6], [cx, cy + 12], [cx + 16, cy + 8]).stroke();
}

function drawStarIcon(doc, cx, cy) {
  doc.lineWidth(3).strokeColor(C.gold).circle(cx, cy, 26).stroke();
  star(doc, cx, cy + 1, 14);
}

function drawTrophyEmblem(doc, cx, cy) {
  doc.circle(cx, cy, 78).fill(C.gold);
  doc.circle(cx, cy, 73).fill(C.white);
  doc.circle(cx, cy, 70).fill(C.navy);

  doc.save();
  doc.translate(cx, cy + 6);
  doc.scale(1.25);
  // handles
  doc.lineWidth(4).strokeColor(C.goldLight);
  doc.path("M -22 -24 C -42 -24 -40 -2 -17 4").stroke();
  doc.path("M 22 -24 C 42 -24 40 -2 17 4").stroke();
  // cup
  doc.path("M -23 -32 L 23 -32 L 23 -8 C 23 10 11 19 0 19 C -11 19 -23 10 -23 -8 Z").fill(C.goldLight);
  // stem + base
  doc.rect(-4, 19, 8, 14).fill(C.goldLight);
  doc.rect(-17, 33, 34, 8).fill(C.gold);
  // stars above the cup
  star(doc, -17, -46, 6, C.goldLight);
  star(doc, 0, -52, 7, C.goldLight);
  star(doc, 17, -46, 6, C.goldLight);
  doc.restore();
}

function drawRankSection(doc, info) {
  const fmt = (v) => {
    const s = String(v ?? "").trim();
    if (!s) return "—";
    return /^\d+$/.test(s) ? s.padStart(2, "0") : s;
  };
  const ranks = [
    ["National Rank", fmt(info.nationalRank), 412],
    ["City Rank", fmt(info.cityRank), 744],
    ["Class Rank", fmt(info.classRank), 1078],
  ];
  if (ranks.every((r) => r[1] === "—")) return;

  hLine(doc, 234, 512, 752, 1.5);
  hLine(doc, 976, 1255, 752, 1.5);

  const pts = [[510, 752], [534, 731], [954, 731], [978, 752], [954, 773], [534, 773]];
  const g = doc.linearGradient(0, 731, 0, 773);
  g.stop(0, "#f8e39a").stop(1, "#d9a92f");
  doc.polygon(...pts).fill(g);
  doc.lineWidth(1.5).strokeColor(C.gold).polygon(...pts).stroke();
  centerText(doc, "RANK & RECOGNITION", 744, 752, { font: F.bold, size: 30, color: C.navy, sp: 1.5 });

  for (const [label, value, x] of ranks) {
    centerText(doc, label, x, 788, { font: F.bold, size: 28, color: C.navy });
    centerText(doc, value, x, 834, { font: F.bold, size: 56, color: C.navy });
  }
  doc.lineWidth(2).strokeColor(C.gold);
  doc.moveTo(580, 792).lineTo(580, 852).stroke();
  doc.moveTo(909, 792).lineTo(909, 852).stroke();
}

function drawQr(doc, info) {
  const x = 697, y = 868, size = 94;
  doc.lineWidth(3).strokeColor(C.gold).roundedRect(x, y, size, size, 8).stroke();

  const id = String(info.certificateId || "").trim();
  if (!id) return;
  const base = String(process.env.CERT_VERIFY_BASE_URL || "").replace(/\/+$/, "");
  const payload = base ? `${base}/verify-certificate/${id}` : id;

  try {
    const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const pad = 8;
    const cell = (size - pad * 2) / n;
    doc.fillColor(C.navyDark);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.modules.get(r, c)) {
          doc.rect(x + pad + c * cell, y + pad + r * cell, cell + 0.25, cell + 0.25);
        }
      }
    }
    doc.fill();
  } catch {
    /* QR is optional */
  }
}

function drawSignaturesAndId(doc, info) {
  hLine(doc, 154, 409, 926, 1.5);
  hLine(doc, 1059, 1314, 926, 1.5);
  centerText(doc, "FOUNDER", 285, 947, { font: F.bold, size: 22, color: C.navy, sp: 4 });
  centerText(doc, "ACADEMIC HEAD", 1195, 947, { font: F.bold, size: 22, color: C.navy, sp: 4 });

  const id = String(info.certificateId || "").trim() || "—";
  doc.roundedRect(522, 964, 445, 38, 19).fillAndStroke(C.white, C.gold);
  centerText(doc, `Certificate ID : ${id}`, 744, 983, { font: F.italic, size: 24, color: C.navy });

  hLine(doc, 420, 487, 986, 1.5);
  diamond(doc, 498, 986, 6);
  diamond(doc, 990, 986, 6);
  hLine(doc, 1001, 1070, 986, 1.5);
}

/* ------------------------------------------------------------------ */
/* main entry                                                          */
/* ------------------------------------------------------------------ */

function subtitleFor(certType) {
  if (certType === "prize") return "OF MERIT";
  if (certType === "participation") return "OF APPRECIATION";
  return "OF ACHIEVEMENT";
}

function levelFor(certType, info) {
  if (certType === "l2" || info.examLevel === "L2") return "Advance Level";
  if (certType === "l1" || info.examLevel === "L1") return "Basic Level";
  return "";
}

export function drawDesignedCertificate(doc, info = {}, certType = "participation") {
  const S = doc.page.width / DW;
  const cx = DW / 2;

  const name = String(info["Student's Name"] || info.studentName || info.name || "Student").trim();
  const school = String(info.School || info.schoolName || info.school || "").trim();
  const city = String(info.city || info.schoolCity || "").trim();
  const schoolFull =
    city && !school.toLowerCase().includes(city.toLowerCase()) ? `${school}, ${city}` : school;
  const cls = info.class || "—";
  const sec = info.section || "—";

  let subject = String(info.subjectLabel || info.examLabel || info.subject || "").trim();
  if (/^all subjects$/i.test(subject)) subject = "";
  const level = levelFor(certType, info);
  const session = String(info.calendarYear || info.session || "").replace(/\s*[-–]\s*/, "–");
  const eventName = `IQNEXUS NATIONAL OLYMPIAD${session ? " " + session : ""}`;

  doc.save();
  doc.scale(S);

  drawFrame(doc);
  drawHeader(doc, `CERTIFICATE ${subtitleFor(certType)}`);

  // "This is to certify that" + name
  centerText(doc, "This is to certify that", cx, 317, { font: F.italic, size: 29, color: C.navy });

  let scriptFont = F.boldItalic;
  let nameSize = 66;
  try {
    if (fs.existsSync(SCRIPT_FONT_PATH)) {
      doc.registerFont("CertScript", SCRIPT_FONT_PATH);
      scriptFont = "CertScript";
      nameSize = 84;
    }
  } catch {
    /* use fallback */
  }
  centerText(doc, name, cx, 372, { font: scriptFont, size: nameSize, color: C.navy, maxW: 800 });

  // gold divider with diamond
  hLine(doc, 440, 733, 421, 1.5);
  hLine(doc, 757, 1050, 421, 1.5);
  diamond(doc, cx, 421, 8);

  // studying line
  centerRuns(
    doc,
    [
      { t: "studying in ", font: F.regular },
      { t: `Class ${cls}, Section ${sec}`, font: F.bold },
      { t: "  of  ", font: F.regular },
      { t: schoolFull || "—", font: F.bold },
    ],
    cx, 447, 27, 1100
  );

  centerText(doc, "has successfully participated in the", cx, 479, {
    font: F.italic, size: 26, color: C.navy,
  });
  centerText(doc, eventName, cx, 514, {
    font: F.bold, size: 32, color: C.navy, sp: 9, maxW: 1150,
  });
  centerText(doc, "We appreciate your enthusiasm, dedication, and passion for learning.", cx, 546, {
    font: F.italic, size: 26, color: C.navy,
  });

  // middle row: subject | trophy | level
  drawTrophyEmblem(doc, cx, 645);

  if (subject) {
    drawBookIcon(doc, 419, 595);
    centerText(doc, "SUBJECT", 427, 636, { font: F.bold, size: 19, color: C.brown, sp: 5 });
    centerText(doc, subject, 427, 676, { font: F.bold, size: 38, color: C.navy, maxW: 330 });
  }
  if (level) {
    drawStarIcon(doc, 1068, 595);
    centerText(doc, "LEVEL", 1068, 636, { font: F.bold, size: 19, color: C.brown, sp: 5 });
    centerText(doc, level, 1068, 676, { font: F.bold, size: 38, color: C.navy, maxW: 330 });
  }

  drawRankSection(doc, info);
  drawQr(doc, info);
  drawSignaturesAndId(doc, info);

  doc.restore();
}