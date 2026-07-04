import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";

const DEFAULT_WEIGHTS = {
  skills: 25,
  projects: 40,
  experience: 20,
  education: 15,
  skillmatch: 60,
  sections: 40,
};

function WeightSlider({ label, value, onChange, description }) {
  return (
    <div className="bg-gray-50 rounded-lg p-3">
      <div className="flex justify-between items-center mb-1">
        <label className="text-xs font-medium text-gray-700">{label}</label>
        <span className="text-xs font-bold text-blue-600">{value}%</span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        className="w-full h-1.5 bg-gray-200 rounded-full appearance-none cursor-pointer accent-blue-600"
      />
      {description && (
        <p className="text-xs text-gray-400 mt-0.5">{description}</p>
      )}
    </div>
  );
}

function PostJob() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    experience_level: "Entry Level",
    employment_type: "Full Time",
    deadline: "",
  });
  const [weights, setWeights] = useState({ ...DEFAULT_WEIGHTS });
  const [showWeights, setShowWeights] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    // Normalize weights to 0-1 range for the API
    const normalizedWeights = {
      skills: weights.skills / 100,
      projects: weights.projects / 100,
      experience: weights.experience / 100,
      education: weights.education / 100,
      skillmatch: weights.skillmatch / 100,
      sections: weights.sections / 100,
    };

    try {
      await api.post("/jobs", { ...formData, weights: normalizedWeights });
      setSuccess("Job posted successfully! Redirecting...");
      setTimeout(() => {
        navigate("/dashboard/organisation");
      }, 2000);
    } catch (err) {
      setError(
        err.response?.data?.error?.message || "Failed to post job. Try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc]">
      {/* Navbar */}
      <nav className="bg-white/90 backdrop-blur-lg border-b border-gray-200/80 px-6 py-3">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <h1 className="text-lg font-bold text-gray-900">ResumeMatch AI</h1>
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

      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-800">Post a Job</h2>
          <p className="text-gray-500 text-sm mt-2">
            Fill in the details below to post a new job vacancy
          </p>
        </div>

        {/* Error message */}
        {error && (
          <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {/* Success message */}
        {success && (
          <div className="bg-green-50 text-green-600 text-sm px-4 py-3 rounded-lg mb-4">
            {success}
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-md p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Job Title */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Job Title
              </label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="e.g. Junior Python Developer"
                required
                className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Job Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Job Description
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Describe the role, responsibilities, and required skills..."
                required
                rows={6}
                className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <p className="text-xs text-gray-400 mt-1">
                Include required skills in the description for better matching
              </p>
            </div>

            {/* Experience Level */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Experience Level
              </label>
              <select
                name="experience_level"
                value={formData.experience_level}
                onChange={handleChange}
                className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Internship">Internship</option>
                <option value="Entry Level">Entry Level</option>
                <option value="Mid Level">Mid Level</option>
                <option value="Senior Level">Senior Level</option>
              </select>
            </div>

            {/* Employment Type */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Employment Type
              </label>
              <select
                name="employment_type"
                value={formData.employment_type}
                onChange={handleChange}
                className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Full Time">Full Time</option>
                <option value="Part Time">Part Time</option>
                <option value="Contract">Contract</option>
                <option value="Remote">Remote</option>
              </select>
            </div>

            {/* Deadline */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Application Deadline
              </label>
              <input
                type="date"
                name="deadline"
                value={formData.deadline}
                onChange={handleChange}
                required
                min={new Date().toISOString().split("T")[0]}
                className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Matching Weights — Advanced */}
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowWeights(!showWeights)}
                className="w-full flex justify-between items-center px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-sm font-medium text-gray-700"
              >
                <span className="flex items-center gap-2">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                    />
                  </svg>
                  Advanced: Matching Weights
                </span>
                <svg
                  className={`w-4 h-4 transition-transform ${showWeights ? "rotate-180" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>
              {showWeights && (
                <div className="p-4 space-y-3">
                  <p className="text-xs text-gray-500 mb-3">
                    Control how much each section of a CV contributes to the
                    match score. Higher percentage = more importance.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <WeightSlider
                      label="Skills Section"
                      value={weights.skills}
                      onChange={(v) => setWeights({ ...weights, skills: v })}
                      description="Weight of skills section in CV"
                    />
                    <WeightSlider
                      label="Projects Section"
                      value={weights.projects}
                      onChange={(v) => setWeights({ ...weights, projects: v })}
                      description="Weight of projects/portfolio"
                    />
                    <WeightSlider
                      label="Experience Section"
                      value={weights.experience}
                      onChange={(v) =>
                        setWeights({ ...weights, experience: v })
                      }
                      description="Weight of work history"
                    />
                    <WeightSlider
                      label="Education Section"
                      value={weights.education}
                      onChange={(v) => setWeights({ ...weights, education: v })}
                      description="Weight of qualifications"
                    />
                  </div>
                  <div className="border-t border-gray-200 pt-3 mt-3">
                    <p className="text-xs font-medium text-gray-600 mb-2">
                      Global Balance
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <WeightSlider
                        label="Section Match Weight"
                        value={weights.sections}
                        onChange={(v) =>
                          setWeights({ ...weights, sections: v })
                        }
                        description="How much CV sections matter vs skills"
                      />
                      <WeightSlider
                        label="Skill Match Weight"
                        value={weights.skillmatch}
                        onChange={(v) =>
                          setWeights({ ...weights, skillmatch: v })
                        }
                        description="How much skill overlap matters vs sections"
                      />
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      Section + Skill weights should total 100%. Currently:{" "}
                      {weights.sections + weights.skillmatch}%
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-xl text-sm transition disabled:opacity-50"
            >
              {loading ? "Posting job..." : "Post Job"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default PostJob;
