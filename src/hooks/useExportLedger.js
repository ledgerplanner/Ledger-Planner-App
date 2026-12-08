import { useCallback } from "react";

const escapeCsvCell = (value) => {
  let str = value === null || value === undefined ? "" : String(value);
  str = str.replace(/\r?\n|\r/g, " ").trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const resolveTransactionYear = (tx, fallbackYear) => {
  if (tx.rawDate) {
    const rawMatch = String(tx.rawDate).match(/^(\d{4})/);
    if (rawMatch) return Number(rawMatch[1]);
    const parsedRaw = new Date(tx.rawDate);
    if (!isNaN(parsedRaw.getTime())) return parsedRaw.getFullYear();
  }

  if (tx.createdAt && typeof tx.createdAt.toDate === "function") {
    return tx.createdAt.toDate().getFullYear();
  }

  if (tx.date) {
    const parsedDate = new Date(tx.date);
    if (!isNaN(parsedDate.getTime()) && parsedDate.getFullYear() !== 2001) {
      return parsedDate.getFullYear();
    }
  }

  return fallbackYear;
};

export function useExportLedger({
  bills = [],
  transactions = [],
  accounts = [],
  isDemoMode = false,
  isOnline = true,
  triggerHaptic,
  triggerVictory,
  openGlobalAction,
  triggerOfflineLock
}) {
  const handleExportData = useCallback((targetYear) => {
    if (!isOnline && !isDemoMode) {
      if (triggerOfflineLock) triggerOfflineLock();
      return;
    }

    if (triggerHaptic) triggerHaptic(50);

    try {
      const currentYear = new Date().getFullYear();
      const numericTargetYear = Number(targetYear) || currentYear;
      const yearStr = String(numericTargetYear);

      const rows = [
        ["Type", "Name", "Amount", "Category", "Date", "Status/Account"]
      ];

      bills.forEach((b) => {
        if (b.rawDate && String(b.rawDate).startsWith(yearStr)) {
          const amount = Number(b.amount) || 0;
          const status = b.isPaid ? "Paid" : "Pending";
          rows.push([
            "Bill",
            b.name || "Unnamed",
            amount.toFixed(2),
            b.category || "N/A",
            b.rawDate,
            status
          ]);
        }
      });

      transactions.forEach((t) => {
        const tYear = resolveTransactionYear(t, currentYear);

        if (tYear === numericTargetYear) {
          const amount = Number(t.amount) || 0;
          const accName = accounts.find((a) => a.id === t.accountId)?.name || "Unknown Account";
          rows.push([
            `Transaction (${t.type || "Expense"})`,
            t.name || "Unnamed",
            amount.toFixed(2),
            t.category || "N/A",
            t.date || t.rawDate || "N/A",
            accName
          ]);
        }
      });

      const csvBody = rows
        .map((row) => row.map(escapeCsvCell).join(","))
        .join("\n");

      const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `LP_Financial_Vault_${numericTargetYear}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      if (triggerVictory) triggerVictory();
      if (openGlobalAction) {
        openGlobalAction(
          "Export Complete",
          `Your ${numericTargetYear} historical master ledger has been successfully compiled and downloaded.`,
          "Close",
          false,
          () => {},
          true
        );
      }
    } catch (error) {
      console.error("Export Engine failed:", error);
    }
  }, [bills, transactions, accounts, isDemoMode, isOnline, triggerHaptic, triggerVictory, openGlobalAction, triggerOfflineLock]);

  return { handleExportData };
}
