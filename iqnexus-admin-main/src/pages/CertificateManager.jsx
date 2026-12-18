import React, { useEffect, useState } from "react";
import axios from "axios";
import Select from "react-select";
import { BASE_URL } from "../Api";
import CalendarYearSelect from "../components/CalendarYearSelect";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Send,
  Trash2,
  EyeOff,
  Sparkles,
} from "lucide-react";

const CERT_TYPES = [
  { value: "participation", label: "Participation" },
  { value: "l1", label: "Level 1 (Basic) Achievement" },
  { value: "l2", label: "Level 2 (Advance) Achievement" },
  { value: "prize", label: "Prize / Merit" },
];

const CLASS_OPTIONS = [
  { value: "NURSERY", label: "Nursery" },
  { value: "LKG", label: "LKG" },
  { value: "UKG", label: "UKG" },
  ...Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: `Class ${i + 1}`,
  })),
];

const SECTION_OPTIONS = ["A", "B", "C", "D", "E", "F", "G", "H"].map((s) => ({
  value: s,
  label: `Section ${s}`,
}));

const selectStyles = {
  control: (base) => ({
    ...base,
    minHeight: "42px",
    fontSize: "0.875rem",
    borderColor: "#d1d5db",
  }),
  menu: (base) => ({ ...base, zIndex: 50 }),
};

