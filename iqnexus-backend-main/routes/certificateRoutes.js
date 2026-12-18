import express from "express";
import {
  fetchCertificate,
  generateDocument,
  generateCertificatesBulk,
  deleteCertificate,
  verifyCertificatePublic,
  publishCertificates,
  getCertificatePublishStatus,
} from "../controllers/certificateController.js";

const router = express.Router();

router.get("/fetch-certificate/:mobNo", fetchCertificate);
router.get("/verify-certificate/:certificateId", verifyCertificatePublic);
router.post("/generate/:type", generateDocument);
router.post("/generate-certificates-bulk", generateCertificatesBulk);
router.post("/delete-certificate", deleteCertificate);
router.post("/publish-certificates", publishCertificates);
router.get("/certificate-publish-status", getCertificatePublishStatus);

export default router;
