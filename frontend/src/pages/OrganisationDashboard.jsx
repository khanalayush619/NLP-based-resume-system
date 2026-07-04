import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import socket from "../socket";
import toast from "react-hot-toast";
import { CardSkeleton, StatsCardSkeleton } from "../components/Skeleton";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from "recharts";
import { Search, SlidersHorizontal, TrendingUp, MapPin, GraduationCap, Briefcase } from "lucide-react";

function OrganisationDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [applications, setApplications] = useState([]);
  const [bulkCandidates, setBulkCandidates] = useState([]);
  const [loadingBulk, setLoadingBulk] = useState(false);
  const [candidateTab, setCandidateTab] = useState("users");
  const [filterView, setFilterView] = useState("all"); // "all", "eligible"
  const [searchQuery, setSearchQuery] = useState("");
  const [filterExp, setFilterExp] = useState("");       // "", "0-2", "2-5", "5+"
  const [filterEdu, setFilterEdu] = useState("");       // "", "bachelor", "master", "phd"
  const [filterLoc, setFilterLoc] = useState("");
  const [sortBy, setSortBy] = useState("score");        // "score", "name", "exp"
  const [analyticsTab, setAnalyticsTab] = useState(false);

  useEffect(() => {
    fetchJobs();

    // WebSocket listener for new applications
    socket.on("new_application", (data) => {
      toast.success(
        `New application received for ${data.jobTitle}! Score: ${Math.round(data.score * 100)}%`,
        {
          duration: 6000,
          icon: "📩",
        },
      );
      // Refresh candidates if the job is currently selected
      if (selectedJob) {
        fetchCandidates(selectedJob);
      }
    });

    return () => {
      socket.off("new_application");
    };
  }, [selectedJob]);

  async function fetchJobs() {
    try {
      const res = await api.get("/jobs");
      const orgJobs = res.data.jobs.filter((job) => job.org_id === user?.id);
      setJobs(orgJobs);
    } catch (err) {
      console.error("Error fetching jobs:", err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchBulkCandidates() {
    setLoadingBulk(true);
    setCandidateTab("bulk");
    try {
      const res = await api.get(`/match/bulk-candidates/${user.id}`);
      setBulkCandidates(res.data.candidates || []);
    } catch (err) {
      console.error("Error fetching bulk candidates:", err);
    } finally {
      setLoadingBulk(false);
    }
  }

  async function fetchCandidates(vacancy_id) {
    setLoadingCandidates(true);
    setSelectedJob(vacancy_id);
    try {
      const [candRes, appRes] = await Promise.all([
        api.get(`/match/candidates/${vacancy_id}`),
        api.get(`/applications/job/${vacancy_id}`),
      ]);
      setCandidates(candRes.data.candidates || []);
      setApplications(appRes.data.applications || []);
    } catch (err) {
      console.error("Error fetching:", err);
    } finally {
      setLoadingCandidates(false);
    }
  }

  // Status config for application lifecycle
  const STATUS_CONFIG = {
    applied: {
      label: "Applied",
      color: "text-blue-600 bg-blue-50 border-blue-200",
      next: ["shortlisted", "rejected"],
    },
    shortlisted: {
      label: "Shortlisted",
      color: "text-yellow-600 bg-yellow-50 border-yellow-200",
      next: ["interviewed", "rejected"],
    },
    interviewed: {
      label: "Interviewed",
      color: "text-purple-600 bg-purple-50 border-purple-200",
      next: ["hired", "rejected"],
    },
    hired: {
      label: "Hired",
      color: "text-green-600 bg-green-50 border-green-200",
      next: [],
    },
    rejected: {
      label: "Rejected",
      color: "text-red-600 bg-red-50 border-red-200",
      next: [],
    },
  };

  // Merge candidates (match_results) with applications (job_applications)
  const mergedCandidates = (() => {
    if (!selectedJob) return [];
    const merged = [];
    const seen = new Set();
    // Add all candidates with their match data, enrich with application data if available
    for (const c of candidates) {
      const app = applications.find((a) => a.user_id === c.user_id);
      merged.push({
        ...c,
        application_id: app?.application_id || null,
        status: app?.status || "applied",
        status_config: app?.status_config || STATUS_CONFIG.applied,
        applied_at: app?.applied_at || null,
        updated_at: app?.updated_at || null,
        has_applied: !!app,
      });
      seen.add(c.user_id);
    }
    // Add applications without match_results (shouldn't happen, but just in case)
    for (const a of applications) {
      if (!seen.has(a.user_id)) {
        merged.push({
          ...a,
          match_id: null,
          cosine_score: a.cosine_score || 0,
          composite_score: a.composite_score || 0,
          missing_skills: a.missing_skills || [],
          is_eligible: a.is_eligible || false,
          has_applied: true,
        });
        seen.add(a.user_id);
      }
    }
    // Sort by composite_score descending
    merged.sort((a, b) => (b.composite_score || 0) - (a.composite_score || 0));
    return merged;
  })();

  // Apply filterView, search, and extra filters to mergedCandidates
  const displayCandidates = useMemo(() => {
    let list = [...mergedCandidates];
    if (filterView === "eligible") list = list.filter((c) => c.is_eligible);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (c) =>
          c.name?.toLowerCase().includes(q) ||
          c.email?.toLowerCase().includes(q) ||
          c.location?.toLowerCase().includes(q)
      );
    }
    if (filterExp) {
      list = list.filter((c) => {
        const yrs = c.experience_years ?? 0;
        if (filterExp === "0-2") return yrs >= 0 && yrs <= 2;
        if (filterExp === "2-5") return yrs > 2 && yrs <= 5;
        if (filterExp === "5+") return yrs > 5;
        return true;
      });
    }
    if (filterEdu) {
      list = list.filter((c) =>
        c.education_level?.toLowerCase().includes(filterEdu.toLowerCase())
      );
    }
    if (filterLoc.trim()) {
      const loc = filterLoc.toLowerCase();
      list = list.filter((c) => c.location?.toLowerCase().includes(loc));
    }
    if (sortBy === "name") list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    else if (sortBy === "exp") list.sort((a, b) => (b.experience_years ?? 0) - (a.experience_years ?? 0));
    else list.sort((a, b) => (b.composite_score || 0) - (a.composite_score || 0));
    return list;
  }, [mergedCandidates, filterView, searchQuery, filterExp, filterEdu, filterLoc, sortBy]);

  // Analytics data derived from displayCandidates
  const analyticsSkillData = useMemo(() => {
    const freq = {};
    displayCandidates.forEach((c) =>
      (c.skills || []).forEach((s) => { freq[s] = (freq[s] || 0) + 1; })
    );
    return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }));
  }, [displayCandidates]);

  const analyticsScoreData = useMemo(() => {
    const buckets = [
      { range: "0-20%", min: 0, max: 0.2 },
      { range: "21-40%", min: 0.21, max: 0.4 },
      { range: "41-60%", min: 0.41, max: 0.6 },
      { range: "61-80%", min: 0.61, max: 0.8 },
      { range: "81-100%", min: 0.81, max: 1.0 },
    ];
    return buckets.map((b) => ({
      range: b.range,
      count: displayCandidates.filter(
        (c) => c.composite_score >= b.min && c.composite_score <= b.max
      ).length,
    }));
  }, [displayCandidates]);

  async function handleStatusChange(applicationId, newStatus) {
    try {
      await api.put(`/applications/${applicationId}/status`, {
        status: newStatus,
      });
      toast.success(`Application ${newStatus}`);
      fetchCandidates(selectedJob);
    } catch (err) {
      toast.error(
        err.response?.data?.error?.message || "Failed to update status",
      );
    }
  }

  async function handleExportCSV() {
    try {
      const res = await api.get(`/recommendations/export/${selectedJob}`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      const jobTitle =
        jobs.find((j) => j.vacancy_id === selectedJob)?.title || "candidates";
      link.setAttribute(
        "download",
        `${jobTitle.replace(/\s+/g, "_")}_candidates.csv`,
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success("CSV exported successfully!", { duration: 3000 });
    } catch {
      toast.error("Failed to export CSV");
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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f9fc]">
        <nav className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="max-w-6xl mx-auto flex justify-between items-center">
            <div className="h-6 bg-gray-200 rounded w-40 animate-pulse" />
            <div className="h-6 bg-gray-200 rounded w-20 animate-pulse" />
          </div>
        </nav>
        <div className="max-w-6xl mx-auto px-4 py-8">
          <div className="bg-gray-200 rounded-2xl h-28 mb-8 animate-pulse" />
          <div className="grid grid-cols-3 gap-4 mb-8">
            <StatsCardSkeleton />
            <StatsCardSkeleton />
            <StatsCardSkeleton />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </div>
            <div className="space-y-3">
              <CardSkeleton />
              <CardSkeleton />
            </div>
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
            <span className="hidden sm:inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full">
              <span>✨</span> Organisation
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/jobs/post")}
              className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-xl hover:bg-indigo-700 transition-all duration-200 shadow-sm hover:shadow-md active:scale-[0.97] font-medium"
            >
              + Post a Job
            </button>
            <button
              onClick={() => navigate("/cv/bulk-upload")}
              className="text-sm bg-white text-purple-700 border border-purple-200 px-4 py-2 rounded-xl hover:bg-purple-50 hover:border-purple-300 transition-all duration-200 shadow-sm font-medium"
            >
              Bulk Upload
            </button>
            {/* Profile button — navigates to full profile page */}
            <button
              onClick={() => navigate("/profile")}
              className="flex items-center gap-2 hover:bg-gray-100 rounded-xl px-3 py-2 transition-all duration-200 ml-1"
            >
              <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                {user?.name?.[0]?.toUpperCase() || "O"}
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
            <h2 className="text-xl font-bold">Welcome, {user?.name}! 👋</h2>
            <p className="text-blue-100 text-sm mt-1">
              {jobs.length > 0
                ? `You have ${jobs.length} active job posting${jobs.length > 1 ? "s" : ""}`
                : "Post your first job to start receiving candidates"}
            </p>
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          <button
            onClick={() => {
              setFilterView("all");
              setCandidateTab("users");
              const jobsSection = document.getElementById("jobs-section");
              if (jobsSection)
                jobsSection.scrollIntoView({ behavior: "smooth" });
            }}
            className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md hover:border-indigo-200 transition-all duration-300 text-left w-full"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
                <span className="text-xl">📋</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {jobs.length}
                </p>
                <p className="text-sm text-gray-500">Job Postings</p>
              </div>
            </div>
          </button>
          <button
            onClick={() => {
              setFilterView("eligible");
              setCandidateTab("users");
              if (!selectedJob && jobs.length > 0) {
                fetchCandidates(jobs[0].vacancy_id);
              }
            }}
            disabled={candidates.length === 0}
            className={`bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md text-left w-full transition-all duration-300 ${candidates.length === 0 ? "opacity-60 cursor-not-allowed" : "hover:border-emerald-200"}`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
                <span className="text-xl">✅</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {candidates.filter((c) => c.is_eligible).length}
                </p>
                <p className="text-sm text-gray-500">Eligible Candidates</p>
              </div>
            </div>
          </button>
          <button
            onClick={() => {
              setFilterView("all");
              setCandidateTab("users");
              if (!selectedJob && jobs.length > 0) {
                fetchCandidates(jobs[0].vacancy_id);
              }
            }}
            disabled={candidates.length === 0}
            className={`bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md text-left w-full transition-all duration-300 ${candidates.length === 0 ? "opacity-60 cursor-not-allowed" : "hover:border-violet-200"}`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center">
                <span className="text-xl">👥</span>
              </div>
              <div>
                <p className="text-3xl font-bold text-gray-800">
                  {candidates.length}
                </p>
                <p className="text-sm text-gray-500">Total Applicants</p>
              </div>
            </div>
          </button>
          {/* Filter indicator */}
          {filterView === "eligible" && (
            <div className="col-span-3 -mt-3">
              <span className="inline-flex items-center gap-1.5 text-xs bg-green-100 text-green-700 px-3 py-1.5 rounded-full border border-green-200">
                <span>🔍</span> Filtered: Showing eligible candidates only
                <button
                  onClick={() => setFilterView("all")}
                  className="ml-1 text-green-500 hover:text-green-700 font-bold"
                >
                  ×
                </button>
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Jobs list */}
          <div id="jobs-section">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">
              Your Job Postings
            </h3>
            {jobs.length === 0 ? (
              <div className="bg-white rounded-xl p-8 text-center shadow-sm border border-gray-100">
                <div className="text-5xl mb-4">📝</div>
                <p className="text-gray-400 mb-4">No jobs posted yet</p>
                <button
                  onClick={() => navigate("/jobs/post")}
                  className="text-sm bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Post your first job
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {jobs.map((job) => (
                  <div
                    key={job.vacancy_id}
                    onClick={() => fetchCandidates(job.vacancy_id)}
                    className={`bg-white rounded-xl p-5 shadow-sm border-2 cursor-pointer transition-all ${
                      selectedJob === job.vacancy_id
                        ? "border-blue-500 shadow-md"
                        : "border-gray-100 hover:border-blue-200 hover:shadow-md"
                    }`}
                  >
                    <p className="font-semibold text-gray-800">{job.title}</p>
                    <p className="text-sm text-gray-400 mt-1">
                      {job.employment_type}{" "}
                      {job.experience_level && `· ${job.experience_level}`}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      Deadline:{" "}
                      {job.deadline
                        ? new Date(job.deadline).toLocaleDateString()
                        : "N/A"}
                    </p>
                    {job.required_skills?.length > 0 && (
                      <div className="flex gap-1.5 mt-3 flex-wrap">
                        {job.required_skills.slice(0, 4).map((skill, i) => (
                          <span
                            key={i}
                            className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full"
                          >
                            {skill}
                          </span>
                        ))}
                        {job.required_skills.length > 4 && (
                          <span className="text-xs text-gray-400">
                            +{job.required_skills.length - 4} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Candidates panel with tabs */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold text-gray-800">
                  {selectedJob || candidateTab === "bulk"
                    ? "Candidates"
                    : "Select a job to view candidates"}
                </h3>
                <div className="flex bg-gray-100 rounded-lg p-0.5 ml-3">
                  <button
                    onClick={() => { setCandidateTab("users"); setAnalyticsTab(false); }}
                    className={`text-xs px-3 py-1.5 rounded-md transition-all ${
                      candidateTab === "users" && !analyticsTab
                        ? "bg-white text-gray-800 shadow-sm font-medium"
                        : "text-gray-500 hover:text-gray-700"
                    }`}
                  >
                    Applicants
                  </button>
                  <button
                    onClick={() => {
                      setCandidateTab("bulk");
                      setAnalyticsTab(false);
                      fetchBulkCandidates();
                    }}
                    className={`text-xs px-3 py-1.5 rounded-md transition-all ${
                      candidateTab === "bulk" && !analyticsTab
                        ? "bg-white text-gray-800 shadow-sm font-medium"
                        : "text-gray-500 hover:text-gray-700"
                    }`}
                  >
                    Bulk CVs
                  </button>
                  <button
                    onClick={() => setAnalyticsTab(true)}
                    disabled={!selectedJob}
                    className={`text-xs px-3 py-1.5 rounded-md transition-all flex items-center gap-1 ${
                      analyticsTab
                        ? "bg-white text-gray-800 shadow-sm font-medium"
                        : "text-gray-500 hover:text-gray-700"
                    } ${!selectedJob ? "opacity-40 cursor-not-allowed" : ""}`}
                  >
                    <TrendingUp className="w-3 h-3" /> Analytics
                  </button>
                </div>
              </div>
              {candidateTab === "users" &&
                selectedJob &&
                candidates.length > 0 && (
                  <button
                    onClick={handleExportCSV}
                    className="text-xs bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    Export CSV
                  </button>
                )}
            </div>

            {/* Analytics tab */}
            {analyticsTab && (
              <div className="space-y-5">
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                  <h4 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-indigo-500" /> Top Skills Among Candidates
                  </h4>
                  {analyticsSkillData.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-6">No skill data yet</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={analyticsSkillData} margin={{ top: 4, right: 8, left: -20, bottom: 40 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-35} textAnchor="end" interval={0} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                          {analyticsSkillData.map((_, i) => (
                            <Cell key={i} fill={`hsl(${230 + i * 8}, 65%, ${55 + i * 2}%)`} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                  <h4 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" /> Score Distribution
                  </h4>
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={analyticsScoreData} margin={{ top: 4, right: 8, left: -20, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {analyticsScoreData.map((entry, i) => (
                          <Cell
                            key={i}
                            fill={
                              entry.range.startsWith("81") || entry.range.startsWith("61")
                                ? "#22c55e"
                                : entry.range.startsWith("41")
                                ? "#eab308"
                                : "#f87171"
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                    <p className="text-2xl font-bold text-indigo-600">{displayCandidates.filter(c => c.is_eligible).length}</p>
                    <p className="text-xs text-gray-500 mt-1">Eligible</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                    <p className="text-2xl font-bold text-violet-600">
                      {displayCandidates.length > 0
                        ? Math.round((displayCandidates.reduce((a, c) => a + (c.composite_score || 0), 0) / displayCandidates.length) * 100)
                        : 0}%
                    </p>
                    <p className="text-xs text-gray-500 mt-1">Avg. Score</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                    <p className="text-2xl font-bold text-amber-600">
                      {displayCandidates.length > 0
                        ? (displayCandidates.reduce((a, c) => a + (c.experience_years ?? 0), 0) / displayCandidates.length).toFixed(1)
                        : 0}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">Avg. Years Exp.</p>
                  </div>
                </div>
              </div>
            )}

            {/* User Applicants tab with lifecycle */}
            {candidateTab === "users" && !analyticsTab && (
              <>
                {/* Search & Filter bar */}
                {selectedJob && (
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 mb-3 flex flex-wrap gap-2 items-center">
                    <div className="relative flex-1 min-w-[140px]">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Search name, email, location…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"
                      />
                    </div>
                    <select
                      value={filterExp}
                      onChange={(e) => setFilterExp(e.target.value)}
                      className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                    >
                      <option value="">All Experience</option>
                      <option value="0-2">0 – 2 yrs</option>
                      <option value="2-5">2 – 5 yrs</option>
                      <option value="5+">5+ yrs</option>
                    </select>
                    <select
                      value={filterEdu}
                      onChange={(e) => setFilterEdu(e.target.value)}
                      className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                    >
                      <option value="">All Education</option>
                      <option value="bachelor">Bachelor</option>
                      <option value="master">Master</option>
                      <option value="phd">PhD</option>
                    </select>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                    >
                      <option value="score">Sort: Score</option>
                      <option value="name">Sort: Name</option>
                      <option value="exp">Sort: Experience</option>
                    </select>
                    {(searchQuery || filterExp || filterEdu || filterLoc) && (
                      <button
                        onClick={() => { setSearchQuery(""); setFilterExp(""); setFilterEdu(""); setFilterLoc(""); }}
                        className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1.5 rounded-lg hover:bg-gray-100"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
                {loadingCandidates ? (
                  <div className="space-y-3">
                    <CardSkeleton />
                    <CardSkeleton />
                    <CardSkeleton />
                  </div>
                ) : displayCandidates.length === 0 && selectedJob ? (
                  <div className="bg-white rounded-xl p-8 text-center shadow-sm border border-gray-100">
                    <div className="text-5xl mb-4">👥</div>
                    <p className="text-gray-400">No applicants yet</p>
                    <p className="text-xs text-gray-300 mt-1">
                      Candidates will appear here when they apply
                    </p>
                  </div>
                ) : selectedJob ? (
                  <div className="space-y-3">
                    {displayCandidates.map((app, index) => (
                      <div
                        key={app.application_id || app.match_id || index}
                        className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
                      >
                        <div className="flex flex-col lg:flex-row justify-between items-start gap-3">
                          <div className="flex-1 w-full">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="w-6 h-6 rounded-full bg-gray-100 text-gray-500 text-xs flex items-center justify-center font-medium shrink-0">
                                {index + 1}
                              </span>
                              <button
                                onClick={() =>
                                  navigate(`/profile/${app.user_id}`)
                                }
                                className="font-semibold text-gray-800 hover:text-blue-600 hover:underline text-left"
                              >
                                {app.name}
                              </button>
                              {!app.has_applied && (
                                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-medium border border-yellow-200">
                                  Auto-matched
                                </span>
                              )}
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full font-medium border ${app.status_config?.color || "text-gray-600 bg-gray-50 border-gray-200"}`}
                              >
                                {app.status_config?.label || "Applied"}
                              </span>
                              {app.is_eligible ? (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                                  Eligible
                                </span>
                              ) : (
                                <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">
                                  Below Threshold
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-gray-500 mt-0.5 ml-8">
                              {app.email}
                            </p>
                            {/* Metadata badges */}
                            <div className="ml-8 mt-1 flex flex-wrap gap-2">
                              {app.experience_years != null && (
                                <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-600 border border-blue-100 px-2 py-0.5 rounded-full">
                                  <Briefcase className="w-3 h-3" /> {app.experience_years}y exp
                                </span>
                              )}
                              {app.education_level && (
                                <span className="inline-flex items-center gap-1 text-xs bg-violet-50 text-violet-600 border border-violet-100 px-2 py-0.5 rounded-full">
                                  <GraduationCap className="w-3 h-3" /> {app.education_level}
                                </span>
                              )}
                              {app.location && (
                                <span className="inline-flex items-center gap-1 text-xs bg-emerald-50 text-emerald-600 border border-emerald-100 px-2 py-0.5 rounded-full">
                                  <MapPin className="w-3 h-3" /> {app.location}
                                </span>
                              )}
                            </div>
                            {app.missing_skills?.length > 0 && (
                              <div className="ml-8 mt-2">
                                <p className="text-xs text-gray-500 mb-1">
                                  Missing skills:
                                </p>
                                <div className="flex gap-1.5 flex-wrap">
                                  {app.missing_skills
                                    .slice(0, 3)
                                    .map((skill, i) => (
                                      <span
                                        key={i}
                                        className="text-xs bg-orange-50 text-orange-600 border border-orange-200 px-2 py-0.5 rounded-full"
                                      >
                                        {skill}
                                      </span>
                                    ))}
                                  {app.missing_skills.length > 3 && (
                                    <span className="text-xs text-gray-400">
                                      +{app.missing_skills.length - 3} more
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 lg:flex-col lg:items-end shrink-0">
                            <div
                              className={`text-base font-bold px-4 py-2 rounded-xl border ${getScoreColor(app.composite_score * 100)}`}
                            >
                              {Math.round(app.composite_score * 100)}%
                            </div>
                            {app.has_applied &&
                              app?.status !== "hired" &&
                              app?.status !== "rejected" && (
                                <div className="flex gap-1.5">
                                  {app.status === "applied" && (
                                    <button
                                      onClick={() =>
                                        handleStatusChange(
                                          app.application_id,
                                          "shortlisted",
                                        )
                                      }
                                      className="text-xs bg-yellow-500 hover:bg-yellow-600 text-white px-2.5 py-1.5 rounded-lg transition-colors"
                                    >
                                      Shortlist
                                    </button>
                                  )}
                                  {app.status === "shortlisted" && (
                                    <button
                                      onClick={() =>
                                        handleStatusChange(
                                          app.application_id,
                                          "interviewed",
                                        )
                                      }
                                      className="text-xs bg-purple-500 hover:bg-purple-600 text-white px-2.5 py-1.5 rounded-lg transition-colors"
                                    >
                                      Interview
                                    </button>
                                  )}
                                  {app.status === "interviewed" && (
                                    <button
                                      onClick={() =>
                                        handleStatusChange(
                                          app.application_id,
                                          "hired",
                                        )
                                      }
                                      className="text-xs bg-green-500 hover:bg-green-600 text-white px-2.5 py-1.5 rounded-lg transition-colors"
                                    >
                                      Hire
                                    </button>
                                  )}
                                  <button
                                    onClick={() =>
                                      handleStatusChange(
                                        app.application_id,
                                        "rejected",
                                      )
                                    }
                                    className="text-xs bg-red-400 hover:bg-red-500 text-white px-2.5 py-1.5 rounded-lg transition-colors"
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white rounded-xl p-12 text-center shadow-sm border border-gray-100">
                    <div className="text-5xl mb-4">👆</div>
                    <p className="text-gray-400">
                      Click a job to view its applicants
                    </p>
                  </div>
                )}
              </>
            )}

            {/* Bulk CVs tab */}
            {candidateTab === "bulk" && (
              <>
                {loadingBulk ? (
                  <div className="space-y-3">
                    <CardSkeleton />
                    <CardSkeleton />
                    <CardSkeleton />
                  </div>
                ) : bulkCandidates.length === 0 ? (
                  <div className="bg-white rounded-xl p-8 text-center shadow-sm border border-gray-100">
                    <div className="text-5xl mb-4">📦</div>
                    <p className="text-gray-400">No bulk CVs imported yet</p>
                    <p className="text-xs text-gray-300 mt-1">
                      Go to Bulk Upload to import CVs
                    </p>
                    <button
                      onClick={() => navigate("/cv/bulk-upload")}
                      className="mt-4 text-sm bg-purple-600 text-white px-6 py-2 rounded-lg hover:bg-purple-700 transition-colors"
                    >
                      Upload Bulk CVs
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bulkCandidates.map((candidate, index) => (
                      <div
                        key={candidate.match_id}
                        className="bg-white rounded-xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
                      >
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-600 text-xs flex items-center justify-center font-medium">
                                {index + 1}
                              </span>
                              <p className="font-semibold text-gray-800">
                                {candidate.cv_name}
                              </p>
                              <span className="text-xs bg-purple-100 text-purple-600 px-2 py-0.5 rounded-full font-medium">
                                Bulk
                              </span>
                              {candidate.is_eligible ? (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                                  Eligible
                                </span>
                              ) : (
                                <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">
                                  Below Threshold
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-gray-500 mt-0.5 ml-8">
                              {candidate.job_title}
                            </p>
                            {candidate.skills?.length > 0 && (
                              <div className="ml-8 mt-2 flex gap-1.5 flex-wrap">
                                {candidate.skills
                                  .slice(0, 4)
                                  .map((skill, i) => (
                                    <span
                                      key={i}
                                      className="text-xs bg-blue-50 text-blue-600 border border-blue-200 px-2 py-0.5 rounded-full"
                                    >
                                      {skill}
                                    </span>
                                  ))}
                                {candidate.skills.length > 4 && (
                                  <span className="text-xs text-gray-400">
                                    +{candidate.skills.length - 4} more
                                  </span>
                                )}
                              </div>
                            )}
                            {candidate.missing_skills?.length > 0 && (
                              <div className="ml-8 mt-2">
                                <p className="text-xs text-gray-500 mb-1">
                                  Missing skills:
                                </p>
                                <div className="flex gap-1.5 flex-wrap">
                                  {candidate.missing_skills
                                    .slice(0, 3)
                                    .map((skill, i) => (
                                      <span
                                        key={i}
                                        className="text-xs bg-orange-50 text-orange-600 border border-orange-200 px-2 py-0.5 rounded-full"
                                      >
                                        {skill}
                                      </span>
                                    ))}
                                  {candidate.missing_skills.length > 3 && (
                                    <span className="text-xs text-gray-400">
                                      +{candidate.missing_skills.length - 3}{" "}
                                      more
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="text-right ml-4">
                            <div
                              className={`text-base font-bold px-4 py-2 rounded-xl border ${getScoreColor(candidate.composite_score * 100)}`}
                            >
                              {Math.round(candidate.composite_score * 100)}%
                            </div>
                            <p className="text-xs text-gray-400 mt-1">
                              {getScoreLabel(candidate.composite_score * 100)}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default OrganisationDashboard;
