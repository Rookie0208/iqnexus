import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  pdfPerformanceBarText,
  pdfRatingLabelText,
  ratingBandForPercent,
  ratingLegendForPdf,
  sprRowMeta,
  sumTopicScores,
} from "./sprUi";

function examLevelLabel(subject = "") {
  const s = String(subject);
  if (s.includes("L2") || s.includes("Level 2") || s.includes("ADVANCE")) {
    return "ADVANCE LEVEL";
  }
  return "BASIC LEVEL";
}

function attendanceFlags(attendance) {
  const att = String(attendance || "PRESENT").toUpperCase();
  const isAbsent = att === "ABSENT";
  const isDisqualified = att === "DISQUALIFIED";
  return { isAbsent, isDisqualified, isNotPresent: isAbsent || isDisqualified };
}

/**
 * Build and save result card PDF (jsPDF — no html2canvas / oklch).
 * @param {object} result — same shape as /single-result API `data`
 * @param {{ fileName?: string }} options
 */
export async function downloadResultCardPdf(result, options = {}) {
  if (!result) throw new Error("No result data");

  const studentData = result.student || {};
  const resultData = result.result || {};
  const topicPerformance = result.topicPerformance || [];
  const rankVisibility = result.rankVisibility || {
    schoolRank: true,
    zonalRank: true,
    nationalRank: true,
    internationalRank: true,
    classRank: true,
    sectionRank: true,
  };
  const { isAbsent, isDisqualified, isNotPresent } = attendanceFlags(resultData.attendance);

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;
  let y = margin;

  pdf.setDrawColor(26, 54, 93);
  pdf.setLineWidth(0.8);
  pdf.rect(7, 7, pageWidth - 14, pageHeight - 14);
  pdf.setDrawColor(44, 82, 130);
  pdf.setLineWidth(0.3);
  pdf.rect(9, 9, pageWidth - 18, pageHeight - 18);

  let logoBase64 = null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = "/main_logo.png";
    });
    const cvs = document.createElement("canvas");
    cvs.width = img.naturalWidth;
    cvs.height = img.naturalHeight;
    cvs.getContext("2d").drawImage(img, 0, 0);
    logoBase64 = cvs.toDataURL("image/png");
  } catch {
    /* skip logo */
  }

  if (logoBase64) {
    pdf.addImage(logoBase64, "PNG", pageWidth - margin - 32, y, 30, 10);
  }
  const examLabel = (resultData.subject || "EXAM").toUpperCase();
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(26, 54, 93);
  pdf.text(examLabel, margin, y + 5);
  pdf.setFontSize(11);
  pdf.setTextColor(44, 82, 130);
  pdf.text(`${examLevelLabel(resultData.subject)} RESULT`, margin, y + 11);
  y += 15;

  pdf.setDrawColor(201, 168, 76);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 6;

  if (isNotPresent) {
    pdf.setFillColor(240, 240, 240);
    pdf.rect(margin, y, pageWidth - 2 * margin, 12, "F");
    pdf.setDrawColor(0);
    pdf.setLineWidth(0.5);
    pdf.rect(margin, y, pageWidth - 2 * margin, 12, "S");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(0, 0, 0);
    pdf.text(isAbsent ? "ABSENT" : "DISQUALIFIED", pageWidth / 2, y + 6, { align: "center" });
    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(80, 80, 80);
    pdf.text(
      isAbsent
        ? "The student was absent for this examination."
        : "The student has been disqualified from this examination.",
      pageWidth / 2,
      y + 10,
      { align: "center" }
    );
    y += 16;
  }

  const studentRows = [
    ["STUDENT NAME", studentData.studentName?.toUpperCase() || "N/A", "ROLL NO", String(studentData.rollNo || "N/A")],
    ["CLASS", String(studentData.studentClass || "N/A"), "SECTION", String(studentData.section || "N/A")],
    ["SCHOOL", studentData.schoolName?.toUpperCase() || "N/A", "", ""],
  ];
  if (!isNotPresent) {
    studentRows.push(
      [
        "MARK SCORED",
        `${resultData.totalScore ?? 0} / ${resultData.totalMaxScore || resultData.totalMarks || 100}`,
        "PERCENTAGE",
        `${resultData.percentage?.toFixed(1) || 0}%`,
      ],
      [
        "PERCENTILE",
        String(resultData.percentile?.toFixed(1) ?? 0),
        "OVERALL RATING",
        pdfRatingLabelText(result.overallRating) || "N/A",
      ]
    );
  }

  autoTable(pdf, {
    startY: y,
    body: studentRows,
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      lineColor: [44, 82, 130],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
    },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [235, 240, 250], cellWidth: 38 },
      1: { cellWidth: 55 },
      2: { fontStyle: "bold", fillColor: [235, 240, 250], cellWidth: 38 },
      3: { cellWidth: 55 },
    },
    didParseCell: (data) => {
      if (data.row.index === 2 && data.column.index === 1) {
        data.cell.colSpan = 3;
      }
    },
    margin: { left: margin, right: margin },
  });
  y = pdf.lastAutoTable.finalY + 6;

  if (!isNotPresent) {
    const rankItems = [];
    if (rankVisibility.schoolRank && resultData.schoolRank > 0) rankItems.push(["SCHOOL", String(resultData.schoolRank)]);
    if (rankVisibility.classRank && resultData.classRank > 0) rankItems.push(["CLASS", String(resultData.classRank)]);
    if (rankVisibility.sectionRank && resultData.sectionRank > 0) rankItems.push(["SECTION", String(resultData.sectionRank)]);
    if (rankVisibility.zonalRank && resultData.cityRank > 0) rankItems.push(["ZONAL", String(resultData.cityRank)]);
    if (rankVisibility.nationalRank && resultData.nationalRank > 0) rankItems.push(["NATIONAL", String(resultData.nationalRank)]);
    if (rankVisibility.internationalRank && resultData.internationalRank > 0) {
      rankItems.push(["INT'L", String(resultData.internationalRank)]);
    }

    if (rankItems.length > 0) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(26, 54, 93);
      pdf.text("RANKINGS", margin, y);
      y += 1;
      pdf.setDrawColor(0);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 3;

      const boxW = (pageWidth - 2 * margin) / Math.min(rankItems.length, 6);
      rankItems.forEach(([label, value], idx) => {
        const bx = margin + idx * boxW;
        pdf.setDrawColor(44, 82, 130);
        pdf.setLineWidth(0.3);
        pdf.rect(bx, y, boxW, 14, "S");
        pdf.setFontSize(7);
        pdf.setFont("helvetica", "normal");
        pdf.setTextColor(100, 100, 100);
        pdf.text(label, bx + boxW / 2, y + 4, { align: "center" });
        pdf.setFontSize(13);
        pdf.setFont("helvetica", "bold");
        pdf.setTextColor(0, 0, 0);
        pdf.text(value, bx + boxW / 2, y + 11, { align: "center" });
      });
      y += 18;
    }

    if (resultData.qualifiedForLevel2 !== undefined) {
      pdf.setFillColor(
        resultData.qualifiedForLevel2 ? 235 : 250,
        resultData.qualifiedForLevel2 ? 245 : 235,
        resultData.qualifiedForLevel2 ? 235 : 235
      );
      pdf.rect(margin, y, pageWidth - 2 * margin, 8, "F");
      pdf.setDrawColor(0);
      pdf.setLineWidth(0.4);
      pdf.rect(margin, y, pageWidth - 2 * margin, 8, "S");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      const qualText = resultData.qualifiedForLevel2
        ? "\u2713 QUALIFIED FOR LEVEL 2"
        : "\u2717 NOT QUALIFIED FOR LEVEL 2";
      pdf.text(qualText, pageWidth / 2, y + 5.5, { align: "center" });
      y += 12;
    }

    if (topicPerformance.length > 0) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(26, 54, 93);
      pdf.text("SUBJECT PERFORMANCE REPORT (SPR)", margin, y);
      y += 1;
      pdf.setDrawColor(0);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 2;

      const topicHead = [["#", "TOPIC", "YOUR", "MAX", "%", "RATING", "PERFORMANCE"]];
      const topicBody = topicPerformance.map((topic, i) => {
        const row = sprRowMeta(topic, result.ratingScale);
        return [
          String(i + 1),
          (topic.topicName || `SECTION ${i + 1}`).toUpperCase(),
          String(row.yourScore),
          String(row.maxScore),
          row.displayPct,
          pdfRatingLabelText(row),
          pdfPerformanceBarText(row.rounded),
        ];
      });
      const totalBand = ratingBandForPercent(resultData.percentage ?? 0, result.ratingScale);
      const totals = sumTopicScores(topicPerformance);
      const overallPdfRating =
        pdfRatingLabelText(result.overallRating) || pdfRatingLabelText(totalBand);
      topicBody.push([
        "",
        "TOTAL",
        String(totals.yourScore),
        String(totals.maxScore),
        `${totalBand.rounded}%`,
        overallPdfRating,
        pdfPerformanceBarText(totalBand.rounded),
      ]);

      const ratingFill = (label) => {
        const r = String(label || "").toUpperCase();
        if (r.includes("EXCEPTIONAL")) return [5, 150, 105];
        if (r.includes("EXCELLENT")) return [34, 197, 94];
        if (r.includes("VERY GOOD")) return [59, 130, 246];
        if (r.includes("GOOD")) return [6, 182, 212];
        if (r.includes("PROGRESS")) return [245, 158, 11];
        if (r.includes("DEVELOP")) return [249, 115, 22];
        if (r.includes("EMERG")) return [244, 63, 94];
        return [100, 116, 139];
      };

      autoTable(pdf, {
        startY: y,
        head: topicHead,
        body: topicBody,
        theme: "grid",
        styles: {
          fontSize: 8,
          cellPadding: 2.5,
          lineColor: [44, 82, 130],
          lineWidth: 0.2,
          valign: "middle",
        },
        headStyles: { fillColor: [91, 33, 182], textColor: [255, 255, 255], fontStyle: "bold" },
        columnStyles: {
          0: { cellWidth: 8, halign: "center" },
          1: { cellWidth: 42, fontStyle: "bold" },
          2: { halign: "center", cellWidth: 14 },
          3: { halign: "center", cellWidth: 14 },
          4: { halign: "center", cellWidth: 14, fontStyle: "bold" },
          5: { halign: "center", cellWidth: 28 },
          6: { halign: "center", cellWidth: 28, fontSize: 7 },
        },
        didParseCell: (data) => {
          const isTotalRow =
            data.section === "body" && data.row.index === topicBody.length - 1;
          if (data.section === "body" && data.column.index === 5) {
            const label = String(data.cell.raw || "").trim();
            if (isTotalRow) {
              data.cell.styles.textColor = [0, 0, 0];
              data.cell.styles.fillColor = [237, 233, 254];
              data.cell.styles.fontStyle = "bold";
            } else {
              const [r, g, b] = ratingFill(label);
              data.cell.styles.textColor = [255, 255, 255];
              data.cell.styles.fillColor = [r, g, b];
              data.cell.styles.fontStyle = "bold";
            }
          }
          if (isTotalRow && data.column.index !== 5) {
            data.cell.styles.fillColor = [237, 233, 254];
            data.cell.styles.fontStyle = "bold";
          }
          if (
            data.section === "body" &&
            data.row.index % 2 === 0 &&
            data.row.index < topicBody.length - 1 &&
            data.column.index !== 5
          ) {
            data.cell.styles.fillColor = [245, 243, 255];
          }
        },
        margin: { left: margin, right: margin },
      });
      y = pdf.lastAutoTable.finalY + 5;
    }
  }

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(0, 0, 0);
  pdf.text("RATING SCALE:", margin, y);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(80, 80, 80);
  pdf.text(ratingLegendForPdf(result.ratingScale), margin, y + 4, {
    maxWidth: pageWidth - 2 * margin,
  });
  y += 10;

  pdf.setDrawColor(0);
  pdf.setLineWidth(0.3);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 4;
  pdf.setFontSize(7);
  pdf.setTextColor(100, 100, 100);
  pdf.text(
    "This is a computer-generated result. For any queries, please contact the school coordinator.",
    pageWidth / 2,
    y,
    { align: "center" }
  );
  y += 3;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.text(`\u00A9 ${new Date().getFullYear()} IQ NEXUS - All Rights Reserved`, pageWidth / 2, y, {
    align: "center",
  });
  pdf.setFontSize(6);
  pdf.setTextColor(150, 150, 150);
  pdf.text("CONFIDENTIAL - IQ Nexus Academy", pageWidth / 2, pageHeight - 10, { align: "center" });

  const fileName =
    options.fileName ||
    `Result_${studentData.rollNo || "Student"}_${resultData.subject || "Exam"}.pdf`;
  pdf.save(fileName);
}