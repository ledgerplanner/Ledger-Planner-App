import React, { useMemo, useState } from 'react';
import { X, Bell, CheckCircle2, BellRing, RefreshCw, Sparkles, AlertTriangle } from 'lucide-react';
import { useLedger } from '../../context/LedgerContext';

export default function CommandCenter({
  setIsNotificationsOpen,
  needsRefresh,
  dynamicBills = [],
  changeTab,
  handleOpenPaydaySetup,
  userName,
  formatPaydayDateStr,
  isPushEnabled,
  enablePushNotifications,
  aiBriefingText,
  isLoadingBriefing = false,
  refreshBriefing,
  handleDismissAIBriefing,
  hasConsumedAMBriefing,
  hasConsumedPMBriefing,
  isDemoMode
}) {
  const { user, accounts = [], bills = [], transactions = [], paydayConfig = {}, isDarkMode, signatureColor, currencySymbol = "$" } = useLedger();

  const [isAiBannerDismissed, setIsAiBannerDismissed] = useState(false);
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('lp_dismissed_reminders');
      return saved ? JSON.parse(saved) : [];
    }
    return [];
  });

  const dismissAlertCard = (e, alertKey) => {
    e.stopPropagation();
    const updated = [...dismissedAlertKeys, alertKey];
    setDismissedAlertKeys(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('lp_dismissed_reminders', JSON.stringify(updated));
    }
  };

  const hours = new Date().getHours();
  const isAM = hours >= 5 && hours < 17;

  // === SYSTEM & LEDGER ALERTS GENERATOR ===
  const activeAlerts = useMemo(() => {
    const currentAlerts = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentMonthIdx = today.getMonth();
    const currentYearIdx = today.getFullYear();

    // System Update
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

    // Action Required (Overdue or Due Today)
    const actionBills = (dynamicBills || []).filter(b => b.isOverdue || (!b.isPaid && b.payday === "Due Now"));
    actionBills.forEach(b => {
      currentAlerts.push({
        id: `action-${b.id}`,
        type: 'danger',
        icon: <AlertTriangle size={20} className="text-red-500" />,
        title: '🚨 Action Required',
        message: `Your ${b.name || "Bill"} is ${b.isOverdue ? 'past due' : 'due now'}.`,
        amount: b.amount || 0,
        time: b.isOverdue ? 'URGENT' : 'TODAY',
        action: () => { setIsNotificationsOpen(false); changeTab("bills"); }
      });
    });

    // Payday Gap & Upcoming Payday Alerts
    ["Payday 1", "Payday 2", "Payday 3", "Payday 4", "Payday 5"].forEach(pdId => {
      const config = paydayConfig?.[pdId];
      if (config && config.date) {
        const pdDate = new Date(config.date);
        if (!isNaN(pdDate.getTime())) {
          pdDate.setUTCHours(0, 0, 0, 0);
          const diffDays = Math.ceil((pdDate - today) / (1000 * 60 * 60 * 24));

          if (diffDays >= 0 && diffDays <= 3) {
            currentAlerts.push({
              id: `payday-${pdId}`,
              type: 'info',
              icon: <BellRing size={20} className="text-[#1877F2]" />,
              title: '💵 Upcoming Payday',
              message: `${pdId} is approaching.`,
              time: `${diffDays}D`,
              action: () => { setIsNotificationsOpen(false); handleOpenPaydaySetup(); }
            });
          }

          const pdBills = (bills || []).filter(b => b.payday === pdId && !b.isPaid);
          const pdTotal = pdBills.reduce((sum, b) => sum + (b.amount || 0), 0);
          const pdIncome = parseFloat(config.income) || 0;
          if (pdTotal > pdIncome && pdIncome > 0) {
            currentAlerts.push({
              id: `gap-${pdId}`,
              type: 'warning',
              icon: <AlertTriangle size={20} className="text-orange-500" />,
              title: '💸 Payday Gap',
              message: `${pdId} is ${currencySymbol}${(pdTotal - pdIncome).toFixed(2)} short of covering your bills.`,
              time: 'WARNING',
              action: () => { setIsNotificationsOpen(false); changeTab("bills"); }
            });
          }
        }
      }
    });

    // Safe Spending Alert (Aligned with Current-Month Unpaid Bills)
    const liquidCash = (accounts || [])
      .filter(a => !a.isGoal && (a.type === "Checking" || a.type === "Cash"))
      .reduce((sum, acc) => sum + (acc.balance || 0), 0);
    const currentMonthUpcomingBills = (bills || []).filter(b => {
      if (b.isPaid) return false;
      if (b.isOverdue || b.payday === "Due Now") return true;
      if (!b.rawDate) return false;
      const parts = b.rawDate.split("-");
      if (parts.length === 3) {
        return (parseInt(parts[1], 10) - 1) === currentMonthIdx && parseInt(parts[0], 10) === currentYearIdx;
      }
      return false;
    });
    const currentMonthBurn = currentMonthUpcomingBills.reduce((sum, b) => sum + (b.amount || 0), 0);
    const safeToSpend = liquidCash - currentMonthBurn;

    if (safeToSpend < 100) {
      const isNegative = safeToSpend < 0;
      const formattedAmount = isNegative
        ? `-${currencySymbol}${Math.abs(safeToSpend).toFixed(2)}`
        : `${currencySymbol}${safeToSpend.toFixed(2)}`;

      currentAlerts.push({
        id: 'redline',
        type: 'danger',
        icon: <AlertTriangle size={20} className="text-red-500" />,
        title: '🚨 Safe Spending Alert',
        message: `Available cash is critically low (${formattedAmount}).`,
        time: 'ALERT',
        action: () => { setIsNotificationsOpen(false); changeTab("home"); }
      });
    }

    // Transfer Complete
    const recentTransfers = (transactions || []).filter(tx => tx.category === "Transfers (Venmo/Zelle)" && tx.type === "Income");
    if (recentTransfers.length > 0) {
      const latestTransfer = recentTransfers[0];
      currentAlerts.push({
        id: `transfer-${latestTransfer.id}`,
        type: 'success',
        icon: <CheckCircle2 size={20} className="text-[#10B981]" />,
        title: '✅ Transfer Complete',
        message: `${currencySymbol}${(latestTransfer.amount || 0).toFixed(2)} was successfully moved.`,
        time: latestTransfer.date?.split(',')[0] || "Recent",
        action: () => { setIsNotificationsOpen(false); changeTab("activity"); }
      });
    }

    return currentAlerts.filter(a => !dismissedAlertKeys.includes(a.id));
  }, [needsRefresh, dynamicBills, bills, accounts, transactions, paydayConfig, setIsNotificationsOpen, changeTab, handleOpenPaydaySetup, currencySymbol, dismissedAlertKeys]);

  const closeButtonClass = `p-2 rounded-full transition-colors ${isDarkMode ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"}`;

  // BIRTHDAY & BIRTHDAY EVE DETECTION ENGINE
  const birthdayStatus = useMemo(() => {
    if (!user?.birthday) return null;
    const bdayStr = user.birthday.length > 5 ? user.birthday.substring(5) : user.birthday;

    const today = new Date();
    const todayStr = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowStr = `${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    if (bdayStr === todayStr) return "today";
    if (bdayStr === tomorrowStr) return "eve";
    return null;
  }, [user?.birthday]);

  // LIVE BILL REMINDER DETECTION & PERSISTENCE ENGINE
  const reminderAlerts = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMillis = today.getTime();

    return dynamicBills.filter(bill => {
      if (bill.isPaid || !bill.rawDate) return false;
      
      const hasReminderSet = bill.hasReminder !== false;
      const reminderDays = bill.reminderDays !== undefined ? Number(bill.reminderDays) : 2;
      
      const parts = bill.rawDate.split("-");
      if (parts.length !== 3) return false;
      const billDate = new Date(parts[0], parseInt(parts[1], 10) - 1, parts[2]);
      billDate.setHours(0, 0, 0, 0);
      const billMillis = billDate.getTime();

      const diffDays = Math.round((billMillis - todayMillis) / (1000 * 60 * 60 * 24));
      
      const statusPhase = diffDays < 0 ? "overdue" : diffDays === 0 ? "due_today" : `upcoming_${diffDays}d`;
      const reminderUniqueKey = `rem_${bill.id}_${statusPhase}`;

      if (dismissedAlertKeys.includes(reminderUniqueKey)) return false;

      return hasReminderSet && diffDays <= reminderDays;
    }).map(bill => {
      const parts = bill.rawDate.split("-");
      const billDate = new Date(parts[0], parseInt(parts[1], 10) - 1, parts[2]);
      billDate.setHours(0, 0, 0, 0);
      const diffDays = Math.round((billDate.getTime() - todayMillis) / (1000 * 60 * 60 * 24));
      
      let timingText = "Due Today";
      let statusPhase = "due_today";
      if (diffDays < 0) {
        timingText = "Overdue";
        statusPhase = "overdue";
      } else if (diffDays === 1) {
        timingText = "Due Tomorrow";
        statusPhase = "upcoming_1d";
      } else if (diffDays > 1) {
        timingText = `Due in ${diffDays} Days`;
        statusPhase = `upcoming_${diffDays}d`;
      }

      const reminderUniqueKey = `rem_${bill.id}_${statusPhase}`;

      return {
        id: reminderUniqueKey,
        title: bill.name,
        message: `${currencySymbol}${(Number(bill.amount) || 0).toFixed(2)} due on ${bill.fullDate || bill.rawDate}`,
        time: timingText,
        icon: <BellRing size={18} className="text-[#1877F2]" />,
        action: () => {
          setIsNotificationsOpen(false);
          if (changeTab) changeTab('bills');
        }
      };
    });
  }, [dynamicBills, currencySymbol, setIsNotificationsOpen, changeTab, dismissedAlertKeys]);

  const onDismissAI = () => {
    setIsAiBannerDismissed(true);
    if (typeof handleDismissAIBriefing === 'function') {
      handleDismissAIBriefing();
    }
  };

  const aiData = aiBriefingText;
  const allAlerts = [...reminderAlerts, ...activeAlerts];

  return (
    <div className="fixed inset-0 z-[120] flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsNotificationsOpen(false)}></div>
      <div className={`w-full sm:max-w-sm h-full shadow-2xl relative z-[130] flex flex-col transition-colors duration-500 ${isDarkMode ? "bg-[#0F172A] border-l border-slate-800" : "bg-white border-l border-slate-100"}`}>
        <div className="p-6 border-b flex justify-between items-center shrink-0">
          
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center p-0.5 border ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
              <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
            </div>
            <h3 className={`font-black uppercase tracking-widest ${isDarkMode ? "text-white" : "text-slate-900"}`}>Command Center</h3>
          </div>
          <button onClick={() => setIsNotificationsOpen(false)} className={closeButtonClass}><X size={18} /></button>
        </div>
        
        <div className="p-6 overflow-y-auto space-y-5 flex-1 hide-scrollbar">
          
          {birthdayStatus === "today" && (
            <div className="p-4 rounded-2xl shadow-lg relative overflow-hidden bg-gradient-to-r from-blue-500 via-orange-500 to-emerald-500">
              <div className={`absolute inset-0.5 rounded-xl ${isDarkMode ? "bg-slate-900/90" : "bg-white/95"}`}></div>
              <div className="relative z-10 flex gap-3 items-center">
                <div className="p-2.5 text-2xl drop-shadow-sm self-start">🎂</div>
                <div className="flex-1 min-w-0 py-1">
                  <p className="font-black text-xs uppercase tracking-wide truncate bg-clip-text text-transparent bg-gradient-to-r from-blue-500 via-orange-500 to-emerald-500 drop-shadow-sm">
                    Happy Birthday, {userName}!
                  </p>
                  <p className={`text-[10px] font-bold leading-snug mt-1 ${isDarkMode ? "text-slate-300" : "text-slate-600"}`}>
                    We at Ledger Planner wish you many more!
                  </p>
                </div>
              </div>
            </div>
          )}

          {birthdayStatus === "eve" && (
            <div className={`p-4 rounded-2xl border shadow-sm relative overflow-hidden ${isDarkMode ? "bg-blue-900/20 border-blue-500/30" : "bg-blue-50/70 border-blue-200"}`}>
              <div className="flex gap-3 items-center">
                <div className="p-2.5 text-2xl drop-shadow-sm self-start">🎂</div>
                <div className="flex-1 min-w-0 py-1">
                  <p className="font-black text-xs uppercase tracking-wide truncate text-[#1877F2]">
                    Tomorrow is your Birthday, {userName}!
                  </p>
                  <p className={`text-[10px] font-bold leading-snug mt-1 ${isDarkMode ? "text-slate-300" : "text-slate-600"}`}>
                    The Ledger Planner team is ready to celebrate with you!
                  </p>
                </div>
              </div>
            </div>
          )}

          {!isPushEnabled && !isDemoMode && (
            <div className={`p-4 rounded-2xl border flex items-center justify-between shadow-sm ${isDarkMode ? "bg-[#10B981]/10 border-[#10B981]/20" : "bg-emerald-50 border-emerald-100"}`}>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full text-white bg-[#10B981] shadow-[0_4px_10px_rgba(16,185,129,0.3)]"><Bell size={16} /></div>
                <div><p className={`text-sm font-black ${isDarkMode ? "text-[#10B981]" : "text-emerald-700"}`}>Enable Notifications</p><p className={`text-[9px] font-bold uppercase tracking-widest ${isDarkMode ? "text-emerald-500/70" : "text-emerald-600/70"}`}>Never miss a payday</p></div>
              </div>
              <button onClick={enablePushNotifications} className="px-4 py-2 bg-[#10B981] text-white text-[10px] font-black uppercase tracking-widest rounded-xl active:scale-95 transition-transform shadow-md">Enable</button>
            </div>
          )}

          {isLoadingBriefing && !isAiBannerDismissed && (
            <div className="relative">
              <div className="absolute -inset-1.5 rounded-[2.2rem] bg-gradient-to-r from-[#D4AF37]/40 via-[#FBBF24]/50 to-[#D4AF37]/40 blur-lg opacity-80 pointer-events-none animate-pulse"></div>
              <div className={`relative p-5 rounded-[2rem] border-2 overflow-hidden transition-all duration-300 animate-pulse ${
                isDarkMode 
                  ? "bg-gradient-to-br from-slate-900 to-[#0A0F1C] border-[#D4AF37]/60 shadow-[0_0_28px_rgba(212,175,55,0.35)]" 
                  : "bg-gradient-to-br from-[#FFFAF0] to-white border-[#D4AF37]/70 shadow-[0_0_28px_rgba(212,175,55,0.38)]"
              }`}>
                <div className="flex items-center gap-3 mb-4">
                  <div className="text-3xl leading-none select-none shrink-0 drop-shadow-sm">🤖</div>
                  <h4 className="font-black uppercase tracking-widest text-[11px] text-[#D4AF37]">
                    {isAM ? "GENERATING AI MORNING BRIEFING..." : "COMPILING AI EVENING RECAP..."}
                  </h4>
                </div>
                <div className="space-y-3">
                  <div className="h-3 w-3/4 bg-slate-500/20 rounded"></div>
                  <div className="h-2 w-full bg-slate-500/10 rounded"></div>
                  <div className="h-2 w-5/6 bg-slate-500/10 rounded"></div>
                </div>
              </div>
            </div>
          )}

          {!isLoadingBriefing && aiData && !isAiBannerDismissed && (
            <div className="relative">
              {/* External Golden Halo Outside the Card */}
              <div className="absolute -inset-1.5 rounded-[2.25rem] bg-gradient-to-r from-[#D4AF37]/45 via-[#FBBF24]/60 to-[#D4AF37]/45 blur-lg opacity-85 pointer-events-none"></div>
              
              <div className={`relative p-5 rounded-[2rem] border-2 overflow-hidden transition-all duration-300 ${
                isDarkMode 
                  ? "bg-gradient-to-br from-slate-900 to-[#0A0F1C] border-[#D4AF37]/70 shadow-[0_0_32px_rgba(212,175,55,0.42),0_0_12px_rgba(251,191,36,0.28)]" 
                  : "bg-gradient-to-br from-[#FFFAF0] to-white border-[#D4AF37]/80 shadow-[0_0_32px_rgba(212,175,55,0.45),0_0_12px_rgba(251,191,36,0.30)]"
              }`}>
                <div className="absolute top-[-20%] right-[-10%] w-40 h-40 blur-3xl rounded-full pointer-events-none bg-[#D4AF37]/25"></div>
                
                <div className="flex items-start gap-3 mb-3 relative z-10">
                  <div className="text-3xl leading-none select-none shrink-0 drop-shadow-sm">
                    🤖
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center gap-1">
                      <h4 className="font-black uppercase tracking-widest text-[10px] truncate text-[#D4AF37]">
                        {isAM ? "AI MORNING BRIEFING" : "AI EVENING RECAP"}
                      </h4>
                      <div className="flex items-center gap-1 shrink-0">
                        {typeof refreshBriefing === 'function' && (
                          <button
                            onClick={refreshBriefing}
                            title="Refresh Insight"
                            className={`p-1 rounded-full transition-colors ${
                              isDarkMode
                                ? "text-slate-400 hover:text-white hover:bg-slate-800"
                                : "text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                            }`}
                          >
                            <RefreshCw size={12} strokeWidth={2.5} />
                          </button>
                        )}
                        <button 
                          onClick={onDismissAI}
                          title="Dismiss Briefing"
                          className={`p-1 rounded-full transition-colors ${
                            isDarkMode 
                              ? "text-slate-400 hover:text-white hover:bg-slate-800" 
                              : "text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                          }`}
                        >
                          <X size={13} strokeWidth={3} />
                        </button>
                      </div>
                    </div>
                    <h4 className={`text-sm font-black tracking-tight mt-0.5 leading-snug ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                      {aiData.title}
                    </h4>
                  </div>
                </div>
                
                <div className="relative z-10 space-y-3">
                  <p className={`text-[11px] font-bold leading-relaxed ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>
                    {aiData.summary || aiData.body}
                  </p>

                  {aiData.nextMove && (
                    <div className={`p-3 rounded-2xl border flex items-start gap-2.5 ${
                      isDarkMode
                        ? "bg-slate-800/70 border-slate-700/80 text-slate-200"
                        : "bg-slate-50 border-slate-200/80 text-slate-800"
                    }`}>
                      <Sparkles size={14} className="shrink-0 mt-0.5 text-[#10B981]" strokeWidth={2.5} />
                      <div className="min-w-0 flex-1">
                        <span className="block text-[9px] font-black uppercase tracking-widest mb-0.5 text-[#10B981]">
                          Next Best Move
                        </span>
                        <p className="text-[11px] font-bold leading-snug">
                          {aiData.nextMove}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {allAlerts.length === 0 && !birthdayStatus && (!aiData || isAiBannerDismissed) ? (
            <div className="text-center py-20 opacity-100 flex flex-col items-center justify-center h-full">
              <div className="p-4 rounded-full bg-emerald-50 mb-4 dark:bg-emerald-900/20">
                <CheckCircle2 size={36} className="text-[#10B981] drop-shadow-sm" />
              </div>
              <p className={`font-black text-xs uppercase tracking-widest ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>No Action Items</p>
              <p className={`text-[10px] font-bold mt-1 uppercase tracking-wider ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>Your ledger is perfectly balanced</p>
            </div>
          ) : (
            <div className="space-y-3">
              {allAlerts.map(alert => (
                <div 
                  key={alert.id} 
                  onClick={alert.action} 
                  className={`p-4 rounded-2xl border cursor-pointer transition-all active:scale-[0.98] ${isDarkMode ? "bg-slate-800/40 border-slate-700/60 hover:bg-slate-800" : "bg-white border-slate-100 hover:bg-slate-50 hover:border-slate-200"}`}
                >
                  <div className="flex gap-3">
                    <div className={`p-2.5 rounded-xl self-start shrink-0 ${isDarkMode ? "bg-blue-900/20 border border-blue-500/30" : "bg-blue-50 border border-blue-100"}`}>
                      {alert.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 mb-0.5">
                        <p className={`font-black text-xs uppercase tracking-wide truncate ${isDarkMode ? "text-white" : "text-slate-900"}`}>{alert.title}</p>
                        <button 
                          onClick={(e) => dismissAlertCard(e, alert.id)}
                          className={`p-1 rounded-full shrink-0 transition-colors ${isDarkMode ? "text-slate-500 hover:text-white hover:bg-slate-700" : "text-slate-400 hover:text-slate-900 hover:bg-slate-100"}`}
                          title="Dismiss Alert"
                        >
                          <X size={13} strokeWidth={2.5} />
                        </button>
                      </div>
                      
                      <p className={`text-[10px] font-bold leading-snug mb-2.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{alert.message}</p>
                      
                      <div className="flex items-center">
                        <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md border ${
                          alert.time === 'Overdue'
                            ? "bg-red-500/10 text-red-500 border-red-500/20"
                            : isDarkMode 
                              ? "bg-blue-900/30 text-[#1877F2] border-blue-500/30" 
                              : "bg-blue-50 text-[#1877F2] border-blue-200"
                        }`}>
                          {alert.time}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
