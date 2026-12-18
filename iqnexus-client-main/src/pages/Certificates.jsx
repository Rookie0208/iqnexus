import React, { useEffect, useMemo, useState } from "react";
import { Download, FileText, Eye } from "lucide-react";
import { useSelector } from "react-redux";
import axios from "axios";
import { BASE_API_URL } from "../Api";

const LEVEL_TO_TYPE = {
  "BASIC LEVEL": "l1",
  "ADVANCED LEVEL": "l2",
  PARTICIPATION: "participation",
};

const ALL_SUBJECT_OPTIONS = [
  { value: "IQMOL1", label: "IQMO Level 1 (Mathematics)", level: "l1" },
  { value: "IQMOL2", label: "IQMO Level 2 (Mathematics)", level: "l2" },
  { value: "IQROL1", label: "IQRO Level 1 (Reasoning)", level: "l1" },
  { value: "IQROL2", label: "IQRO Level 2 (Reasoning)", level: "l2" },
  { value: "IQSOL1", label: "IQSO Level 1 (Science)", level: "l1" },
  { value: "IQSOL2", label: "IQSO Level 2 (Science)", level: "l2" },
  { value: "IQEOL1", label: "IQEO Level 1 (English)", level: "l1" },
  { value: "IQEOL2", label: "IQEO Level 2 (English)", level: "l2" },
  { value: "IQGKOL1", label: "IQGKO Level 1 (GK)", level: "l1" },
  { value: "IQGKOL2", label: "IQGKO Level 2 (GK)", level: "l2" },
  { value: "IQKD1", label: "IQKG1 - Kindergarten Level 1 (Basic)", level: "l1" },
  { value: "IQKD2", label: "IQKG2 - Kindergarten Level 2 (Advanced)", level: "l2" },
];

