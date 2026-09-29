import { useState } from "react";
import MenuList from "../components/MenuList";
import TransactionList from "../components/TransactionList";
import PaymentHistory from "../components/PaymentHistory";
import Settings from "../components/Settings";
import StaffFrame from "../components/staff/StaffFrame";

const views = {
  menu: MenuList,
  orders: TransactionList,
  payments: PaymentHistory,
  settings: Settings,
};

export default function AdminPage() {
  const [view, setView] = useState("menu");
  const ActiveView = views[view];
  return (
    <StaffFrame title="Administration">
      <nav
        aria-label="Administration sections"
        className="mb-6 flex flex-wrap gap-2 print:hidden"
      >
        {[
          ["menu", "Menu"],
          ["orders", "Order history"],
          ["payments", "Payment history"],
          ["settings", "Accounts & settings"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={view === key ? "btn" : "btn-secondary"}
            aria-current={view === key ? "page" : undefined}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      <ActiveView />
    </StaffFrame>
  );
}
