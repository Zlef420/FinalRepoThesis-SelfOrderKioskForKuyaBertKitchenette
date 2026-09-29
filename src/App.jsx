import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { CartProvider } from "./context/CartContext";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./context/ProtectedRoute";
import IntroPage from "./pages/IntroPage";
import Home from "./pages/Home";
import ReviewOrder from "./pages/ReviewOrder";
import OrderConfirmation from "./pages/OrderConfirmation";
import LoginPage from "./pages/LoginPage";
import CashierScreen from "./pages/CashierScreen";
import AdminPage from "./pages/AdminPage";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Toaster position="top-right" />
          <Routes>
            <Route path="/" element={<IntroPage />} />
            <Route path="/home" element={<Home />} />
            <Route path="/review-order" element={<ReviewOrder />} />
            <Route path="/order-conf" element={<OrderConfirmation />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/setup" element={<LoginPage setup />} />
            <Route
              path="/cashier-screen"
              element={
                <ProtectedRoute>
                  <CashierScreen />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin-page"
              element={
                <ProtectedRoute allowedRole="admin">
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ewallet-payment"
              element={<Navigate to="/review-order" replace />}
            />
            <Route
              path="*"
              element={
                <main className="page">
                  <h1 className="page-title">Page not found</h1>
                  <Link to="/" className="btn mt-6">
                    Back to kiosk
                  </Link>
                </main>
              }
            />
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