const Certificates = () => {
  const student = useSelector((state) => state.auth.user);
  const [selectedLevel, setSelectedLevel] = useState("PARTICIPATION");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [batchId, setBatchId] = useState("2024-25");
  const [certificate, setCertificate] = useState(null);
  const [certificateBlob, setCertificateBlob] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [publishHint, setPublishHint] = useState("");

  const certType = LEVEL_TO_TYPE[selectedLevel] || "participation";
  const mobNo = student?.["Mob No"] || student?.mobNo;
  const needsSubject = certType !== "participation";

  const subjectOptions = useMemo(() => {
    if (certType === "participation") return [];
    return ALL_SUBJECT_OPTIONS.filter((s) => s.level === certType);
  }, [certType]);

  const revokeCertUrl = () => {
    if (certificate) URL.revokeObjectURL(certificate);
  };

  useEffect(() => {
    axios
      .get(`${BASE_API_URL}/calendar-year/current`)
      .then((res) => {
        const label =
          res.data?.data?.label || res.data?.label || res.data?.calendarYear?.label;
        if (label) setBatchId(label);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    revokeCertUrl();
    setCertificate(null);
    setCertificateBlob(null);
    setError("");
    setPublishHint("");
    setHasLoaded(false);
    if (needsSubject && subjectOptions.length) {
      setSelectedSubject((prev) =>
        subjectOptions.some((o) => o.value === prev) ? prev : subjectOptions[0].value
      );
    } else {
      setSelectedSubject("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLevel]);

  useEffect(() => () => revokeCertUrl(), []);

  const fetchCertificateBlob = async () => {
    const params = {
      type: certType,
      portal: "student",
      batchId,
    };
    if (needsSubject && selectedSubject) {
      params.subject = selectedSubject;
    }

    const response = await axios.get(
      `${BASE_API_URL}/fetch-certificate/${encodeURIComponent(mobNo)}`,
      {
        params,
        responseType: "blob",
      }
    );
    return response.data;
  };

  const handleViewCertificate = async () => {
    if (!mobNo) {
      setError("Student mobile number missing");
      return;
    }
    if (needsSubject && !selectedSubject) {
      setError("Please select an exam / subject for this certificate.");
      return;
    }

    setLoading(true);
    setError("");
    setPublishHint("");
    revokeCertUrl();
    setCertificate(null);
    setCertificateBlob(null);
    setHasLoaded(false);

    try {
      const blob = await fetchCertificateBlob();
      if (blob) {
        const url = URL.createObjectURL(blob);
        setCertificate(url);
        setCertificateBlob(blob);
        setHasLoaded(true);
      } else {
        setError("Failed to load certificate.");
      }
    } catch (err) {
      console.error("Error loading certificate:", err);
      const status = err.response?.status;
      let payload = err.response?.data;
      if (payload instanceof Blob) {
        try {
          payload = JSON.parse(await payload.text());
        } catch {
          payload = {};
        }
      }
      if (status === 403) {
        setPublishHint(
          payload?.message ||
            "Certificates have not been published yet. Please check back later."
        );
        setError("");
      } else if (status === 404) {
        setError(
          payload?.error ||
            "No certificate found. Ask your school or admin to generate and publish it."
        );
      } else {
        setError(payload?.error || "Error loading certificate.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 w-full h-full p-4">
      <div className="flex items-center gap-3">
        <div className="bg-blue-100 rounded-full w-9 h-9 flex items-center justify-center">
          <FileText />
        </div>
        <h1 className="text-2xl font-semibold text-gray-800">Certificates</h1>
      </div>

      <div className="space-y-3">
        <select
          className="w-full bg-blue-50 border border-blue-200 rounded-md px-4 py-2 text-sm transition duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-300"
          value={selectedLevel}
          onChange={(e) => setSelectedLevel(e.target.value)}
        >
          <option value="PARTICIPATION">Participation</option>
          <option value="BASIC LEVEL">Level 1 — Basic Achievement</option>
          <option value="ADVANCED LEVEL">Level 2 — Advanced Achievement</option>
        </select>

        {needsSubject && (
          <select
            className="w-full bg-blue-50 border border-blue-200 rounded-md px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
          >
            {subjectOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={handleViewCertificate}
          disabled={loading || !mobNo || (needsSubject && !selectedSubject)}
          className="bg-blue-600 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 shadow-md hover:bg-blue-700 transition-all disabled:opacity-50"
        >
          <Eye size={18} />
          {loading ? "Loading…" : hasLoaded ? "Reload certificate" : "View certificate"}
        </button>
      </div>

      <div className="flex justify-center">
        <div className="rounded-md p-2 w-full max-w-4xl">
          {loading ? (
            <div className="text-center text-gray-500 py-12">Loading certificate…</div>
          ) : certificate ? (
            <iframe
              title="Certificate PDF"
              src={certificate}
              className="w-full h-[70vh] border rounded"
            />
          ) : (
            <div className="text-center text-gray-600 py-12 border border-dashed border-gray-300 rounded-lg px-4">
              {publishHint ? (
                <p className="text-amber-700">{publishHint}</p>
              ) : error ? (
                <p className="text-red-600">{error}</p>
              ) : (
                <p>
                  Select certificate type
                  {needsSubject ? " and exam" : ""}, then click{" "}
                  <strong>View certificate</strong> after your school has published it.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row justify-center items-center mt-4">
        <button
          type="button"
          onClick={() => {
            if (certificateBlob) {
              const url = URL.createObjectURL(certificateBlob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `certificate-${certType}${selectedSubject ? `-${selectedSubject}` : ""}.pdf`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            }
          }}
          disabled={!certificateBlob}
          className="bg-blue-600 w-fit text-center text-white px-4 py-2 rounded-lg flex items-center gap-2 shadow-md hover:bg-blue-700 transition-all disabled:opacity-50"
        >
          <Download size={16} />
          Download PDF
        </button>
      </div>
    </div>
  );
};

export default Certificates;