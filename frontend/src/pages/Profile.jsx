import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import toast from "react-hot-toast";

function Profile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { userId } = useParams();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editName, setEditName] = useState("");
  const [editCareer, setEditCareer] = useState("");
  const [editSubRole, setEditSubRole] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [careerCategories, setCareerCategories] = useState([]);
  const [careerSubRoles, setCareerSubRoles] = useState({});
  const [suggestedSubRole, setSuggestedSubRole] = useState(null);
  const [suggestingSubRole, setSuggestingSubRole] = useState(false);

  // Determine if this is the user's own profile or viewing someone else
  const isOwnProfile = !userId || userId === user?.id;
  const profileId = userId || user?.id;

  useEffect(() => {
    fetchProfile();
    fetchCareers();
  }, [userId, user?.id]);

  async function fetchCareers() {
    try {
      const res = await api.get("/llm/careers");
      setCareerCategories(res.data.categories || []);
      setCareerSubRoles(res.data.sub_roles || {});
    } catch (err) {
      console.log("Could not fetch careers");
    }
  }

  async function fetchProfile() {
    try {
      setLoading(true);
      const res = await api.get(`/users/${profileId}/profile`);
      const p = res.data.profile;
      setProfile(p);
      setEditName(p.name || "");
      setEditCareer(p.preferred_career || "");
      setEditSubRole(p.sub_role || "");
    } catch (err) {
      console.error("Error fetching profile:", err);
      toast.error("Failed to load profile");
      navigate("/login");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!editName.trim()) {
      toast.error("Name cannot be empty");
      return;
    }
    if (newPassword && !currentPassword) {
      toast.error("Current password is required to change password");
      return;
    }

    try {
      setSaving(true);
      const body = { name: editName.trim() };
      if (editCareer) body.preferred_career = editCareer;
      if (editSubRole) body.sub_role = editSubRole;
      if (newPassword && currentPassword) {
        body.current_password = currentPassword;
        body.new_password = newPassword;
      }
      await api.put("/users/profile", body);
      toast.success("Profile updated successfully");

      // Refresh profile
      await fetchProfile();
      setCurrentPassword("");
      setNewPassword("");

      // Trigger background roadmap generation (fire & forget before reload)
      api.post("/llm/precache-roadmap").catch(() => {});

      // Update the user in localStorage (name + preferred_career)
      if (user) {
        const updatedUser = {
          ...user,
          name: editName.trim(),
          preferred_career: editCareer || user.preferred_career,
          sub_role: editSubRole || user.sub_role,
        };
        localStorage.setItem("user", JSON.stringify(updatedUser));
        // Reload to refresh AuthContext with updated user
        window.location.reload();
      }
    } catch (err) {
      const msg =
        err.response?.data?.error?.message || "Failed to update profile";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  // Loading skeleton
  if (loading) {
    return (
      <div className="min-h-screen bg-linear-to-br from-gray-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
        <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 w-full max-w-2xl animate-pulse">
          <div className="flex items-center gap-4 mb-8">
            <div className="w-16 h-16 rounded-full bg-gray-200" />
            <div className="space-y-2">
              <div className="h-6 bg-gray-200 rounded w-48" />
              <div className="h-4 bg-gray-200 rounded w-32" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="h-10 bg-gray-200 rounded-xl" />
            <div className="h-10 bg-gray-200 rounded-xl" />
            <div className="h-10 bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-50 via-blue-50 to-purple-50">
      {/* Navigation bar */}
      <nav className="bg-white/80 backdrop-blur-xl border-b border-gray-100/80 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
            <span className="text-sm font-medium">Back</span>
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-linear-to-br from-blue-500 to-purple-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              {profile.name?.[0]?.toUpperCase() || "U"}
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Profile Header */}
        <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <div className="w-20 h-20 rounded-full bg-linear-to-br from-blue-500 to-purple-600 text-white flex items-center justify-center font-bold text-3xl shadow-md shrink-0">
              {profile.name?.[0]?.toUpperCase() || "U"}
            </div>
            <div className="flex-1">
              <h1 className="text-2xl font-bold text-gray-800">
                {profile.name}
              </h1>
              <p className="text-gray-500 mt-1">{profile.email}</p>
              <div className="flex items-center gap-2 mt-2">
                <span
                  className={`text-xs px-3 py-1 rounded-full font-medium border ${
                    profile.role === "user"
                      ? "bg-green-50 text-green-700 border-green-200"
                      : "bg-blue-50 text-blue-700 border-blue-200"
                  }`}
                >
                  {profile.role === "user" ? "Job Seeker" : "Organisation"}
                </span>
                {profile.industry && (
                  <span className="text-xs bg-purple-50 text-purple-700 px-3 py-1 rounded-full font-medium border border-purple-200">
                    {profile.industry}
                  </span>
                )}
                <span className="text-xs text-gray-400">
                  Joined{" "}
                  {new Date(profile.created_at).toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {isOwnProfile && profile.role === "user" && (
          <>
            {/* Edit Profile Section */}
            <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 mb-6">
              <h2 className="text-lg font-semibold text-gray-800 mb-6 flex items-center gap-2">
                <span className="text-blue-500">✏️</span> Edit Profile
              </h2>
              <form onSubmit={handleSave} className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={profile.email}
                    disabled
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    Email cannot be changed
                  </p>
                </div>
                <hr className="border-gray-100" />
                {/* Preferred Career */}
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    🎯 Preferred Career
                  </label>
                  <select
                    value={editCareer}
                    onChange={(e) => {
                      setEditCareer(e.target.value);
                      setEditSubRole("");
                      setSuggestedSubRole(null);
                      // If user has CV skills, ask AI to suggest best sub-role
                      if (e.target.value && profile?.cv?.skills?.length > 0) {
                        setSuggestingSubRole(true);
                        api
                          .post("/llm/suggest-subrole", {
                            career: e.target.value,
                            skills: profile.cv.skills,
                          })
                          .then((res) => {
                            if (res.data.suggested_subrole) {
                              setSuggestedSubRole(res.data.suggested_subrole);
                              setEditSubRole(res.data.suggested_subrole);
                            }
                          })
                          .catch(() => {})
                          .finally(() => setSuggestingSubRole(false));
                      }
                    }}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                  >
                    <option value="">Select your target career...</option>
                    {careerCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat
                          .replace(/-/g, " ")
                          .replace(/\b\w/g, (l) => l.toUpperCase())}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-400 mt-1">
                    AI will analyze your CV against this career and generate a
                    personalized learning roadmap
                  </p>
                </div>

                {/* Sub-role selector (shown when a career is selected) */}
                {editCareer && (
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1.5">
                      🔬 Sub-role
                    </label>
                    <div className="relative">
                      <select
                        value={editSubRole}
                        onChange={(e) => setEditSubRole(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-purple-400 focus:ring-2 focus:ring-purple-100 outline-none transition-all text-gray-800"
                      >
                        <option value="">General — all sub-roles</option>
                        {(careerSubRoles[editCareer] || []).map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                      {suggestingSubRole && (
                        <div className="absolute right-10 top-1/2 -translate-y-1/2">
                          <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-full animate-pulse">
                            AI suggesting...
                          </span>
                        </div>
                      )}
                    </div>
                    {suggestedSubRole && !editSubRole && (
                      <p className="text-xs text-purple-600 mt-1">
                        🤖 AI suggests: <strong>{suggestedSubRole}</strong>.{" "}
                        <button
                          type="button"
                          onClick={() => setEditSubRole(suggestedSubRole)}
                          className="underline hover:text-purple-800"
                        >
                          Use this
                        </button>
                      </p>
                    )}
                    {suggestedSubRole && editSubRole === suggestedSubRole && (
                      <p className="text-xs text-green-600 mt-1">
                        ✅ AI-recommended sub-role based on your CV
                      </p>
                    )}
                    <p className="text-xs text-gray-400 mt-1">
                      Picking a specific sub-role makes your AI roadmap more
                      targeted
                    </p>
                  </div>
                )}
                <hr className="border-gray-100" />
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                    placeholder="Leave blank to keep current"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                    placeholder="Required to change password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-linear-to-r from-blue-500 to-purple-600 text-white px-6 py-3 rounded-xl font-medium hover:from-blue-600 hover:to-purple-700 transition-all duration-200 shadow-md shadow-blue-200/50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </form>
            </div>

            {/* My CV Section */}
            <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 mb-6">
              <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
                <span className="text-blue-500">📄</span> My CV
              </h2>
              {profile.cv?.has_cv ? (
                <div>
                  <div className="flex items-center justify-between bg-blue-50/50 rounded-2xl p-4 border border-blue-100/60 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                        <span className="text-lg">📄</span>
                      </div>
                      <div>
                        <p className="font-medium text-gray-800 text-sm">
                          {profile.cv.file_path?.split(/[\\/]/).pop() ||
                            "Resume"}
                        </p>
                        <p className="text-xs text-gray-400">
                          Uploaded:{" "}
                          {profile.cv.uploaded_at
                            ? new Date(
                                profile.cv.uploaded_at,
                              ).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })
                            : "N/A"}
                        </p>
                      </div>
                    </div>
                    <a
                      href={`http://localhost:3000/${profile.cv.file_path.replace(/^\.\//, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm bg-white text-blue-600 border border-blue-200 px-4 py-2 rounded-xl hover:bg-blue-50 transition-all font-medium"
                    >
                      Download
                    </a>
                  </div>

                  {profile.cv.skills?.length > 0 && (
                    <div className="mb-4">
                      <p className="text-sm font-medium text-gray-600 mb-2">
                        Extracted Skills:
                      </p>
                      <div className="flex gap-1.5 flex-wrap">
                        {profile.cv.skills.slice(0, 15).map((skill, i) => (
                          <span
                            key={i}
                            className="text-xs bg-linear-to-r from-blue-50 to-purple-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full font-medium"
                          >
                            {skill}
                          </span>
                        ))}
                        {profile.cv.skills.length > 15 && (
                          <span className="text-xs text-gray-400">
                            +{profile.cv.skills.length - 15} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {profile.cv.extracted_text && (
                    <div>
                      <p className="text-sm font-medium text-gray-600 mb-2">
                        CV Preview:
                      </p>
                      <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                        <p className="text-sm text-gray-600 whitespace-pre-wrap line-clamp-6">
                          {profile.cv.extracted_text}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-8">
                  <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                    <span className="text-2xl">📄</span>
                  </div>
                  <p className="text-gray-500 mb-4">No CV uploaded yet</p>
                  <button
                    onClick={() => navigate("/cv/upload")}
                    className="bg-linear-to-r from-blue-500 to-purple-600 text-white px-6 py-2.5 rounded-xl font-medium hover:from-blue-600 hover:to-purple-700 transition-all duration-200 shadow-md shadow-blue-200/50"
                  >
                    Upload CV
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* Org profile — show company info instead of CV */}
        {isOwnProfile && profile.role === "organisation" && (
          <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 mb-6">
            <h2 className="text-lg font-semibold text-gray-800 mb-6 flex items-center gap-2">
              <span className="text-blue-500">✏️</span> Edit Profile
            </h2>
            <form onSubmit={handleSave} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1.5">
                  Company Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                  placeholder="Company name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  value={profile.email}
                  disabled
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed"
                />
              </div>
              {profile.industry && (
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1.5">
                    Industry
                  </label>
                  <input
                    type="text"
                    value={profile.industry}
                    disabled
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed"
                  />
                </div>
              )}
              <hr className="border-gray-100" />
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1.5">
                  New Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                  placeholder="Leave blank to keep current"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1.5">
                  Current Password
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white/50 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-gray-800"
                  placeholder="Required to change password"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full bg-linear-to-r from-blue-500 to-purple-600 text-white px-6 py-3 rounded-xl font-medium hover:from-blue-600 hover:to-purple-700 transition-all duration-200 shadow-md shadow-blue-200/50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </form>
          </div>
        )}

        {/* Viewing someone else's profile (read-only) */}
        {!isOwnProfile && (
          <div className="bg-white/80 backdrop-blur-xl rounded-3xl p-8 shadow-xl shadow-black/5 border border-gray-100/80 mb-6">
            <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <span className="text-blue-500">💡</span> Skills & CV
            </h2>
            {profile.cv?.has_cv ? (
              <div>
                {profile.cv.skills?.length > 0 && (
                  <div className="mb-4">
                    <p className="text-sm font-medium text-gray-600 mb-2">
                      Skills:
                    </p>
                    <div className="flex gap-1.5 flex-wrap">
                      {profile.cv.skills.slice(0, 20).map((skill, i) => (
                        <span
                          key={i}
                          className="text-xs bg-linear-to-r from-blue-50 to-purple-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full font-medium"
                        >
                          {skill}
                        </span>
                      ))}
                      {profile.cv.skills.length > 20 && (
                        <span className="text-xs text-gray-400">
                          +{profile.cv.skills.length - 20} more
                        </span>
                      )}
                    </div>
                  </div>
                )}
                {profile.cv.extracted_text && (
                  <div>
                    <p className="text-sm font-medium text-gray-600 mb-2">
                      CV Preview:
                    </p>
                    <div className="bg-gray-50 rounded-xl p-4 border border-gray-100 max-h-60 overflow-y-auto">
                      <p className="text-sm text-gray-600 whitespace-pre-wrap">
                        {profile.cv.extracted_text}
                      </p>
                    </div>
                  </div>
                )}
                {profile.cv.file_path && (
                  <div className="mt-4">
                    <a
                      href={`http://localhost:3000/${profile.cv.file_path.replace(/^\.\//, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm bg-white text-blue-600 border border-blue-200 px-4 py-2 rounded-xl hover:bg-blue-50 transition-all font-medium"
                    >
                      📄 Download CV
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8">
                <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl">📄</span>
                </div>
                <p className="text-gray-500">No CV uploaded yet</p>
              </div>
            )}
          </div>
        )}

        {/* Logout button for own profile */}
        {isOwnProfile && (
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="w-full text-center text-red-400 hover:text-red-600 transition-colors py-4 text-sm font-medium"
          >
            Sign Out
          </button>
        )}
      </div>
    </div>
  );
}

export default Profile;
