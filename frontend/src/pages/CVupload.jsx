import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import toast from "react-hot-toast";

function CVUpload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    validateAndSetFile(selected);
  };

  const validateAndSetFile = (selected) => {
    setError("");
    if (!selected) return;

    const allowedTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];

    if (!allowedTypes.includes(selected.type)) {
      setError("Only PDF and DOCX files are allowed");
      return;
    }

    if (selected.size > 5 * 1024 * 1024) {
      setError("File size must be under 5MB");
      return;
    }

    setFile(selected);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    validateAndSetFile(dropped);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleUpload = async () => {
    if (!file) {
      setError("Please select a file first");
      return;
    }

    setUploading(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("cv_file", file);

      await api.post("/cv/upload", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        onUploadProgress: (progressEvent) => {
          const percent = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total,
          );
          setUploadProgress(percent);
        },
      });

      toast.success("CV uploaded and parsed successfully!", {
        duration: 4000,
      });

      // Trigger background roadmap generation (if user has preferred career)
      api.post("/llm/precache-roadmap").catch(() => {});

      setFile(null);
      setUploadProgress(0);

      setTimeout(() => {
        navigate("/dashboard/jobseeker");
      }, 2000);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message || "Upload failed. Try again.";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc]">
      {/* Navbar */}
      <nav className="bg-white/90 backdrop-blur-lg border-b border-gray-200/80 px-6 py-3">
        <div className="max-w-4xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900">ResumeMatch AI</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600 hidden sm:block">
              {user?.name}
            </span>
            <button
              onClick={() => navigate("/dashboard/jobseeker")}
              className="text-sm bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl hover:bg-gray-50 hover:border-gray-300 transition-all shadow-sm"
            >
              ← Dashboard
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-lg">
            <span className="text-3xl">📄</span>
          </div>
          <h2 className="text-2xl font-bold text-gray-800">Upload Your CV</h2>
          <p className="text-gray-500 text-sm mt-2">
            Upload your CV in PDF or DOCX format to get matched with jobs
          </p>
        </div>

        {/* Upload area */}
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`border-2 border-dashed rounded-2xl p-12 text-center transition-all cursor-pointer ${
            dragging
              ? "border-blue-500 bg-blue-50 scale-[1.01]"
              : file
                ? "border-green-400 bg-green-50"
                : "border-gray-300 bg-white hover:border-blue-400 hover:bg-gray-50"
          }`}
          onClick={() => document.getElementById("cv-input").click()}
        >
          <input
            id="cv-input"
            type="file"
            accept=".pdf,.docx"
            onChange={handleFileChange}
            className="hidden"
          />

          {file ? (
            <div>
              <div className="text-5xl mb-3">📄</div>
              <p className="font-semibold text-green-700">{file.name}</p>
              <p className="text-sm text-green-600 mt-1">
                {formatFileSize(file.size)}
              </p>
              <p className="text-xs text-gray-400 mt-2">Click to change file</p>
            </div>
          ) : (
            <div>
              <div className="text-5xl mb-3">📂</div>
              <p className="font-semibold text-gray-600">
                Drag and drop your CV here
              </p>
              <p className="text-sm text-gray-400 mt-1">or click to browse</p>
              <p className="text-xs text-gray-400 mt-3">
                Supported: PDF, DOCX · Max size: 5MB
              </p>
            </div>
          )}
        </div>

        {/* Upload progress bar */}
        {uploading && uploadProgress > 0 && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Uploading...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              ></div>
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-lg mt-4">
            {error}
          </div>
        )}

        {/* Upload button */}
        <button
          onClick={handleUpload}
          disabled={!file || uploading}
          className={`w-full mt-6 font-medium py-3 rounded-xl text-sm transition-all ${
            !file || uploading
              ? "bg-gray-200 text-gray-400 cursor-not-allowed"
              : "bg-blue-600 hover:bg-blue-700 text-white active:scale-[0.98]"
          }`}
        >
          {uploading
            ? `Uploading... ${uploadProgress}%`
            : file
              ? "Upload CV"
              : "Select a file to upload"}
        </button>

        {/* Info boxes */}
        <div className="grid grid-cols-2 gap-4 mt-6">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-sm font-medium text-blue-700 mb-2">Step 1</p>
            <p className="text-xs text-blue-600">
              Upload your CV → AI extracts your skills and experience
            </p>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-xl p-4">
            <p className="text-sm font-medium text-green-700 mb-2">Step 2</p>
            <p className="text-xs text-green-600">
              Browse jobs and apply — get an instant match score
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CVUpload;
