/**
 * Hinweis, wenn der Browser offline ist. Das Kapitel bleibt lesbar,
 * sobald es der Service Worker gecacht hat.
 */
import { useEffect, useState } from "react";

export default function OfflineNotice() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="status" style={{
      position: "fixed", bottom: "1rem", left: "50%", transform: "translateX(-50%)",
      zIndex: 80, maxWidth: "28rem", padding: "0.6rem 0.9rem",
      background: "#1c1917", color: "#fafaf9", borderRadius: 6,
      fontFamily: "Georgia, serif", fontSize: "0.9rem", lineHeight: 1.4,
      boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
    }}>
      Keine Verbindung. Bereits geladene Kapitel bleiben lesbar.
    </div>
  );
}
