import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

export default function ProtectedRoute({ children, allowedRole }) {
  const { user, loading } = useAuth();
  if (loading) return <main className="page">Checking your session…</main>;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRole === "admin" && user.role !== "admin")
    return <Navigate to="/cashier-screen" replace />;
  return children;
}
