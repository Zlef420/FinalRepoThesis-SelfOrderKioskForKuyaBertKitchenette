import { useEffect, useState } from "react";
export default function Footer() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <footer className="site-footer no-print">
      <span>Good food. Made with care.</span>
      <time>
        {now.toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}
      </time>
    </footer>
  );
}
