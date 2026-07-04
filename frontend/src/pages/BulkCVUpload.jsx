import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import toast from "react-hot-toast";

function BulkCVUpload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    validateAndSetFile(selected);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files[0];
    validateAndSetFile(dropped);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const validateAndSetFile = (selected) => {
    setError("");
    setResults(null);
    if (!selected) return;

    if (!selected.name.endsWith(".zip")) {
      setError("Only ZIP files are allowed");
      return;
    }

    if (selected.size > 50 * 1024 * 1024) {
      setError("File size must be under 50MB");
      return;
    }

    setFile(selected);
  };

  const handleUpload = async () => {
    if (!file) {
      setError("Please select a ZIP file first");
      return;
    }

    setUploading(true);
    setError("");
    setProgress(0);

    try {
      const formData = new FormData();
      formData.append("zip_file", file);

      const res = await api.post("/cv/bulk-upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          const pct = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total,
          );
          setProgress(pct);
        },
        timeout: 300000, // 5 min timeout for large uploads
      });

      setResults(res.data);
      toast.success(
        `Processed ${res.data.summary.parsed} CVs with ${res.data.summary.total_eligible_matches} eligible matches!`,
        { duration: 6000, icon: "📊" },
      );
    } catch (err) {
      const msg =
        err.response?.data?.error?.message || "Upload failed. Try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const getScoreColor = (score) => {
    const pct = score * 100;
    if (pct >= 70) return "text-green-600 bg-green-50 border-green-200";
    if (pct >= 50) return "text-yellow-600 bg-yellow-50 border-yellow-200";
    return "text-red-600 bg-red-50 border-red-200";
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc]">
      {/* Navbar */}
      <nav className="bg-white/90 backdrop-blur-lg border-b border-gray-200/80 px-6 py-3">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-900">ResumeMatch AI</h1>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600 hidden sm:block">
              {user?.name}
            </span>
            <button
              onClick={() => navigate("/dashboard/organisation")}
              className="text-sm bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 hover:border-gray-300 transition-all shadow-sm"
            >
              ← Dashboard
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-800">Bulk CV Upload</h2>
          <p className="text-gray-500 text-sm mt-2">
            Upload a ZIP file containing multiple CVs (PDF/DOCX) to analyze them
            against all your active job postings
          </p>
        </div>

        {/* Upload area */}
        {!results && (
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            className={`border-2 border-dashed rounded-2xl p-12 text-center transition-all ${
              file
                ? "border-green-400 bg-green-50"
                : "border-gray-300 bg-white hover:border-blue-400 hover:bg-gray-50"
            }`}
            onClick={() => document.getElementById("zip-input").click()}
          >
            <input
              id="zip-input"
              type="file"
              accept=".zip"
              onChange={handleFileChange}
              className="hidden"
            />

            {file ? (
              <div>
                <div className="text-5xl mb-3">📦</div>
                <p className="font-semibold text-green-700">{file.name}</p>
                <p className="text-sm text-green-600 mt-1">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </p>
                <p className="text-xs text-gray-400 mt-2">
                  Click to change file
                </p>
              </div>
            ) : (
              <div>
                <div className="text-5xl mb-3">📂</div>
                <p className="font-semibold text-gray-600">
                  Drop a ZIP file here
                </p>
                <p className="text-sm text-gray-400 mt-1">or click to browse</p>
                <p className="text-xs text-gray-400 mt-3">
                  Supported: ZIP containing PDF/DOCX files · Max 50MB
                </p>
              </div>
            )}
          </div>
        )}

        {/* Upload progress */}
        {uploading && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Uploading & processing...</span>
              <span>{progress}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              ></div>
            </div>
            <p className="text-xs text-gray-400 mt-2 text-center">
              Large ZIP files may take a few minutes to process
            </p>
          </div>
        )}

        {/* Error */}
        {error && !results && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-lg mt-4">
            {error}
          </div>
        )}

        {/* Upload / Reset buttons */}
        {!results && (
          <div className="flex gap-3 mt-6">
            <button
              onClick={handleUpload}
              disabled={!file || uploading}
              className={`flex-1 font-medium py-3 rounded-xl text-sm transition-all ${
                !file || uploading
                  ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                  : "bg-blue-600 hover:bg-blue-700 text-white active:scale-[0.98]"
              }`}
            >
              {uploading
                ? `Processing... ${progress}%`
                : file
                  ? "Upload & Analyze CVs"
                  : "Select a ZIP file"}
            </button>
          </div>
        )}

        {/* Results */}
        {results && (
          <div className="mt-8">
            {/* Summary banner */}
            <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-2xl p-6 mb-6 shadow-md">
              <h3 className="text-lg font-bold">Import Complete</h3>
              <div className="grid grid-cols-3 gap-4 mt-4">
                <div>
                  <p className="text-2xl font-bold">
                    {results.summary.total_files}
                  </p>
                  <p className="text-blue-100 text-xs">Total Files</p>
                </div>
                <div>
                  <p className="text-2xl font-bold">{results.summary.parsed}</p>
                  <p className="text-blue-100 text-xs">Successfully Parsed</p>
                </div>
                <div>
                  <p className="text-2xl font-bold">
                    {results.summary.total_eligible_matches}
                  </p>
                  <p className="text-blue-100 text-xs">Eligible Matches</p>
                </div>
              </div>
              <p className="text-blue-100 text-sm mt-3">
                Matched against {results.summary.jobs_matched_against} active
                job posting(s)
              </p>
            </div>

            {/* CV results list */}
            <h3 className="text-lg font-semibold text-gray-800 mb-4">
              CV Processing Results
            </h3>
            <div className="space-y-3">
              {results.results.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-xl p-5 shadow-sm border border-gray-100"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">
                          {item.error ? "❌" : "✅"}
                        </span>
                        <p className="font-semibold text-gray-800">
                          {item.cv_name || item.file_name}
                        </p>
                        {item.category && (
                          <span className="text-xs bg-purple-100 text-purple-600 px-2 py-0.5 rounded-full">
                            {item.category}
                          </span>
                        )}
                      </div>

                      {item.skills?.length > 0 && (
                        <div className="flex gap-1.5 mt-2 flex-wrap ml-8">
                          {item.skills.slice(0, 6).map((skill, i) => (
                            <span
                              key={i}
                              className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full"
                            >
                              {skill}
                            </span>
                          ))}
                          {item.skills.length > 6 && (
                            <span className="text-xs text-gray-400">
                              +{item.skills.length - 6} more
                            </span>
                          )}
                        </div>
                      )}

                      {item.error && (
                        <p className="text-sm text-red-500 mt-1 ml-8">
                          {item.error}
                        </p>
                      )}

                      {/* Job matches */}
                      {item.job_matches?.length > 0 && (
                        <div className="mt-3 ml-8">
                          <p className="text-xs text-gray-500 mb-1.5 font-medium">
                            Job Matches:
                          </p>
                          <div className="space-y-1.5">
                            {item.job_matches.map((jm, j) => (
                              <div
                                key={j}
                                className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-1.5"
                              >
                                <span className="text-xs text-gray-700">
                                  {jm.job_title}
                                </span>
                                <span
                                  className={`text-xs font-bold px-2 py-0.5 rounded border ${getScoreColor(jm.score)}`}
                                >
                                  {Math.round(jm.score * 100)}%
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.job_matches?.length === 0 && !item.error && (
                        <p className="text-xs text-gray-400 mt-1 ml-8">
                          No active jobs to match against
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Done button */}
            <button
              onClick={() => navigate("/dashboard/organisation")}
              className="w-full mt-6 bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-xl text-sm transition-all"
            >
              Back to Dashboard
            </button>

            {/* Upload another */}
            <button
              onClick={() => {
                setFile(null);
                setResults(null);
                setProgress(0);
              }}
              className="w-full mt-3 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 font-medium py-3 rounded-xl text-sm transition-all"
            >
              Upload Another Batch
            </button>
          </div>
        )}

        {/* Info boxes */}
        {!results && (
          <div className="grid grid-cols-3 gap-4 mt-6">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <p className="text-sm font-medium text-blue-700 mb-2">Step 1</p>
              <p className="text-xs text-blue-600">
                Prepare a ZIP file with PDF/DOCX resumes
              </p>
            </div>
            <div className="bg-green-50 border border-green-200 rounded-xl p-4">
              <p className="text-sm font-medium text-green-700 mb-2">Step 2</p>
              <p className="text-xs text-green-600">
                Upload — AI parses each CV and extracts skills
              </p>
            </div>
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
              <p className="text-sm font-medium text-purple-700 mb-2">Step 3</p>
              <p className="text-xs text-purple-600">
                CVs are matched against all your active jobs
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default BulkCVUpload;
