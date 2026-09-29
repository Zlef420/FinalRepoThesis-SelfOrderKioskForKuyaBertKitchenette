import { Link } from "react-router-dom";
import { ChefHat, LogIn } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Header() {
  const { user } = useAuth();
  return (
    <header className="site-header no-print">
      <Link to="/" className="brand">
        <span className="brand-icon">
          <ChefHat size={27} />
        </span>
        <span>
          Kuya Bert’s<small>KITCHENETTE</small>
        </span>
      </Link>
      <Link
        className="staff-link"
        to={
          user
            ? user.role === "admin"
              ? "/admin-page"
              : "/cashier-screen"
            : "/login"
        }
      >
        <LogIn size={17} />
        {user ? "Staff dashboard" : "Staff login"}
      </Link>
    </header>
  );
}
