import { ResultConfig } from "../models/resultConfigModel.js";
import { normalizeCertType } from "../services/certificateService.js";

/** ResultConfig subject key for batch-wide participation certificate publish */
export const PARTICIPATION_PUBLISH_SUBJECT = "__PARTICIPATION__";

const CERT_FIELD = {
  participation: "participation",
  l1: "l1",
  l2: "l2",
  prize: "prize",
};

export function certTypeToPublishField(certType) {
  const t = normalizeCertType(certType);
  return CERT_FIELD[t] || null;
}

export function configSubjectForCertPublish(certType, subject) {
  const t = normalizeCertType(certType);
  if (t === "participation") return PARTICIPATION_PUBLISH_SUBJECT;
  return String(subject || "").trim();
}

export async function findCertificatePublishConfig({ subject, certType, batchId = "2024-25" }) {
  const t = normalizeCertType(certType);
  const publishSubject = configSubjectForCertPublish(certType, subject);
  if (t !== "participation" && !publishSubject) return null;

  return ResultConfig.findOne({
    subject: publishSubject,
    classLevel: "all",
    batchId,
  }).lean();
}

export async function isCertificateTypePublished({ subject, certType, batchId = "2024-25" }) {
  const field = certTypeToPublishField(certType);
  if (!field) return false;

  const config = await findCertificatePublishConfig({ subject, certType, batchId });
  if (!config?.certificatePublish) return false;
  return Boolean(config.certificatePublish[field]);
}

/** Student portal requests must pass portal=student */
export function isStudentPortalRequest(req) {
  return String(req.query?.portal || req.body?.portal || "").toLowerCase() === "student";
}

export async function denyIfStudentCertificatesNotPublished(req, res, { certType, subject, batchId }) {
  if (!isStudentPortalRequest(req)) return false;

  const published = await isCertificateTypePublished({
    subject,
    certType,
    batchId: batchId || req.query?.batchId || req.body?.batchId || "2024-25",
  });

  if (published) return false;

  res.status(403).json({
    success: false,
    certificatesPublished: false,
    error: "Certificates not published yet",
    message:
      "Your certificate is not available yet. Your school will publish certificates when they are ready.",
  });
  return true;
}