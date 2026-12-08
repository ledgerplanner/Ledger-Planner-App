import { useEffect } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { useLedger } from "../context/LedgerContext";
import { demoAccounts, demoBills, demoTransactions, demoTodos, demoPaydayConfig } from "../demoData";

const EMPTY_PAYDAY_CONFIG = {
  frequency: "Weekly",
  "Payday 1": { date: "", income: "" },
  "Payday 2": { date: "", income: "" },
  "Payday 3": { date: "", income: "" },
  "Payday 4": { date: "", income: "" },
  "Payday 5": { date: "", income: "" }
};

const getSortableTimestamp = (item) => {
  if (!item) return 0;

  if (item.createdAt) {
    if (typeof item.createdAt.toMillis === "function") {
      return item.createdAt.toMillis();
    }
    if (typeof item.createdAt.toDate === "function") {
      return item.createdAt.toDate().getTime();
    }
    if (typeof item.createdAt.seconds === "number") {
      return item.createdAt.seconds * 1000;
    }
  }

  if (item.rawDate) {
    const parsedRaw = new Date(item.rawDate).getTime();
    if (!isNaN(parsedRaw)) return parsedRaw;
  }

  if (item.date) {
    const parsedDate = new Date(item.date).getTime();
    if (!isNaN(parsedDate)) return parsedDate;
  }

  return 0;
};

export const useLedgerData = () => {
  const {
    user,
    isDemoMode,
    setAccounts,
    setBills,
    setTransactions,
    setTodos,
    setPaydayConfig,
    setModernCategories
  } = useLedger();

  useEffect(() => {
    // 1. DEMO VAULT INITIALIZATION
    if (isDemoMode) {
      setAccounts(demoAccounts || []);
      setBills(demoBills || []);
      setTransactions(demoTransactions || []);
      setTodos(demoTodos || []);
      setPaydayConfig({ frequency: "Weekly", ...(demoPaydayConfig || {}) });
      return;
    }

    // 2. CLEANLY RESET MEMORY WHEN SIGNED OUT
    if (!user) {
      setAccounts([]);
      setBills([]);
      setTransactions([]);
      setTodos([]);
      setPaydayConfig(EMPTY_PAYDAY_CONFIG);
      return;
    }

    const userRef = doc(db, "users", user.uid);

    // 3. REAL-TIME DATABASE LISTENERS WITH ERROR BOUNDARIES
    const unsubAcc = onSnapshot(
      collection(userRef, "accounts"),
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((a) => !a.isArchived));
      },
      (error) => {
        console.error("[useLedgerData] Accounts sync error:", error);
      }
    );

    const unsubBills = onSnapshot(
      collection(userRef, "bills"),
      (snap) => {
        setBills(snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((b) => !b.isArchived));
      },
      (error) => {
        console.error("[useLedgerData] Bills sync error:", error);
      }
    );

    const unsubTxs = onSnapshot(
      collection(userRef, "transactions"),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...d.data(), id: d.id }))
          .sort((a, b) => getSortableTimestamp(b) - getSortableTimestamp(a));
        setTransactions(items);
      },
      (error) => {
        console.error("[useLedgerData] Transactions sync error:", error);
      }
    );

    const unsubTodos = onSnapshot(
      collection(userRef, "todos"),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...d.data(), id: d.id }))
          .sort((a, b) => getSortableTimestamp(b) - getSortableTimestamp(a));
        setTodos(items);
      },
      (error) => {
        console.error("[useLedgerData] Todos sync error:", error);
      }
    );

    const unsubConfig = onSnapshot(
      doc(db, "users", user.uid, "settings", "paydayConfig"),
      (docSnap) => {
        if (docSnap.exists()) {
          setPaydayConfig({ frequency: "Weekly", ...docSnap.data() });
        } else {
          setPaydayConfig(EMPTY_PAYDAY_CONFIG);
        }
      },
      (error) => {
        console.error("[useLedgerData] Payday config sync error:", error);
      }
    );

    // 4. THE SILENT MIGRATION SCRIPT (Clean Immutable Copy)
    const executeSilentMigration = () => {
      try {
        const legacyFlatData = localStorage.getItem("lp_custom_categories_flat");
        if (legacyFlatData) {
          const parsedStrings = JSON.parse(legacyFlatData);
          if (Array.isArray(parsedStrings) && parsedStrings.length > 0 && typeof setModernCategories === "function") {
            setModernCategories((prev) => {
              if (!Array.isArray(prev)) return prev;
              return prev.map((groupObj) => {
                if (groupObj.group !== "Other") return groupObj;
                const updatedItems = Array.isArray(groupObj.items) ? [...groupObj.items] : [];
                parsedStrings.forEach((str) => {
                  if (typeof str === "string" && str.trim() && !updatedItems.includes(str)) {
                    updatedItems.push(str);
                  }
                });
                return { ...groupObj, items: updatedItems };
              });
            });
            localStorage.removeItem("lp_custom_categories_flat");
          }
        }
      } catch (err) {
        console.error("Silent data architecture consolidation bypassed:", err);
      }
    };

    executeSilentMigration();

    // 5. CLEANUP FUNCTION TO PREVENT MEMORY LEAKS
    return () => {
      unsubAcc();
      unsubBills();
      unsubTxs();
      unsubTodos();
      unsubConfig();
    };
  }, [user, isDemoMode, setAccounts, setBills, setTransactions, setTodos, setPaydayConfig, setModernCategories]);
};
