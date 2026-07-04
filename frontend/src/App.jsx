import { Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import Login from "./pages/Login";
import Register from "./pages/Register";
import JobSeekerDashboard from "./pages/JobSeekerDashboard";
import OrganisationDashboard from "./pages/OrganisationDashboard";
import CVUpload from "./pages/CVUpload";
import PostJob from "./pages/PostJob";
import BulkCVUpload from "./pages/BulkCVUpload";
import Profile from "./pages/Profile";
import ProtectedRoute from "./components/ProtectedRoute";

function App() {
  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 5000,
          style: {
            background: "#1f2937",
            color: "#fff",
            borderRadius: "12px",
            padding: "16px",
          },
          success: {
            iconTheme: {
              primary: "#10b981",
              secondary: "#fff",
            },
          },
          error: {
            iconTheme: {
              primary: "#ef4444",
              secondary: "#fff",
            },
          },
        }}
      />
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Job seeker only routes */}
        <Route
          path="/dashboard/jobseeker"
          element={
            <ProtectedRoute allowedRole="user">
              <JobSeekerDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cv/upload"
          element={
            <ProtectedRoute allowedRole="user">
              <CVUpload />
            </ProtectedRoute>
          }
        />

        {/* Organisation only routes */}
        <Route
          path="/dashboard/organisation"
          element={
            <ProtectedRoute allowedRole="organisation">
              <OrganisationDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/jobs/post"
          element={
            <ProtectedRoute allowedRole="organisation">
              <PostJob />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cv/bulk-upload"
          element={
            <ProtectedRoute allowedRole="organisation">
              <BulkCVUpload />
            </ProtectedRoute>
          }
        />

        {/* Shared routes (both roles) */}
        <Route
          path="/profile"
          element={
            <ProtectedRoute allowedRole={["user", "organisation"]}>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile/:userId"
          element={
            <ProtectedRoute allowedRole={["user", "organisation"]}>
              <Profile />
            </ProtectedRoute>
          }
        />
      </Routes>
    </>
  );
}

export default App;
