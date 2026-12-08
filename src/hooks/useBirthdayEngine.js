import { useEffect, useRef } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";

const normalizeMonthDay = (rawBirthday) => {
  if (!rawBirthday) return "";
  const cleaned = String(rawBirthday).trim();
  const parts = cleaned.split(/[-/]/);

  if (parts.length === 3) {
    const month = String(parseInt(parts[1], 10)).padStart(2, "0");
    const day = String(parseInt(parts[2], 10)).padStart(2, "0");
    return `${month}-${day}`;
  }

  if (parts.length === 2) {
    const month = String(parseInt(parts[0], 10)).padStart(2, "0");
    const day = String(parseInt(parts[1], 10)).padStart(2, "0");
    return `${month}-${day}`;
  }

  return cleaned.length > 5 ? cleaned.substring(5) : cleaned;
};

export function useBirthdayEngine({
  user,
  isDemoMode = false,
  triggerVictory,
  openGlobalAction
}) {
  const checkedUserRef = useRef(null);

  useEffect(() => {
    if (!user?.uid || isDemoMode) {
      checkedUserRef.current = null;
      return;
    }

    if (checkedUserRef.current === user.uid) return;
    checkedUserRef.current = user.uid;

    let isCancelled = false;

    const fetchBirthday = async () => {
      try {
        const docSnap = await getDoc(doc(db, "users", user.uid));
        if (isCancelled || !docSnap.exists()) return;

        const data = docSnap.data();
        if (!data.birthday) return;

        const today = new Date();
        const todayStr = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        const bdayStr = normalizeMonthDay(data.birthday);
        const bdayYear = today.getFullYear();
        const storageKey = `lp_bday_celebrated_${user.uid}_${bdayYear}`;

        let alreadyCelebrated = false;
        try {
          alreadyCelebrated = localStorage.getItem(storageKey) === "true";
        } catch (storageErr) {
          alreadyCelebrated = false;
        }

        if (bdayStr === todayStr && !alreadyCelebrated) {
          try {
            localStorage.setItem(storageKey, "true");
          } catch (storageErr) {
            // Private browsing fallback: session ref still blocks duplicate triggers
          }

          if (triggerVictory) triggerVictory();
          const activeName = data.firstName || user?.displayName?.split(" ")[0] || "Founder";
          if (openGlobalAction) {
            openGlobalAction(
              "Happy Birthday! 🎂",
              `Happy Birthday, ${activeName}. We at Ledger Planner wish you many more!`,
              "Let's Go",
              false,
              () => {},
              true
            );
          }
        }
      } catch (err) {
        console.error("Failed to check birthday status:", err);
      }
    };

    fetchBirthday();

    return () => {
      isCancelled = true;
    };
  }, [user, isDemoMode, triggerVictory, openGlobalAction]);
}
