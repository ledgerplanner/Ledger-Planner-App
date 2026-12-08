import React, { useState, useEffect, useMemo } from "react";

const getOrdinalNum = (n) =>
  n + (n > 0 ? ["th", "st", "nd", "rd"][(n > 3 && n < 21) || n % 10 > 3 ? 0 : n % 10] : "");

const formatHeroDateTime = (date) => {
  const weekday = date.toLocaleDateString("en-US", { weekday: "long" }).toUpperCase();
  const month = date.toLocaleDateString("en-US", { month: "long" }).toUpperCase();
  const dayOrdinal = getOrdinalNum(date.getDate()).toUpperCase();
  const year = date.getFullYear();
  const formattedTime = date
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .toUpperCase();

  return `${weekday}, ${month} ${dayOrdinal}, ${year} — ${formattedTime}`;
};

export default function LiveClockHeader({ isDarkMode = false }) {
  const [minuteKey, setMinuteKey] = useState(() => Math.floor(Date.now() / 60000));

  useEffect(() => {
    const syncMinute = () => {
      const currentMinute = Math.floor(Date.now() / 60000);
      setMinuteKey((prev) => (prev !== currentMinute ? currentMinute : prev));
    };

    const timer = setInterval(syncMinute, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncMinute();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", syncMinute);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", syncMinute);
    };
  }, []);

  const heroDateTimeStr = useMemo(() => {
    return formatHeroDateTime(new Date(minuteKey * 60000));
  }, [minuteKey]);

  return (
    <div
      className={`relative z-10 pt-4 border-t flex justify-center items-center ${
        isDarkMode ? "border-slate-800" : "border-slate-50"
      }`}
    >
      <span
        className={`text-[10px] font-black uppercase tracking-widest ${
          isDarkMode ? "text-white" : "text-slate-900"
        }`}
      >
        {heroDateTimeStr}
      </span>
    </div>
  );
}
