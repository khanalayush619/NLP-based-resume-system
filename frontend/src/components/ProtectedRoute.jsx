import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function ProtectedRoute({ children, allowedRole }) {
  const { user } = useAuth();

  // Not logged in → redirect to login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Check role access — supports both single role and array of roles
  if (allowedRole) {
    const allowedRoles = Array.isArray(allowedRole)
      ? allowedRole
      : [allowedRole];
    if (!allowedRoles.includes(user.user_type)) {
      // Redirect to their correct dashboard
      if (user.user_type === "user") {
        return <Navigate to="/dashboard/jobseeker" replace />;
      } else {
        return <Navigate to="/dashboard/organisation" replace />;
      }
    }
  }

  return children;
}

export default ProtectedRoute;
