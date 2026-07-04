import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";

function Login() {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    user_type: "user",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await api.post("/auth/login", formData);
      login(res.data.user, res.data.token);

      if (res.data.user.user_type === "user") {
        navigate("/dashboard/jobseeker");
      } else {
        navigate("/dashboard/organisation");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Login failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc] flex items-center justify-center px-4">
      <div className="bg-white rounded-3xl shadow-lg border border-gray-100 w-full max-w-md p-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-indigo-600 flex items-center justify-center mx-auto mb-4 shadow-lg">
            <span className="text-3xl">🔍</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">ResumeMatch AI</h1>
          <p className="text-gray-500 text-sm mt-2">Login to your account</p>
        </div>

        {/* Error message */}
        {error && (
          <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Role selector */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 uppercase tracking-wider">
              I am a
            </label>
            <div className="flex gap-2">
              <label
                className={`flex-1 cursor-pointer rounded-xl border-2 p-3 text-center transition-all ${formData.user_type === "user" ? "border-blue-500 bg-blue-50/50" : "border-gray-200 bg-white hover:border-gray-300"}`}
              >
                <input
                  type="radio"
                  name="user_type"
                  value="user"
                  checked={formData.user_type === "user"}
                  onChange={handleChange}
                  className="hidden"
                />
                <span className="text-lg block mb-0.5">🙋</span>
                <span
                  className={`text-xs font-medium ${formData.user_type === "user" ? "text-blue-700" : "text-gray-500"}`}
                >
                  Job Seeker
                </span>
              </label>
              <label
                className={`flex-1 cursor-pointer rounded-xl border-2 p-3 text-center transition-all ${formData.user_type === "organisation" ? "border-purple-500 bg-purple-50/50" : "border-gray-200 bg-white hover:border-gray-300"}`}
              >
                <input
                  type="radio"
                  name="user_type"
                  value="organisation"
                  checked={formData.user_type === "organisation"}
                  onChange={handleChange}
                  className="hidden"
                />
                <span className="text-lg block mb-0.5">🏢</span>
                <span
                  className={`text-xs font-medium ${formData.user_type === "organisation" ? "text-purple-700" : "text-gray-500"}`}
                >
                  Organisation
                </span>
              </label>
            </div>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 uppercase tracking-wider">
              Email
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                📧
              </span>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@email.com"
                required
                className="w-full border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all bg-white/50"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5 uppercase tracking-wider">
              Password
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                🔒
              </span>
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
                required
                className="w-full border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all bg-white/50"
              />
            </div>
          </div>

          {/* Submit button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-linear-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-semibold py-3 rounded-xl text-sm transition-all duration-200 disabled:opacity-50 shadow-lg shadow-blue-200/40 hover:shadow-xl hover:shadow-blue-300/40 active:scale-[0.98]"
          >
            {loading ? "Logging in..." : "Sign In"}
          </button>
        </form>

        {/* Register link */}
        <p className="text-center text-sm text-gray-500 mt-6">
          Don't have an account?{" "}
          <Link
            to="/register"
            className="text-blue-600 hover:text-blue-700 font-medium hover:underline"
          >
            Create one here
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Login;