const CertificateManager = () => {
  const [schoolCode, setSchoolCode] = useState("");
  const [schools, setSchools] = useState([]);
  const [certType, setCertType] = useState("participation");
  const [examLevel, setExamLevel] = useState("");
  const [calendarYear, setCalendarYear] = useState("");
  const [selectedClasses, setSelectedClasses] = useState([]);
  const [selectedSection, setSelectedSection] = useState(null);
  const [subjectOptions, setSubjectOptions] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [mobNo, setMobNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [publishStatus, setPublishStatus] = useState(null);

  const effectiveBatchId = calendarYear || "2024-25";

  useEffect(() => {
    axios
      .get(`${BASE_URL}/schools-filter`)
      .then((res) => {
        const list = res.data?.schools || res.data?.data || res.data || [];
        setSchools(
          (Array.isArray(list) ? list : []).map((s) => ({
            value: String(s.schoolCode),
            label: `${s.schoolCode} — ${s.schoolName || s.name || ""}`,
          }))
        );
      })
      .catch(() =>
        axios
          .get(`${BASE_URL}/all-schools-no-pagination`)
          .then((res) => {
            const list = res.data?.schools || res.data || [];
            setSchools(
              (Array.isArray(list) ? list : []).map((s) => ({
                value: String(s.schoolCode),
                label: `${s.schoolCode} — ${s.schoolName || s.name || ""}`,
              }))
            );
          })
          .catch(() => setSchools([]))
      );

    axios
      .get(`${BASE_URL}/subjects`)
      .then((res) => {
        if (res.data?.success && res.data.subjects) {
          setSubjectOptions(
            res.data.subjects.map((s) => ({
              value: s.code,
              label: s.label || `${s.code} - ${s.name}`,
            }))
          );
        }
      })
      .catch(() => {
        setSubjectOptions([
          { value: "IQKD1", label: "IQKG1 (IQKD1)" },
          { value: "IQKD2", label: "IQKG2 (IQKD2)" },
          { value: "IQMOL1", label: "IQMOL1" },
          { value: "IQMOL2", label: "IQMOL2" },
          { value: "IQEOL1", label: "IQEOL1" },
          { value: "IQEOL2", label: "IQEOL2" },
          { value: "IQROL1", label: "IQROL1" },
          { value: "IQROL2", label: "IQROL2" },
          { value: "IQSOL1", label: "IQSOL1" },
          { value: "IQSOL2", label: "IQSOL2" },
          { value: "IQGKOL1", label: "IQGKOL1" },
        ]);
      });
  }, []);

  const refreshPublishStatus = async () => {
    if (["prize", "l1", "l2"].includes(certType) && !selectedSubject?.value) {
      setPublishStatus(null);
      return;
    }
    try {
      const params = {
        certType,
        batchId: effectiveBatchId,
      };
      if (certType !== "participation" && selectedSubject?.value) {
        params.subject = selectedSubject.value;
      }
      const res = await axios.get(`${BASE_URL}/certificate-publish-status`, { params });
      if (res.data?.success) setPublishStatus(res.data);
    } catch {
      setPublishStatus(null);
    }
  };

  useEffect(() => {
    refreshPublishStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [certType, calendarYear, selectedSubject?.value]);

  const handlePublishCertificates = async (publish) => {
    if (["prize", "l1", "l2"].includes(certType) && !selectedSubject?.value) {
      setMessage({
        type: "error",
        text: "Select a subject before publishing this certificate type to students.",
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await axios.post(`${BASE_URL}/publish-certificates`, {
        certType,
        batchId: effectiveBatchId,
        subject: selectedSubject?.value || undefined,
        publish,
      });
      setMessage({
        type: "success",
        text: res.data?.message || (publish ? "Published to students" : "Unpublished"),
      });
      await refreshPublishStatus();
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err.response?.data?.error ||
          err.response?.data?.message ||
          "Failed to update certificate publish status",
      });
    } finally {
      setBusy(false);
    }
  };

  const buildBulkBody = () => ({
    schoolCode: Number(schoolCode),
    type: certType,
    calendarYear: calendarYear || undefined,
    examLevel: examLevel || undefined,
    classes:
      selectedClasses?.length > 0
        ? selectedClasses.map((c) => c.value)
        : undefined,
    section: selectedSection?.value || undefined,
    subject: selectedSubject?.value || undefined,
  });

  const downloadBlob = (data, filename, mime) => {
    const blob = new Blob([data], { type: mime });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const validateBulkFilters = () => {
    if (!schoolCode) {
      setMessage({ type: "error", text: "School is required" });
      return false;
    }
    if (["prize", "l1", "l2"].includes(certType) && !selectedSubject?.value) {
      setMessage({
        type: "error",
        text: "Select a subject for Merit/Achievement certificates (required for ranks and level/subject on the PDF).",
      });
      return false;
    }
    return true;
  };

  /** Generate per-student PDFs in storage (students see them only after publish). */
  const handleGenerateCertificates = async () => {
    if (!validateBulkFilters()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await axios.post(`${BASE_URL}/generate-certificates-bulk`, {
        ...buildBulkBody(),
        format: "pdf",
        storeOnly: true,
      });
      setMessage({
        type: "success",
        text:
          res.data?.message ||
          `Generated ${res.data?.storedCount ?? ""} certificate(s). Use Publish when students should access them.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err.response?.data?.error ||
          err.response?.data?.message ||
          err.message ||
          "Certificate generation failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBulk = async (format) => {
    if (!validateBulkFilters()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await axios.post(
        `${BASE_URL}/generate-certificates-bulk`,
        { ...buildBulkBody(), format },
        { responseType: "blob" }
      );
      const count = res.headers["x-certificate-count"] || "";
      const ext = format === "excel" ? "xlsx" : "pdf";
      const mime =
        format === "excel"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf";
      downloadBlob(
        res.data,
        `${certType}_certificates_${schoolCode}.${ext}`,
        mime
      );
      setMessage({
        type: "success",
        text: `Bulk ${format.toUpperCase()} generated and downloaded${count ? ` (${count} students; individual PDFs also saved for the portal)` : ""}.`,
      });
    } catch (err) {
      let text = `Bulk ${format} generation failed`;
      try {
        const data = await err.response?.data?.text?.();
        if (data) {
          const parsed = JSON.parse(data);
          text = parsed.error || parsed.message || text;
        }
      } catch {
        text = err.message || text;
      }
      setMessage({ type: "error", text });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCertificate = async () => {
    if (!mobNo) {
      setMessage({ type: "error", text: "Mobile number is required" });
      return;
    }
    const ok = window.confirm(
      `Delete the stored ${certType} certificate for mobile ${mobNo}? The student portal will no longer find this file until a new one is generated.`
    );
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await axios.post(`${BASE_URL}/delete-certificate`, {
        mobNo: String(mobNo).trim(),
        type: certType,
      });
      setMessage({
        type: "success",
        text: res.data?.message || "Certificate deleted",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err.response?.data?.error ||
          err.response?.data?.message ||
          "Delete failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSingleGenerate = async () => {
    if (!mobNo) {
      setMessage({ type: "error", text: "Mobile number is required" });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const gen = await axios.post(`${BASE_URL}/generate/${certType}`, {
        mobNo: String(mobNo).trim(),
        force: true,
        adminRequest: true,
        subject: selectedSubject?.value || undefined,
        examLevel: examLevel || undefined,
        calendarYear: calendarYear || undefined,
      });
      const fetchRes = await axios.get(
        `${BASE_URL}/fetch-certificate/${encodeURIComponent(String(mobNo).trim())}`,
        { params: { type: certType }, responseType: "blob" }
      );
      downloadBlob(fetchRes.data, `${certType}_${mobNo}.pdf`, "application/pdf");
      setMessage({
        type: "success",
        text:
          gen.data?.certificateId
            ? `${gen.data?.message || "Certificate generated"} (ID: ${gen.data.certificateId})`
            : gen.data?.message || "Certificate generated and downloaded",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err.response?.data?.error ||
          err.response?.data?.message ||
          "Single certificate failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const schoolSelectValue =
    schools.find((s) => s.value === String(schoolCode)) || null;

  return (
    <div className="min-h-screen p-6 bg-gray-50">
      <div className="max-w-4xl mx-auto bg-white rounded-xl shadow p-6 space-y-6">
        <div className="flex items-center gap-3">
          <FileText className="text-indigo-600" />
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Certificates</h1>
            <p className="text-sm text-gray-500">
              Certificate type controls the PDF template (participation vs
              achievement / prize). Filter by school, class, section, subject,
              level, and session.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Certificate type
            </label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              value={certType}
              onChange={(e) => setCertType(e.target.value)}
            >
              {CERT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <CalendarYearSelect
              value={calendarYear}
              onChange={setCalendarYear}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              School *
            </label>
            <Select
              options={schools}
              value={schoolSelectValue}
              onChange={(opt) => setSchoolCode(opt?.value || "")}
              placeholder="Select school..."
              isClearable
              styles={selectStyles}
            />
            {!schools.length && (
              <input
                type="number"
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mt-2"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                placeholder="Or enter school code"
              />
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Level
            </label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              value={examLevel}
              onChange={(e) => setExamLevel(e.target.value)}
            >
              <option value="">Any / All enrolled</option>
              <option value="L1">Basic (L1)</option>
              <option value="L2">Advance (L2)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Class (multi)
            </label>
            <Select
              isMulti
              options={CLASS_OPTIONS}
              value={selectedClasses}
              onChange={setSelectedClasses}
              placeholder="All classes"
              styles={selectStyles}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Section
            </label>
            <Select
              options={SECTION_OPTIONS}
              value={selectedSection}
              onChange={setSelectedSection}
              placeholder="All sections"
              isClearable
              styles={selectStyles}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Subject
              {["prize", "l1", "l2"].includes(certType) ? (
                <span className="text-red-600 font-normal"> — required for Merit/Achievement</span>
              ) : null}
            </label>
            <Select
              options={subjectOptions}
              value={selectedSubject}
              onChange={setSelectedSubject}
              placeholder="All subjects / enrolled"
              isClearable
              styles={selectStyles}
            />
          </div>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
          <h2 className="font-semibold text-gray-800">Step 1 — Generate certificates</h2>
          <p className="text-sm text-gray-600">
            Creates one PDF per student and saves it for the portal. Students still cannot open
            them until you publish (step 2).
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateCertificates}
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Sparkles size={16} />}
              Generate certificates
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleBulk("pdf")}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />}
              Generate &amp; download combined PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleBulk("excel")}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? (
                <Loader2 className="animate-spin" size={16} />
              ) : (
                <FileSpreadsheet size={16} />
              )}
              Generate &amp; download Excel
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-blue-200 bg-slate-50 p-4 space-y-3">
          <h2 className="font-semibold text-gray-800">Step 2 — Publish to student portal</h2>
          <p className="text-sm text-gray-600">
            After generation, publish when students should view or download their certificate.
          </p>
          {publishStatus && (
            <p
              className={`text-sm font-medium ${
                publishStatus.published ? "text-green-700" : "text-amber-700"
              }`}
            >
              {publishStatus.published
                ? `✓ Published for session ${effectiveBatchId}${
                    publishStatus.certificatesPublishedAt
                      ? ` (${new Date(publishStatus.certificatesPublishedAt).toLocaleString()})`
                      : ""
                  }`
                : `Not published for session ${effectiveBatchId}`}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy || publishStatus?.published}
              onClick={() => handlePublishCertificates(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
              Publish certificates
            </button>
            <button
              type="button"
              disabled={busy || !publishStatus?.published}
              onClick={() => handlePublishCertificates(false)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <EyeOff size={16} />}
              Unpublish
            </button>
          </div>
        </div>

        <hr className="border-gray-200" />

        <div>
          <h2 className="font-semibold text-gray-800 mb-2">Single student</h2>
          <div className="flex flex-col md:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Mobile number
              </label>
              <input
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
                value={mobNo}
                onChange={(e) => setMobNo(e.target.value)}
                placeholder="Student mobile"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleSingleGenerate}
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Sparkles size={16} />}
              Generate certificate
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDeleteCertificate}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 text-sm font-medium"
            >
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
              Delete certificate
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`rounded-md p-3 text-sm ${
              message.type === "success"
                ? "bg-green-50 text-green-800 border border-green-200"
                : "bg-red-50 text-red-800 border border-red-200"
            }`}
          >
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
};

export default CertificateManager;
