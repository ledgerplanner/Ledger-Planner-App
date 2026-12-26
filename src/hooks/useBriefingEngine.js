import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { RefreshCw, AlertCircle, Calendar as CalendarIcon, ArrowDown, CheckCircle2 } from "lucide-react";
import { useLedger } from '../context/LedgerContext';

export const useBriefingEngine = ({
  needsRefresh,
  dynamicBills,
  changeTab,
  setIsNotificationsOpen,
  handleOpenPaydaySetup,
  userName,
  hasConsumedAMBriefing,
  hasConsumedPMBriefing,
  formatPaydayDateStr,
  isEntrepreneurMode = false
}) => {
  const { accounts, bills, transactions, todos, paydayConfig, user } = useLedger();

  const [aiBriefing, setAiBriefing] = useState(null);
  const [isFetchingBriefing, setIsFetchingBriefing] = useState(false);

  // Clean, unarchived bills list (matches the Bills screen 1-to-1)
  const activeBills = useMemo(() => {
    const source = Array.isArray(dynamicBills) ? dynamicBills : (Array.isArray(bills) ? bills : []);
    return source.filter((b) => !b.isArchived);
  }, [dynamicBills, bills]);

  // === DYNAMIC ALERTS GENERATOR (OPTIMIZED WITH MEMORY CACHE) ===
  const activeAlerts = useMemo(() => {
    const currentAlerts = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const msPerDay = 1000 * 60 * 60 * 24;

    // Determine next upcoming active Payday group
    let activePaydayLabel = null;
    if (!isEntrepreneurMode && paydayConfig && typeof paydayConfig === 'object') {
      const upcomingPaydays = ["Payday 1", "Payday 2", "Payday 3", "Payday 4", "Payday 5"]
        .map((pdId) => {
          const config = paydayConfig[pdId];
          if (!config?.date) return null;
          const parts = config.date.split("-");
          if (parts.length !== 3) return null;
          const pdDate = new Date(
            parseInt(parts[0], 10),
            parseInt(parts[1], 10) - 1,
            parseInt(parts[2], 10)
          );
          pdDate.setHours(0, 0, 0, 0);
          const diffDays = Math.round((pdDate - today) / msPerDay);
          if (diffDays <= 0) return null;
          return { pdId, diffDays };
        })
        .filter(Boolean)
        .sort((a, b) => a.diffDays - b.diffDays);

      if (upcomingPaydays.length > 0) {
        activePaydayLabel = upcomingPaydays[0].pdId;
      }
    }

    // #7. System Update
    if (needsRefresh) {
      currentAlerts.unshift({
        id: 'refresh-required',
        type: 'danger',
        icon: <RefreshCw size={20} className="text-red-500 animate-[spin_3s_linear_infinite]" />,
        title: '🔄 System Update',
        message: 'New month detected. Refresh to initialize the new vault.',
        time: 'REQUIRED',
        action: () => window.location.reload()
      });
    }

    // #8. Action Required
    const actionBills = activeBills.filter(b => b.isOverdue || (!b.isPaid && b.payday === "Due Now"));
    actionBills.forEach(b => {
      currentAlerts.push({
        id: `action-${b.id}`,
        type: 'danger',
        icon: <AlertCircle size={20} className="text-red-500" />,
        title: '🚨 Action Required',
        message: `Your ${b.name || "Bill"} is ${b.isOverdue ? 'past due' : 'due now'}.`,
        amount: b.amount || 0,
        time: b.isOverdue ? 'URGENT' : 'TODAY',
        action: () => { setIsNotificationsOpen(false); changeTab("bills"); }
      });
    });

    // #9. Subscription Nudge
    const upcomingRecurring = activeBills.filter(b => !b.isPaid && b.isRecurring && !b.isOverdue && b.payday !== "Due Now" && b.payday !== "Unscheduled");
    upcomingRecurring.forEach(b => {
      if (b.rawDate) {
        const bDate = new Date(b.rawDate);
        if (!isNaN(bDate.getTime())) {
          const diffDays = Math.ceil((bDate - today) / msPerDay);
          if (diffDays >= 0 && diffDays <= 2) {
            currentAlerts.push({
              id: `sub-${b.id}`,
              type: 'info',
              icon: <RefreshCw size={20} className="text-[#10B981]" />,
              title: '🔔 Subscription Nudge',
              message: `${b.name || "Subscription"} is recurring in ${diffDays} day(s).`,
              amount: b.amount || 0,
              time: `${diffDays}D`,
              action: () => { setIsNotificationsOpen(false); changeTab("bills"); }
            });
          }
        }
      }
    });

    // Payday calculations
    ["Payday 1", "Payday 2", "Payday 3", "Payday 4", "Payday 5"].forEach(pdId => {
      const config = paydayConfig?.[pdId];
      if (config && config.date) {
        const pdDate = new Date(config.date);
        if (!isNaN(pdDate.getTime())) {
          pdDate.setUTCHours(0, 0, 0, 0);
          const diffDays = Math.ceil((pdDate - today) / msPerDay);

          // #10. Upcoming Payday
          if (diffDays >= 0 && diffDays <= 3) {
            currentAlerts.push({
              id: `payday-${pdId}`,
              type: 'info',
              icon: <CalendarIcon size={20} className="text-[#1877F2]" />,
              title: '💵 Upcoming Payday',
              message: `${pdId} is approaching.`,
              time: `${diffDays}D`,
              action: () => { setIsNotificationsOpen(false); handleOpenPaydaySetup(); }
            });
          }

          // #11. Payday Gap
          const pdBills = activeBills.filter(b => b.payday === pdId && !b.isPaid);
          const pdTotal = pdBills.reduce((sum, b) => sum + (b.amount || 0), 0);
          const pdIncome = parseFloat(config.income) || 0;
          if (pdTotal > pdIncome && pdIncome > 0) {
            currentAlerts.push({
              id: `gap-${pdId}`,
              type: 'warning',
              icon: <ArrowDown size={20} className="text-orange-500" />,
              title: '💸 Payday Gap',
              message: `${pdId} is $${(pdTotal - pdIncome).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} short of covering your bills.`,
              time: 'WARNING',
              action: () => { setIsNotificationsOpen(false); changeTab("bills"); }
            });
          }
        }
      }
    });

    // #12. Safe Spending Alert (Aligned with Bills screen: ONLY Due Now + active Payday group)
    const liquidCash = (accounts || [])
      .filter(
        (a) =>
          !a.isGoal &&
          (a.type === "Checking" || a.type === "Cash") &&
          !/borrow|credit|loan|debt/i.test(a.name || "")
      )
      .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);

    const payWeekUnpaidBills = activeBills.filter((b) => {
      if (b.isPaid) return false;
      if (b.payday === "Due Now" || b.isOverdue) return true;
      if (activePaydayLabel && b.payday === activePaydayLabel) return true;
      return false;
    });

    const payWeekBurn = payWeekUnpaidBills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
    const safeToSpend = liquidCash - payWeekBurn;

    if (safeToSpend < 100) {
      const isNegative = safeToSpend < 0;
      const formattedNumber = Math.abs(safeToSpend).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      const formattedAmount = isNegative ? `-$${formattedNumber}` : `$${formattedNumber}`;

      currentAlerts.push({
        id: `redline`,
        type: 'danger',
        icon: <AlertCircle size={20} className="text-red-500" />,
        title: '🚨 Safe Spending Alert',
        message: `Available cash for this pay week is critically low (${formattedAmount}).`,
        time: 'ALERT',
        action: () => { setIsNotificationsOpen(false); changeTab("home"); }
      });
    }

    // #13. Transfer Complete
    const recentTransfers = (transactions || []).filter(tx => tx.category === "Transfers (Venmo/Zelle)" && tx.type === "Income");
    if (recentTransfers.length > 0) {
      const latestTransfer = recentTransfers[0];
      currentAlerts.push({
        id: `transfer-${latestTransfer.id}`,
        type: 'success',
        icon: <CheckCircle2 size={20} className="text-[#10B981]" />,
        title: '✅ Transfer Complete',
        message: `$${(latestTransfer.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} was successfully moved.`,
        time: latestTransfer.date?.split(',')[0] || "Recent",
        action: () => { setIsNotificationsOpen(false); changeTab("activity"); }
      });
    }

    return currentAlerts;
  }, [needsRefresh, activeBills, accounts, transactions, paydayConfig, isEntrepreneurMode, setIsNotificationsOpen, changeTab, handleOpenPaydaySetup]);

  // === DYNAMIC AI BRIEFING ENGINE ===
  const now = new Date();
  const hours = now.getHours();
  const isAM = hours >= 5 && hours < 17;
  const currentPeriod = isAM ? 'AM' : 'PM';
  const isUnconsumedBriefing = isAM ? !hasConsumedAMBriefing : !hasConsumedPMBriefing;

  const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const localDayName = now.toLocaleDateString('en-US', { weekday: 'long' });
  const cacheKey = `lp_ai_briefing_${user?.uid || 'guest'}_${localDateStr}_${currentPeriod}_${isEntrepreneurMode ? 'ent' : 'std'}`;

  const hasLiveLedgerData = (accounts && accounts.length > 0) || activeBills.length > 0 || (transactions && transactions.length > 0);

  // Birthday & Birthday Eve verification
  const { isBirthdayToday, isBirthdayEve } = useMemo(() => {
    if (!user?.birthday) return { isBirthdayToday: false, isBirthdayEve: false };
    const bdayStr = user.birthday.length > 5 ? user.birthday.substring(5) : user.birthday;

    const today = new Date();
    const todayStr = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = `${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    return {
      isBirthdayToday: bdayStr === todayStr,
      isBirthdayEve: bdayStr === tomorrowStr
    };
  }, [user?.birthday]);

  const fetchAIBriefing = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && typeof window !== 'undefined') {
      try {
        const cachedRaw = sessionStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsedCache = JSON.parse(cachedRaw);
          const isStalePlaceholder = parsedCache?.isEmptyVault || parsedCache?.title === "Vault Ready";
          if (parsedCache && parsedCache.title && (!isStalePlaceholder || !hasLiveLedgerData)) {
            setAiBriefing(parsedCache);
            return;
          }
        }
      } catch (e) {
        // Ignore storage read errors and proceed to live fetch
      }
    }

    setIsFetchingBriefing(true);
    try {
      const response = await fetch('/api/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: userName || user?.displayName || 'Founder',
          accounts,
          bills: activeBills,
          transactions,
          todos,
          paydayConfig,
          currentPeriod,
          localDateStr,
          localDayName,
          isBirthdayToday,
          isBirthdayEve,
          isEntrepreneurMode
        })
      });

      if (!response.ok) throw new Error('API Fault');

      const data = await response.json();
      if (data?.briefing) {
        setAiBriefing(data.briefing);
        if (typeof window !== 'undefined' && !data.briefing.isEmptyVault && data.briefing.title !== "Vault Ready") {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(data.briefing));
          } catch (e) {
            // Ignore storage write errors
          }
        }
      }
    } catch (error) {
      console.error("AI Briefing Fetch Error:", error);
      setAiBriefing({
        insightType: "BUDGET INSIGHT",
        urgency: "normal",
        title: "Ledger On Track",
        summary: "Your active checking balance and upcoming bill schedule are synced. Review your bills tab to confirm your upcoming due dates.",
        nextMove: "Check your Safe to Spend cushion before logging new discretionary purchases."
      });
    } finally {
      setIsFetchingBriefing(false);
    }
  }, [
    cacheKey,
    hasLiveLedgerData,
    userName,
    user?.displayName,
    accounts,
    activeBills,
    transactions,
    todos,
    paydayConfig,
    currentPeriod,
    localDateStr,
    localDayName,
    isBirthdayToday,
    isBirthdayEve,
    isEntrepreneurMode
  ]);

  useEffect(() => {
    fetchAIBriefing(false);
  }, [cacheKey, fetchAIBriefing]);

  const refreshBriefing = useCallback(() => {
    fetchAIBriefing(true);
  }, [fetchAIBriefing]);

  return {
    activeAlerts,
    briefingData: {
      data: aiBriefing,
      isAM,
      isUnconsumed: isUnconsumedBriefing,
      isLoading: isFetchingBriefing
    },
    refreshBriefing,
    hasUnreadBriefing: isUnconsumedBriefing
  };
};
