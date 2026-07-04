import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import socket from "../socket";
import toast from "react-hot-toast";
import { CardSkeleton, StatsCardSkeleton } from "../components/Skeleton";

function JobSeekerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [recommendations, setRecommendations] = useState(null);
  const [applying, setApplying] = useState({});
  const [activeTab, setActiveTab] = useState("matches");
  const [aiExplanations, setAiExplanations] = useState({});
  const [loadingAi, setLoadingAi] = useState({});

  useEffect(() => {
    fetchData();

    socket.on("new_match", (data) => {
      toast.success(
        `New match: ${data.jobTitle} at ${data.companyName} — ${Math.round(data.score * 100)}%`,
        { duration: 6000, icon: "🎯" },
      );
      fetchData();
    });

    socket.on("recommendations_updated", (data) => {
      setRecommendations(data);
    });

    socket.on("status_changed", (data) => {
      toast.success(
        `Application status updated: ${data.status_config?.label || data.new_status} for ${data.job_title}`,
        { duration: 6000, icon: "🔄" },
      );
      fetchData();
    });

    return () => {
      socket.off("new_match");
      socket.off("recommendations_updated");
      socket.off("status_changed");
    };
  }, []);

  async function fetchData() {
    try {
      const [jobsRes, matchRes, recRes] = await Promise.all([
        api.get("/jobs"),
        api.get("/match/user"),
        api.get(`/recommendations/${user?.id}`).catch(() => null),
      ]);
      setJobs(jobsRes.data.jobs || []);
      setMatches(matchRes.data.matches || []);
      if (recRes?.data?.recommendations) {
        setRecommendations(recRes.data.recommendations);
      }
    } catch (err) {
      console.error("Error fetching data:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleApply(jobId) {
    setApplying((prev) => ({ ...prev, [jobId]: true }));
    try {
      const res = await api.post(`/jobs/${jobId}/apply`);
      const { match } = res.data;
      toast.success(
        `Applied successfully! Match score: ${Math.round(match.score * 100)}%`,
        { duration: 4000 },
      );
      fetchData();
    } catch (err) {
      const msg = err.response?.data?.error?.message || "Application failed";
      toast.error(msg);
    } finally {
      setApplying((prev) => ({ ...prev, [jobId]: false }));
    }
  }

  const getScoreColor = (score) => {
    if (score >= 70) return "text-green-600 bg-green-50 border-green-200";
    if (score >= 50) return "text-yellow-600 bg-yellow-50 border-yellow-200";
    return "text-red-600 bg-red-50 border-red-200";
  };

  const getScoreLabel = (score) => {
    if (score >= 70) return "Strong Match";
    if (score >= 50) return "Moderate Match";
    return "Low Match";
  };

  const hasApplied = (jobId) => {
    return matches.some((m) => m.vacancy_id === jobId);
  };

  const getMatchForJob = (jobId) => {
    return matches.find((m) => m.vacancy_id === jobId);
  };

  async function fetchAiExplanation(matchId) {
    if (aiExplanations[matchId]) return;
    setLoadingAi((prev) => ({ ...prev, [matchId]: true }));
    try {
      const res = await api.get(`/llm/explain-match/${matchId}`);
      setAiExplanations((prev) => ({ ...prev, [matchId]: res.data }));
    } catch {
      toast.error("AI insights unavailable. Using rule-based analysis.");
      setAiExplanations((prev) => ({
        ...prev,
        [matchId]: {
          source: "error",
          explanation: "Could not load AI insights.",
        },
      }));
    } finally {
      setLoadingAi((prev) => ({ ...prev, [matchId]: false }));
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9fc]">
        <nav className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="max-w-6xl mx-auto flex justify-between items-center">
            <div className="h-6 bg-gray-200 rounded w-40 animate-pulse" />
            <div className="flex gap-3">
              <div className="h-8 bg-gray-200 rounded w-24 animate-pulse" />
              <div className="h-8 bg-gray-200 rounded w-16 animate-pulse" />
            </div>
          </div>
        </nav>
        <div className="max-w-6xl mx-auto px-4 py-8">
          <div className="bg-gray-200 rounded-2xl h-28 mb-8 animate-pulse" />
          <div className="grid grid-cols-3 gap-4 mb-8">
            <StatsCardSkeleton />
            <StatsCardSkeleton />
            <StatsCardSkeleton />
          </div>
          <div className="space-y-3">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc]">
      {/* Navbar */}
      <nav className="bg-white/90 backdrop-blur-lg border-b border-gray-200/80 px-6 py-3 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900">ResumeMatch AI</h1>
            <span className="hidden sm:inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full font-medium">
              ✨ AI-Powered
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/cv/upload")}
              className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-xl hover:bg-indigo-700 transition-all duration-200 shadow-sm hover:shadow-md active:scale-[0.97] font-medium"
            >
              Upload CV
            </button>
            <button
              onClick={() => navigate("/profile")}
              className="flex items-center gap-2 hover:bg-gray-100 rounded-xl px-3 py-2 transition-all duration-200 ml-1"
            >
              <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                {user?.name?.[0]?.toUpperCase() || "U"}
              </div>
              <span className="text-sm font-medium text-gray-700 hidden sm:block">
                {user?.name}
              </span>
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Welcome banner */}
        <div className="relative overflow-hidden bg-slate-800 text-white rounded-2xl p-6 mb-8 shadow-lg">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.08),transparent_60%)]" />
          <div className="relative z-10">
            <h2 className="text-xl font-bold">
              Welcome back, {user?.name}! 👋
            </h2>
            <p className="text-slate-300 text-sm mt-1">
              {matches.length > 0
                ? `You have ${matches.filter((m) => m.is_eligible).length} eligible job matches and ${matches.length} total applications`
                : "Upload your CV to start getting job matches"}
            </p>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md hover:border-indigo-200 transition-all duration-300">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
                <span className="text-lg">💼</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {jobs.length}
                </p>
                <p className="text-sm text-gray-500">Available Jobs</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md hover:border-emerald-200 transition-all duration-300">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
                <span className="text-lg">🎯</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {matches.filter((m) => m.is_eligible).length}
                </p>
                <p className="text-sm text-gray-500">Eligible Matches</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md hover:border-violet-200 transition-all duration-300">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center">
                <span className="text-lg">📋</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {matches.length}
                </p>
                <p className="text-sm text-gray-500">Applications</p>
              </div>
            </div>
          </div>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-6 mb-6 border-b border-gray-200">
          <button
            onClick={() => setActiveTab("matches")}
            className={`pb-3 px-1 text-sm font-medium transition-colors ${
              activeTab === "matches"
                ? "text-indigo-600 border-b-2 border-indigo-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            My Applications
          </button>
          <button
            onClick={() => setActiveTab("jobs")}
            className={`pb-3 px-1 text-sm font-medium transition-colors ${
              activeTab === "jobs"
                ? "text-indigo-600 border-b-2 border-indigo-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            All Jobs ({jobs.length})
          </button>
          {recommendations && (
            <button
              onClick={() => setActiveTab("recommendations")}
              className={`pb-3 px-1 text-sm font-medium transition-colors ${
                activeTab === "recommendations"
                  ? "text-indigo-600 border-b-2 border-indigo-600"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              Career Tips & AI Roadmap
            </button>
          )}
        </div>

        {/* Applications tab */}
        {activeTab === "matches" && (
          <div>
            {matches.length === 0 ? (
              <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-gray-100">
                <div className="text-5xl mb-4">📋</div>
                <p className="text-gray-500 font-medium">No applications yet</p>
                <p className="text-gray-400 text-sm mt-1">
                  Browse available jobs and apply to get started
                </p>
                <button
                  onClick={() => setActiveTab("jobs")}
                  className="mt-4 text-sm bg-indigo-600 text-white px-6 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  Browse Jobs
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {matches.map((match) => (
                  <div
                    key={match.match_id}
                    className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-gray-800">
                            {match.title}
                          </p>
                          {match.is_eligible ? (
                            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                              Eligible
                            </span>
                          ) : (
                            <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">
                              Below Threshold
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-500 mt-0.5">
                          {match.company_name} · {match.employment_type}
                        </p>
                        {match.missing_skills?.length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs text-gray-500 mb-1">
                              Missing skills:
                            </p>
                            <div className="flex gap-1.5 flex-wrap">
                              {match.missing_skills
                                .slice(0, 4)
                                .map((skill, i) => (
                                  <span
                                    key={i}
                                    className="text-xs bg-orange-50 text-orange-600 border border-orange-200 px-2 py-0.5 rounded-full"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              {match.missing_skills.length > 4 && (
                                <span className="text-xs text-gray-400">
                                  +{match.missing_skills.length - 4} more
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="text-right ml-4">
                        <div
                          className={`text-lg font-bold px-4 py-2 rounded-xl border ${getScoreColor(match.composite_score * 100)}`}
                        >
                          {Math.round(match.composite_score * 100)}%
                        </div>
                        <p className="text-xs text-gray-400 mt-1">
                          {getScoreLabel(match.composite_score * 100)}
                        </p>
                        <button
                          onClick={() => fetchAiExplanation(match.match_id)}
                          disabled={loadingAi[match.match_id]}
                          className="mt-2 text-xs flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-all disabled:opacity-50"
                        >
                          {loadingAi[match.match_id] ? (
                            <>
                              <svg
                                className="animate-spin h-3 w-3"
                                viewBox="0 0 24 24"
                              >
                                <circle
                                  className="opacity-25"
                                  cx="12"
                                  cy="12"
                                  r="10"
                                  stroke="currentColor"
                                  strokeWidth="4"
                                  fill="none"
                                />
                                <path
                                  className="opacity-75"
                                  fill="currentColor"
                                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                                />
                              </svg>
                              Analyzing...
                            </>
                          ) : (
                            <>
                              <span>✨</span> AI Insights
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    {aiExplanations[match.match_id] && (
                      <div className="mt-4 p-4 rounded-xl bg-indigo-50/50 border border-indigo-200">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-lg">🤖</span>
                          <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">
                            {aiExplanations[match.match_id].source === "llm"
                              ? "AI-Powered Analysis (Llama 3)"
                              : "Match Analysis"}
                          </span>
                          {aiExplanations[match.match_id].source === "llm" && (
                            <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">
                              Live
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-700 leading-relaxed">
                          {aiExplanations[match.match_id].explanation}
                        </p>
                        {aiExplanations[match.match_id].encouragement && (
                          <p className="text-sm text-gray-600 mt-2 italic">
                            💪 {aiExplanations[match.match_id].encouragement}
                          </p>
                        )}
                        {aiExplanations[match.match_id].focus_areas?.length >
                          0 && (
                          <div className="mt-3">
                            <p className="text-xs font-medium text-gray-500 mb-1">
                              Focus Areas:
                            </p>
                            <div className="flex gap-1.5 flex-wrap">
                              {aiExplanations[match.match_id].focus_areas.map(
                                (area, i) => (
                                  <span
                                    key={i}
                                    className="text-xs bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full"
                                  >
                                    {area}
                                  </span>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                        {aiExplanations[match.match_id].learning_suggestions
                          ?.length > 0 && (
                          <div className="mt-3 p-3 bg-white/60 rounded-lg border border-indigo-100">
                            <p className="text-xs font-medium text-gray-500 mb-1.5">
                              📚 Learning Suggestions:
                            </p>
                            <ul className="space-y-1">
                              {aiExplanations[
                                match.match_id
                              ].learning_suggestions.map((tip, i) => (
                                <li
                                  key={i}
                                  className="text-xs text-gray-600 flex gap-1.5"
                                >
                                  <span className="text-indigo-500">→</span>
                                  {tip}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* All Jobs tab */}
        {activeTab === "jobs" && (
          <div>
            {jobs.length === 0 ? (
              <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-gray-100">
                <div className="text-5xl mb-4">💼</div>
                <p className="text-gray-400">No jobs posted yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                {jobs.map((job) => {
                  const applied = hasApplied(job.vacancy_id);
                  const match = getMatchForJob(job.vacancy_id);
                  return (
                    <div
                      key={job.vacancy_id}
                      className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
                    >
                      <div className="flex justify-between items-start">
                        <div className="flex-1">
                          <p className="font-semibold text-gray-800">
                            {job.title}
                          </p>
                          <p className="text-sm text-gray-500">
                            {job.company_name}
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {job.employment_type}
                            {job.experience_level &&
                              ` · ${job.experience_level}`}
                          </p>
                          {job.required_skills?.length > 0 && (
                            <div className="flex gap-1.5 mt-3 flex-wrap">
                              {job.required_skills.map((skill, i) => (
                                <span
                                  key={i}
                                  className="text-xs bg-indigo-50 text-indigo-600 border border-indigo-200 px-2 py-0.5 rounded-full"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="text-right ml-4 flex flex-col items-end gap-2">
                          <span className="text-xs text-gray-400">
                            Deadline:{" "}
                            {job.deadline
                              ? new Date(job.deadline).toLocaleDateString()
                              : "N/A"}
                          </span>
                          {applied && match ? (
                            <div
                              className={`text-sm font-bold px-3 py-1 rounded-lg border ${getScoreColor(match.composite_score * 100)}`}
                            >
                              {Math.round(match.composite_score * 100)}%
                            </div>
                          ) : null}
                          <button
                            onClick={() => handleApply(job.vacancy_id)}
                            disabled={applied || applying[job.vacancy_id]}
                            className={`text-sm px-5 py-2 rounded-lg font-medium transition-all ${
                              applied
                                ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                : applying[job.vacancy_id]
                                  ? "bg-indigo-100 text-indigo-400 cursor-wait"
                                  : "bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95"
                            }`}
                          >
                            {applied
                              ? "Applied ✓"
                              : applying[job.vacancy_id]
                                ? "Applying..."
                                : "Apply Now"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Recommendations tab */}
        {activeTab === "recommendations" && recommendations && (
          <div>
            {recommendations.top_matches?.length > 0 && (
              <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 mb-4">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                  <span>🏆</span> Your Top Job Matches
                </h3>
                <div className="space-y-3">
                  {recommendations.top_matches.map((match, i) => (
                    <div
                      key={i}
                      className="flex justify-between items-center py-3 border-b border-gray-100 last:border-0"
                    >
                      <div>
                        <p className="text-sm font-medium text-gray-800">
                          {match.job_title}
                        </p>
                        <p className="text-xs text-gray-500">{match.company}</p>
                        {match.missing_skills?.length > 0 && (
                          <div className="flex gap-1 mt-1 flex-wrap">
                            {match.missing_skills
                              .slice(0, 2)
                              .map((skill, j) => (
                                <span
                                  key={j}
                                  className="text-xs bg-orange-50 text-orange-600 px-1.5 py-0.5 rounded"
                                >
                                  {skill}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                      <span className="text-sm font-bold text-emerald-600">
                        {Math.round(match.match_score * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Career tips — Skill Development section removed */}
            {recommendations.career_tips
              ?.filter((cat) => cat.category !== "Skill Development")
              .map((category, i) => (
                <div
                  key={i}
                  className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 mb-4"
                >
                  <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                    {category.category === "Job Search Strategy" && "🎯"}
                    {category.category === "Career Growth" && "🚀"}
                    {category.category}
                  </h3>
                  <ul className="space-y-2">
                    {category.tips.map((tip, j) => (
                      <li key={j} className="text-sm text-gray-600 flex gap-2">
                        <span className="text-indigo-500 mt-0.5 shrink-0">
                          →
                        </span>
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        )}

        {/* AI Career Roadmap */}
        {activeTab === "recommendations" && (
          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-[#f8f9fc] px-3 text-xs text-gray-400 font-medium">
                  AI-POWERED CAREER GUIDANCE
                </span>
              </div>
            </div>
            <div className="mt-6">
              <CareerRoadmapSection user={user} api={api} navigate={navigate} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Career Roadmap Component ─── */
function CareerRoadmapSection({ user, api, navigate }) {
  const [roadmapData, setRoadmapData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedSubRole, setSelectedSubRole] = useState("");
  const [careerInfo, setCareerInfo] = useState(null);

  const [preferredCareer, setPreferredCareer] = useState(
    user?.preferred_career || null,
  );
  const [fetchingProfile, setFetchingProfile] = useState(false);
  const [hasCv, setHasCv] = useState(false);
  const [groqStatus, setGroqStatus] = useState(null);
  const [groqMessage, setGroqMessage] = useState("");

  useEffect(() => {
    checkGroqStatus();
    if (!user?.preferred_career) {
      fetchProfileCareer();
    } else {
      fetchRoadmap();
    }
  }, []);

  async function checkGroqStatus() {
    try {
      setGroqStatus("checking");
      const res = await api.get("/llm/status");
      if (res.data.configured && res.data.status === "healthy") {
        setGroqStatus("ok");
        setGroqMessage("");
      } else {
        setGroqStatus("error");
        setGroqMessage(res.data.message || "Groq API returned an error");
      }
    } catch (err) {
      setGroqStatus("error");
      setGroqMessage("Could not reach the AI service backend");
    }
  }

  async function fetchProfileCareer() {
    try {
      setFetchingProfile(true);
      const res = await api.get(`/users/${user?.id}/profile`);
      const p = res.data.profile;
      const career = p?.preferred_career;
      setHasCv(!!p?.cv?.has_cv);
      if (career) {
        setPreferredCareer(career);
        setTimeout(() => fetchRoadmap(career), 100);
      }
    } catch (err) {
      console.error("Could not fetch profile career:", err);
    } finally {
      setFetchingProfile(false);
    }
  }

  async function fetchRoadmap(careerOverride) {
    const career = careerOverride || preferredCareer;
    if (!career) return;
    try {
      setLoading(true);
      setError(null);
      if (!hasCv) {
        try {
          const profileRes = await api.get(`/users/${user?.id}/profile`);
          setHasCv(!!profileRes.data.profile?.cv?.has_cv);
        } catch (_) {}
      }
      const res = await api.post("/llm/career-roadmap", {
        preferred_career: career,
        sub_role: selectedSubRole || undefined,
      });
      setRoadmapData(res.data);
      setCareerInfo({
        career: res.data.career,
        subRoles: res.data.sub_roles_available,
      });
    } catch (err) {
      console.error("Roadmap error:", err);
      const msg =
        err.response?.data?.error?.message ||
        "AI service is not responding. Check your Groq API key.";
      setError(msg);
      setRoadmapData(null);
    } finally {
      setLoading(false);
    }
  }

  if (fetchingProfile) {
    return (
      <div className="bg-white rounded-xl p-8 shadow-sm border border-gray-100 text-center">
        <div className="animate-spin w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full mx-auto mb-3" />
        <p className="text-gray-500 text-sm">
          Checking your career preferences...
        </p>
      </div>
    );
  }

  if (!preferredCareer) {
    return (
      <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-gray-100">
        <div className="text-5xl mb-4">🧭</div>
        <h3 className="text-lg font-semibold text-gray-800 mb-2">
          AI Career Roadmap
        </h3>
        <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
          Set your preferred career in your profile, and AI will analyze your CV
          against it to generate a personalized learning roadmap with
          milestones.
        </p>
        <button
          onClick={() => navigate("/profile")}
          className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl font-medium hover:bg-indigo-700 transition-all shadow-sm"
        >
          Go to Profile Settings
        </button>
      </div>
    );
  }

  if (!hasCv && !roadmapData) {
    return (
      <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-gray-100">
        <div className="text-5xl mb-4">📄</div>
        <h3 className="text-lg font-semibold text-gray-800 mb-2">
          Upload Your CV First
        </h3>
        <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
          You have set <strong>{preferredCareer.replace(/-/g, " ")}</strong> as
          your preferred career. Upload your CV so AI can analyze your skills
          and generate a personalized career roadmap.
        </p>
        <button
          onClick={() => navigate("/cv/upload")}
          className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl font-medium hover:bg-indigo-700 transition-all shadow-sm"
        >
          Upload CV
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Career header */}
      <div className="bg-slate-800 text-white rounded-2xl p-6 mb-6 shadow-lg">
        <div className="relative z-10">
          <h2 className="text-xl font-bold flex items-center gap-2">
            🧭 AI Career Roadmap
          </h2>
          <p className="text-slate-300 text-sm mt-1">
            Target:{" "}
            <strong>
              {(preferredCareer || "")
                .replace(/-/g, " ")
                .replace(/\b\w/g, (l) => l.toUpperCase())}
            </strong>
          </p>
        </div>
      </div>

      {/* Sub-role selector */}
      {careerInfo?.subRoles?.length > 0 && (
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 mb-4 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium text-gray-600">Sub-role:</label>
          <select
            value={selectedSubRole}
            onChange={(e) => setSelectedSubRole(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none"
          >
            <option value="">General — all sub-roles</option>
            {careerInfo.subRoles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          <button
            onClick={fetchRoadmap}
            disabled={loading}
            className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
          >
            {loading ? "Generating..." : "Generate Roadmap"}
          </button>
        </div>
      )}

      {/* Groq connectivity warning */}
      {!roadmapData && !loading && groqStatus === "error" && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 mb-6">
          <div className="flex items-start gap-3">
            <span className="text-lg shrink-0 mt-0.5">🔌</span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-red-800">
                AI Service Not Connected
              </p>
              <p className="text-xs text-red-700 mt-1">
                {groqMessage || "Groq API key is missing or invalid."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={checkGroqStatus}
                  disabled={groqStatus === "checking"}
                  className="text-xs bg-red-100 text-red-800 px-3 py-1.5 rounded-lg hover:bg-red-200 transition-colors font-medium"
                >
                  {groqStatus === "checking"
                    ? "Checking..."
                    : "Re-check Connection"}
                </button>
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs bg-white text-red-700 px-3 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 transition-colors font-medium"
                >
                  Get Groq API Key
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4 flex items-start gap-3">
          <span className="text-lg shrink-0 mt-0.5">⚠️</span>
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800">
              Could Not Generate Roadmap
            </p>
            <p className="text-xs text-amber-700 mt-1">{error}</p>
            <div className="mt-2 flex gap-2">
              <button
                onClick={() => fetchRoadmap()}
                disabled={loading}
                className="text-xs bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg hover:bg-amber-200 transition-colors font-medium"
              >
                Retry
              </button>
              <button
                onClick={checkGroqStatus}
                className="text-xs bg-white text-amber-700 px-3 py-1.5 rounded-lg border border-amber-200 hover:bg-amber-50 transition-colors font-medium"
              >
                Check AI Connection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checking Groq */}
      {groqStatus === "checking" && !roadmapData && (
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 text-center">
          <div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto mb-2" />
          <p className="text-gray-500 text-xs">
            Checking AI service connection...
          </p>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl p-8 shadow-sm border border-gray-100 text-center">
          <div className="animate-spin w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full mx-auto mb-3" />
          <p className="text-gray-500 text-sm">
            AI is analyzing your CV against{" "}
            {(preferredCareer || "").replace(/-/g, " ")}...
          </p>
        </div>
      ) : roadmapData?.roadmap ? (
        <div className="space-y-4">
          {roadmapData.roadmap.match_analysis && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>📊</span> Match Analysis
              </h3>
              <div className="mb-4">
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-sm text-gray-500">Overall Match:</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-3">
                    <div
                      className={`h-3 rounded-full ${(roadmapData.roadmap.match_analysis.overall_match || 0) >= 60 ? "bg-emerald-500" : (roadmapData.roadmap.match_analysis.overall_match || 0) >= 30 ? "bg-amber-500" : "bg-red-500"}`}
                      style={{
                        width: `${roadmapData.roadmap.match_analysis.overall_match || 0}%`,
                      }}
                    />
                  </div>
                  <span className="text-lg font-bold text-gray-800">
                    {roadmapData.roadmap.match_analysis.overall_match || 0}%
                  </span>
                </div>
              </div>
              <p className="text-sm text-gray-600 mb-4">
                {roadmapData.roadmap.match_analysis.summary}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-600 mb-2">
                    ✅ Strengths
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {roadmapData.roadmap.match_analysis.strengths?.map(
                      (s, i) => (
                        <span
                          key={i}
                          className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full"
                        >
                          {s}
                        </span>
                      ),
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-orange-600 mb-2">
                    🔧 Skill Gaps
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {roadmapData.roadmap.match_analysis.gaps?.map((g, i) => (
                      <span
                        key={i}
                        className="text-xs bg-orange-50 text-orange-700 border border-orange-200 px-2.5 py-1 rounded-full"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {roadmapData.roadmap.roadmap?.short_term?.length > 0 && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>⚡</span> Short-term (2-4 weeks)
              </h3>
              <div className="space-y-3">
                {roadmapData.roadmap.roadmap.short_term.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3 bg-indigo-50/50 rounded-xl"
                  >
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-lg ${item.priority === "high" ? "bg-red-100 text-red-700" : item.priority === "medium" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}
                    >
                      {item.priority?.toUpperCase() || "MED"}
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-gray-800 text-sm">
                        {item.title}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <span className="text-xs text-gray-400 shrink-0">
                      {item.estimated_time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {roadmapData.roadmap.roadmap?.medium_term?.length > 0 && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>📈</span> Medium-term (1-3 months)
              </h3>
              <div className="space-y-3">
                {roadmapData.roadmap.roadmap.medium_term.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3 bg-violet-50/50 rounded-xl"
                  >
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-lg ${item.priority === "high" ? "bg-red-100 text-red-700" : item.priority === "medium" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}
                    >
                      {item.priority?.toUpperCase() || "MED"}
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-gray-800 text-sm">
                        {item.title}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <span className="text-xs text-gray-400 shrink-0">
                      {item.estimated_time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {roadmapData.roadmap.roadmap?.long_term?.length > 0 && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>🎯</span> Long-term (6-12 months)
              </h3>
              <div className="space-y-3">
                {roadmapData.roadmap.roadmap.long_term.map((item, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl"
                  >
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-lg ${item.priority === "high" ? "bg-red-100 text-red-700" : item.priority === "medium" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}
                    >
                      {item.priority?.toUpperCase() || "MED"}
                    </span>
                    <div className="flex-1">
                      <p className="font-medium text-gray-800 text-sm">
                        {item.title}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <span className="text-xs text-gray-400 shrink-0">
                      {item.estimated_time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(roadmapData.roadmap.milestones?.length > 0 ||
            roadmapData.roadmap.roadmap?.milestones?.length > 0) && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>✅</span> Milestones
              </h3>
              <div className="space-y-2">
                {(
                  roadmapData.roadmap.milestones ||
                  roadmapData.roadmap.roadmap?.milestones ||
                  []
                ).map((m, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs flex items-center justify-center font-bold shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <p className="text-sm text-gray-700">
                      {typeof m === "string"
                        ? m
                        : m.title || m.description || ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(roadmapData.roadmap.learning_resources?.length > 0 ||
            roadmapData.roadmap.roadmap?.learning_resources?.length > 0) && (
            <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span>📚</span> Recommended Resources
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  roadmapData.roadmap.learning_resources ||
                  roadmapData.roadmap.roadmap?.learning_resources ||
                  []
                ).map((r, i) => (
                  <div
                    key={i}
                    className="p-3 bg-gray-50 rounded-xl border border-gray-100"
                  >
                    <span className="text-xs font-medium text-indigo-600 uppercase">
                      {r.type}
                    </span>
                    <p className="font-medium text-gray-800 text-sm mt-1">
                      {r.name}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {r.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default JobSeekerDashboard;
