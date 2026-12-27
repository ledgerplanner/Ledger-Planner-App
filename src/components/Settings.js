import React, { useState, useEffect, useRef } from "react";
import { 
  X, User, CreditCard, RefreshCw, AlertCircle, Trash2, LogOut, 
  ChevronRight, Sparkles, Globe, Palette, Shield, Check, HelpCircle, Briefcase,
  Download, FileText, ChevronLeft, TrendingUp, Compass, PlayCircle, Bell
} from "lucide-react";

import { doc, getDoc, updateDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useLedger } from "../context/LedgerContext";

const DirectoryRow = ({ icon: Icon, title, description, colorClass, targetView, isDarkMode, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(targetView)}
    className={`w-full flex items-center p-4 rounded-[1.5rem] border text-left transition-all active:scale-[0.99] gap-4 mb-3 ${
      isDarkMode 
        ? "bg-slate-800/40 border-slate-700/50 hover:bg-slate-800/80" 
        : "bg-white border-slate-200 hover:bg-slate-50/80 shadow-[0_4px_20px_rgba(0,0,0,0.04)]"
    }`}
  >
    <div className={`p-3 rounded-2xl shrink-0 ${isDarkMode ? "bg-slate-900/60" : "bg-slate-50"} ${colorClass}`}>
      <Icon size={20} strokeWidth={2.5} />
    </div>
    <div className="flex-1 min-w-0">
      <h4 className={`text-xs font-black uppercase tracking-wider truncate ${isDarkMode ? "text-slate-200" : "text-slate-800"}`}>
        {title}
      </h4>
      <p className={`text-[10px] font-bold mt-1 leading-snug truncate ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
        {description}
      </p>
    </div>
    <ChevronRight size={16} className={isDarkMode ? "text-slate-600" : "text-slate-300"} strokeWidth={2.5} />
  </button>
);

export default function Settings({
  userName,
  user,
  isDarkMode,
  setIsDarkMode, 
  setIsSettingsOpen,
  initialSettingsView = "main",
  handleRolloverMonth, 
  handleFactoryReset,
  resetConfirm,
  setResetConfirm,
  isResetting = false,
  resetProgress = 0,
  resetStatusText = "",
  isDemoMode,
  openGlobalAction,
  signatureColor = "#1877F2",
  setSignatureColor,
  handleUpdateDisplayName, 
  isEntrepreneurMode = false,
  setIsEntrepreneurMode,
  handleExportData,
  triggerVictory
}) {
  const { 
    currentCurrency: contextCurrency = "USD ($)", 
    setCurrentCurrency: setContextCurrency,
    currencySymbol = "$",
    startTour
  } = useLedger();

  const [editName, setEditName] = useState(userName || "");
  const [editBirthday, setEditBirthday] = useState(""); 
  
  const birthdayInputRef = useRef(null);
  const [activeView, setActiveView] = useState(initialSettingsView || "main"); 
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);

  // Push Notification Switches (All ON by default)
  const [notificationPrefs, setNotificationPrefs] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("lp_notification_prefs");
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            bills: parsed.bills !== false,
            paydayAndBalance: parsed.paydayAndBalance !== false,
            briefingsAndTasks: parsed.briefingsAndTasks !== false,
            offers: parsed.offers !== false,
          };
        }
      } catch (e) {
        // Fallback to all enabled
      }
    }
    return {
      bills: true,
      paydayAndBalance: true,
      briefingsAndTasks: true,
      offers: true,
    };
  });

  useEffect(() => {
    if (initialSettingsView) {
      setActiveView(initialSettingsView);
    }
  }, [initialSettingsView]);

  const availableCurrencies = [
    { code: "USD ($)", symbol: "$", flagUrl: "https://flagcdn.com/w40/us.png" },
    { code: "EUR (€)", symbol: "€", flagUrl: "https://flagcdn.com/w40/eu.png" },
    { code: "GBP (£)", symbol: "£", flagUrl: "https://flagcdn.com/w40/gb.png" },
    { code: "CAD ($)", symbol: "$", flagUrl: "https://flagcdn.com/w40/ca.png" },
    { code: "AUD ($)", symbol: "$", flagUrl: "https://flagcdn.com/w40/au.png" },
    { code: "JPY (¥)", symbol: "¥", flagUrl: "https://flagcdn.com/w40/jp.png" }
  ];

  const premiumPalette = [
    { name: "Classic Ledger Blue", hex: "#1877F2" },
    { name: "Neon Yellow", hex: "#FBBF24" },
    { name: "Midnight Purple", hex: "#8B5CF6" },
    { name: "Crimson Forge", hex: "#EF4444" },
    { name: "Cyan Wave", hex: "#0EA5E9" },
    { name: "Rose Quartz", hex: "#EC4899" },
    { name: "Slate Charcoal", hex: "#64748B" },
    { name: "Volcanic Amber", hex: "#B45309" },
    { name: "Amethyst Wine", hex: "#6B21A8" },
    { name: "Teal Glacier", hex: "#0D9488" },
    { name: "Burnt Coral", hex: "#E11D48" },
    { name: "Electric Lavender", hex: "#C084FC" }
  ];

  const currentYear = new Date().getFullYear();
  const previousYear = currentYear - 1;

  useEffect(() => {
    if (!user || isDemoMode) return;
    const fetchUserSettings = async () => {
      try {
        const docSnap = await getDoc(doc(db, "users", user.uid));
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.birthday) {
            setEditBirthday(data.birthday);
          }
          if (data.notificationPreferences) {
            const mergedPrefs = {
              bills: data.notificationPreferences.bills !== false,
              paydayAndBalance: data.notificationPreferences.paydayAndBalance !== false,
              briefingsAndTasks: data.notificationPreferences.briefingsAndTasks !== false,
              offers: data.notificationPreferences.offers !== false,
            };
            setNotificationPrefs(mergedPrefs);
            if (typeof window !== "undefined") {
              localStorage.setItem("lp_notification_prefs", JSON.stringify(mergedPrefs));
            }
          }
        }
      } catch (err) {
        console.error("Failed to load user profile settings:", err);
      }
    };
    fetchUserSettings();
  }, [user, isDemoMode]);

  const handleToggleNotificationPref = async (prefKey) => {
    const updatedPrefs = {
      ...notificationPrefs,
      [prefKey]: !notificationPrefs[prefKey],
    };
    setNotificationPrefs(updatedPrefs);

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("lp_notification_prefs", JSON.stringify(updatedPrefs));
      } catch (e) {
        // Ignore storage write errors
      }
    }

    if (!isDemoMode && user) {
      try {
        await setDoc(
          doc(db, "users", user.uid),
          { notificationPreferences: updatedPrefs },
          { merge: true }
        );
      } catch (err) {
        console.error("Failed to sync notification preferences:", err);
      }
    }
  };

  const handleUpdateBirthday = async (newDate) => {
    if (!newDate || !user) return;
    if (isDemoMode) {
       openGlobalAction("Demo Mode Active", "Data synchronization disabled in demo environment.", "Close", false, () => {}, true);
       return;
    }
    try {
      await updateDoc(doc(db, "users", user.uid), { birthday: newDate });
      openGlobalAction("Birthday Date Set", "Happy Birthday to you, and to you many more!", "Close", false, () => {}, true);
      if (triggerVictory) triggerVictory(); 
    } catch (err) {
      console.error("Failed to sync birthday date:", err);
    }
  };

  // Persist Income Structure selection to Firestore so it survives refreshes & syncs with background alerts
  const handleSelectIncomeStructure = async (targetEntrepreneurState) => {
    if (isEntrepreneurMode === targetEntrepreneurState) return;
    if (setIsEntrepreneurMode) setIsEntrepreneurMode(targetEntrepreneurState);

    if (!isDemoMode && user) {
      try {
        await setDoc(
          doc(db, "users", user.uid),
          { isEntrepreneurMode: targetEntrepreneurState },
          { merge: true }
        );
      } catch (err) {
        console.error("Failed to persist income structure mode:", err);
      }
    }

    if (targetEntrepreneurState) {
      openGlobalAction("Entrepreneur Mode Active", "Entrepreneur income routing successfully activated.", "Close", false, () => {}, true);
    } else {
      openGlobalAction("Standard Mode Active", "Standard W-2 Payday routing restored successfully.", "Close", false, () => {}, true);
    }
  };

  const closeButtonClass = `p-2 rounded-full transition-colors ${
    isDarkMode ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
  }`;

  const notificationToggleItems = [
    {
      key: "bills",
      title: "Bills & Due Reminders",
      subtitle: "Overdue, due today & scheduled bill reminders"
    },
    {
      key: "paydayAndBalance",
      title: "Payday & Negative Balance",
      subtitle: "Payday eve, payday morning & low-balance alerts"
    },
    {
      key: "briefingsAndTasks",
      title: "AM/PM Briefings & Tasks",
      subtitle: "Morning & evening recaps, birthdays & to-do reminders"
    },
    {
      key: "offers",
      title: "Credit & Partner Offers",
      subtitle: "1st & 15th credit trial passes & member perks"
    }
  ];

  return (
    <div className="absolute inset-0 z-[120] flex items-end lg:items-center lg:justify-center">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => !isResetting && setIsSettingsOpen(false)}></div>
      
      <div className={`w-full lg:max-w-md h-[90vh] rounded-t-[2.5rem] lg:rounded-[2.5rem] shadow-[0_15px_40px_rgba(0,0,0,0.3)] relative z-[130] flex flex-col overflow-hidden border ${
        isDarkMode ? "bg-[#0F172A] border-slate-800" : "bg-[#F8FAFC] border-slate-100"
      }`}>
        
        <div className={`p-5 border-b flex justify-between items-center shrink-0 relative z-30 transition-colors ${
          isDarkMode ? "bg-[#1E293B] border-slate-800" : "bg-white border-slate-200/60 shadow-sm"
        }`}>
          {activeView === "main" ? (
            <h3 className={`font-black uppercase tracking-widest text-sm flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
              <Shield size={16} style={{ color: signatureColor }} strokeWidth={2.5} /> Settings Vault
            </h3>
          ) : (
            <button type="button" onClick={() => !isResetting && setActiveView("main")} disabled={isResetting} className={`flex items-center gap-1.5 text-xs font-black uppercase tracking-widest transition-colors ${isDarkMode ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-slate-900"} ${isResetting ? "opacity-50 cursor-not-allowed" : ""}`}>
              <ChevronLeft size={16} strokeWidth={2.5} /> Back to Settings Vault
            </button>
          )}
          <button type="button" onClick={() => !isResetting && setIsSettingsOpen(false)} disabled={isResetting} className={`${closeButtonClass} ${isResetting ? "opacity-50 cursor-not-allowed" : ""}`}>
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>

        <div className={`p-6 overflow-y-auto flex-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none'] ${
          isDemoMode ? "pb-[140px] lg:pb-6" : "pb-12 lg:pb-6"
        }`}>

          {activeView === "main" && (
            <div className="animate-fade-in space-y-2">
              
              {/* 1. ACCOUNT STATUS CARD (STANDALONE AT TOP) */}
              <div className={`p-5 rounded-[2rem] border relative overflow-hidden bg-gradient-to-br transition-all duration-300 mb-6 ${
                isDarkMode 
                  ? "from-slate-900 via-slate-800 to-black border-slate-800 shadow-[0_12px_24px_rgba(0,0,0,0.5)]" 
                  : "from-white via-slate-50 to-slate-100 border-slate-200 shadow-[0_12px_24px_rgba(0,0,0,0.08)]"
              }`}>
                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 blur-2xl rounded-full pointer-events-none"></div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className={`text-[9px] font-black uppercase tracking-widest block mb-0.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>Account Status</span>
                    <p className={`text-base font-black ${isDarkMode ? "text-white" : "text-slate-900"}`}>Ledger Planner Pro</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse"></div>
                      <p className="text-[10px] font-black text-[#10B981] uppercase tracking-widest">Account Active</p>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={() => openGlobalAction("Subscription Portal", "Establishing secure handshakes to billing validation channels...", "Close", false, () => {}, true)}
                    className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all active:scale-95 shadow-sm ${
                      isDarkMode 
                        ? "border-slate-700 bg-slate-800/80 text-white hover:bg-slate-700" 
                        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    Manage
                  </button>
                </div>
              </div>

              <h4 className={`text-[10px] font-black uppercase tracking-widest px-2 pb-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                Ledger Planner Settings
              </h4>

              {/* 3. DIRECTORY ROWS */}
              <DirectoryRow 
                icon={PlayCircle} 
                title="Tutorials" 
                description="Setup, More Tutorials Coming Soon..." 
                colorClass="text-pink-500" 
                targetView="tutorials" 
                isDarkMode={isDarkMode}
                onSelect={setActiveView}
              />
              <DirectoryRow 
                icon={User} 
                title="Profile" 
                description="Display Name, Set Birthday" 
                colorClass="text-blue-500" 
                targetView="profile" 
                isDarkMode={isDarkMode}
                onSelect={setActiveView}
              />
              <DirectoryRow 
                icon={Palette} 
                title="Personalization & System" 
                description="Theme Color, Currency, Income & Alerts" 
                colorClass="text-orange-500" 
                targetView="personalization" 
                isDarkMode={isDarkMode}
                onSelect={setActiveView}
              />
              
              <DirectoryRow 
                icon={TrendingUp} 
                title="Credit Monitoring & Offers" 
                description="Credit Score Offer, More Offers" 
                colorClass="text-purple-500" 
                targetView="offers" 
                isDarkMode={isDarkMode}
                onSelect={setActiveView}
              />

              <DirectoryRow 
                icon={Shield} 
                title="Security & Export" 
                description="Data Downloads, Support, Factory Reset" 
                colorClass="text-emerald-500" 
                targetView="security" 
                isDarkMode={isDarkMode}
                onSelect={setActiveView}
              />
            </div>
          )}

          {activeView === "tutorials" && (
            <div className="animate-slide-up space-y-4">
              <h4 className={`text-[14px] font-black uppercase tracking-widest px-2 mb-2 flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                <PlayCircle size={16} strokeWidth={2.5} className="text-pink-500" /> Tutorials
              </h4>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  👋 WELCOME TO LEDGER PLANNER
                </label>
                <div className="flex flex-col gap-2.5">
                  <button 
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      if (startTour) startTour();
                    }}
                    className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                    style={{ backgroundColor: signatureColor }}
                  >
                    <Compass size={14} strokeWidth={2.5} /> START SETUP TUTORIAL
                  </button>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-6 rounded-[2rem] border border-dashed flex items-center justify-center text-center transition-all ${isDarkMode ? "bg-slate-800/20 border-slate-700" : "bg-slate-50/50 border-slate-200"}`}>
                <p className={`text-[10px] font-black uppercase tracking-widest ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
                  More video and GIF tutorials coming soon...
                </p>
              </div>
            </div>
          )}

          {activeView === "profile" && (
            <div className="animate-slide-up space-y-4">
              <h4 className={`text-[14px] font-black uppercase tracking-widest px-2 mb-2 flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                <User size={16} strokeWidth={2.5} className="text-blue-500" /> Profile
              </h4>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  👤 PREFERRED DISPLAY NAME
                </label>
                <div className="flex flex-col gap-2.5">
                  <input 
                    type="text" 
                    value={editName} 
                    onChange={(e) => setEditName(e.target.value)} 
                    className={`w-full py-3 px-4 rounded-xl font-bold text-xs border focus:outline-none transition-colors ${
                      isDarkMode ? "bg-[#0F172A] border-slate-700 text-white focus:border-slate-500" : "bg-slate-50 border-slate-200 text-slate-900 focus:border-slate-400"
                    }`} 
                  />
                  <button 
                    type="button"
                    onClick={() => {
                      if (handleUpdateDisplayName) handleUpdateDisplayName(editName);
                      openGlobalAction("Display Name Updated", "Your name has been successfully updated.", "Close", false, () => {}, true);
                      if (triggerVictory) triggerVictory();
                    }}
                    disabled={!editName.trim() || editName === userName}
                    className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
                    style={{ backgroundColor: (editName.trim() && editName !== userName) ? signatureColor : isDarkMode ? "#1E293B" : "#E2E8F0", color: (editName.trim() && editName !== userName) ? "#FFFFFF" : "#94A3B8" }}
                  >
                    UPDATE DISPLAY NAME
                  </button>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  🎂 SET BIRTHDAY
                </label>
                <div className="flex flex-col gap-2.5">
                  <div 
                    className="relative cursor-pointer"
                    onClick={() => {
                      try {
                        if (birthdayInputRef.current && typeof birthdayInputRef.current.showPicker === 'function') {
                          birthdayInputRef.current.showPicker();
                        }
                      } catch (e) {
                        if (birthdayInputRef.current) birthdayInputRef.current.focus();
                      }
                    }}
                  >
                    <input 
                      type="date" 
                      ref={birthdayInputRef}
                      value={editBirthday} 
                      onChange={(e) => setEditBirthday(e.target.value)} 
                      className={`w-full py-3 px-4 rounded-xl font-bold text-xs border focus:outline-none transition-colors cursor-pointer ${
                        isDarkMode ? "bg-[#0F172A] border-slate-700 text-white focus:border-slate-500 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:brightness-200" : "bg-slate-50 border-slate-200 text-slate-900 focus:border-slate-400"
                      }`} 
                    />
                  </div>
                  <button 
                    type="button"
                    onClick={() => handleUpdateBirthday(editBirthday)}
                    disabled={!editBirthday}
                    className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
                    style={{ backgroundColor: editBirthday ? signatureColor : isDarkMode ? "#1E293B" : "#E2E8F0", color: editBirthday ? "#FFFFFF" : "#94A3B8" }}
                  >
                    SET BIRTHDAY DATE
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeView === "personalization" && (
            <div className="animate-slide-up space-y-4">
              <h4 className={`text-[14px] font-black uppercase tracking-widest px-2 mb-2 flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                <Palette size={16} strokeWidth={2.5} className="text-orange-500" /> Personalization
              </h4>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  🎨 SELECT THEME COLOR
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {premiumPalette.map((color) => (
                    <button
                      type="button"
                      key={color.name}
                      onClick={() => {
                        if (setSignatureColor) setSignatureColor(color.hex);
                        localStorage.setItem("lp_signature_color", color.hex);
                        if (!isDemoMode && user) {
                          setDoc(doc(db, "users", user.uid, "settings", "theme"), { hex: color.hex }, { merge: true })
                            .catch(err => console.error("Error saving theme color:", err));
                        }
                      }}
                      className="h-10 rounded-xl relative transition-transform active:scale-90 flex items-center justify-center border shadow-sm"
                      style={{ backgroundColor: color.hex, borderColor: signatureColor === color.hex ? "#FFFFFF" : "transparent" }}
                    >
                      {color.hex === "#1877F2" && (
                        <span className="absolute -top-3 -right-2 bg-slate-800 text-white text-[5px] font-black px-1.5 py-0.5 rounded uppercase tracking-widest border border-slate-600 shadow-xl z-10">
                          DEFAULT
                        </span>
                      )}
                      {signatureColor === color.hex && (
                        <Check size={14} className="text-white drop-shadow-md" strokeWidth={3} />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  🌐 SELECT CURRENCY
                </label>
                <div className="flex flex-col gap-2.5">
                  <div className={`w-full py-3 px-4 rounded-xl font-bold text-xs border flex items-center justify-between transition-colors ${isDarkMode ? "bg-[#0F172A] border-slate-700 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                    <div className="flex items-center gap-2">
                      <Globe size={14} className="text-blue-400" />
                      <span>Active Currency</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded border ${isDarkMode ? "bg-slate-800 border-slate-600 text-white" : "bg-white border-slate-200 text-slate-900"}`}>{contextCurrency}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCurrencyOpen(true)}
                    className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
                    style={{ backgroundColor: signatureColor }}
                  >
                    CHANGE CURRENCY
                  </button>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  💼 INCOME STRUCTURE
                </label>
                <div className="flex flex-col gap-2.5">
                  <div className={`w-full py-3 px-4 rounded-xl font-bold text-xs border flex items-center justify-between transition-colors ${isDarkMode ? "bg-[#0F172A] border-slate-700 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                    <div className="flex items-center gap-2">
                      <Briefcase size={14} className="text-emerald-500" />
                      <span>Active Mode</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded border ${isDarkMode ? "bg-slate-800 border-slate-600 text-white" : "bg-white border-slate-200 text-slate-900"}`}>
                      {isEntrepreneurMode ? "Entrepreneur" : "Standard"}
                    </span>
                  </div>
                  <div className={`flex p-1 rounded-xl border ${isDarkMode ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
                    
                    <button
                      type="button"
                      onClick={() => handleSelectIncomeStructure(false)}
                      disabled={!isEntrepreneurMode}
                      className={`flex-1 py-2.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${
                        !isEntrepreneurMode
                          ? "text-white shadow-sm cursor-not-allowed opacity-90"
                          : isDarkMode ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-slate-600"
                      }`}
                      style={{ backgroundColor: !isEntrepreneurMode ? signatureColor : undefined }}
                    >
                      Standard
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectIncomeStructure(true)}
                      disabled={isEntrepreneurMode}
                      className={`flex-1 py-2.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${
                        isEntrepreneurMode
                          ? "text-white shadow-sm cursor-not-allowed opacity-90"
                          : isDarkMode ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-slate-600"
                      }`}
                      style={{ backgroundColor: isEntrepreneurMode ? signatureColor : undefined }}
                    >
                      Entrepreneur
                    </button>

                  </div>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              {/* PUSH NOTIFICATION PREFERENCES (ALL 4 SWITCHES ON BY DEFAULT) */}
              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  🔔 PUSH NOTIFICATIONS
                </label>
                <div className="space-y-2.5">
                  {notificationToggleItems.map((item) => {
                    const isEnabled = notificationPrefs[item.key];
                    return (
                      <div
                        key={item.key}
                        onClick={() => handleToggleNotificationPref(item.key)}
                        className={`w-full py-3 px-4 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isDarkMode
                            ? "bg-[#0F172A] border-slate-700 hover:border-slate-600"
                            : "bg-slate-50 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs font-black tracking-tight ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                            {item.title}
                          </p>
                          <p className={`text-[10px] font-bold leading-snug mt-0.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                            {item.subtitle}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isEnabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleNotificationPref(item.key);
                          }}
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 shrink-0 flex items-center ${
                            isEnabled
                              ? ""
                              : isDarkMode ? "bg-slate-700" : "bg-slate-300"
                          }`}
                          style={{ backgroundColor: isEnabled ? signatureColor : undefined }}
                        >
                          <span
                            className={`w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
                              isEnabled ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

          {activeView === "offers" && (
            <div className="animate-slide-up space-y-4">
              <h4 className={`text-[14px] font-black uppercase tracking-widest px-2 mb-2 flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                <TrendingUp size={16} strokeWidth={2.5} className="text-purple-500" /> Credit Monitoring & Offers
              </h4>

              <div className={`relative rounded-[2rem] p-5 sm:p-6 border flex flex-col text-center overflow-hidden transition-all duration-300 ${
                isDarkMode 
                  ? "bg-gradient-to-br from-slate-900 via-slate-800 to-black border-slate-800 shadow-[0_12px_24px_rgba(0,0,0,0.5)]" 
                  : "bg-gradient-to-br from-white via-slate-50 to-slate-100 border-slate-200 shadow-[0_12px_24px_rgba(0,0,0,0.08)]"
              }`}>
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/15 blur-2xl rounded-full pointer-events-none"></div>
                <h3 className={`text-sm sm:text-base font-black tracking-tight mb-2 relative z-10 ${isDarkMode ? "text-white" : "text-slate-900"}`}>Exclusive Credit Offer!</h3>
                <p className={`text-xs sm:text-sm font-bold mb-5 px-4 relative z-10 leading-relaxed ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  <span className="block">Access your 3-Bureau Credit Score</span>
                  <span className="block">with 24/7 monitoring and identity protection.</span>
                </p>
                <a 
                  href={`https://www.smartcredit.com/join/?pid=65366&sid=${user?.uid || "UNKNOWN_USER"}`}
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="relative z-10 w-full py-4 rounded-xl font-black text-[10px] sm:text-xs uppercase tracking-widest text-white shadow-lg transition-transform active:scale-95 flex items-center justify-center gap-2"
                  style={{ backgroundColor: user?.creditStatus === "trial_active" ? "#64748B" : "#1877F2" }}
                >
                  {user?.creditStatus === "trial_active" ? (
                    <>⏳ Credit Trial Linked</>
                  ) : (
                    <><TrendingUp size={16} strokeWidth={2.5} /> Unlock My 7-Day Credit Trial for $1</>
                  )}
                </a>

                <div className="mt-6 pt-5 border-t border-slate-500/20 flex flex-col items-center w-full relative z-10">
                  <span className={`text-[10px] sm:text-[11px] font-black uppercase tracking-[0.25em] mb-4 opacity-60 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                    Verified Data Partners
                  </span>
                  
                  <div className="flex flex-row flex-nowrap items-center justify-center gap-2 sm:gap-3 opacity-90 grayscale w-full py-1 whitespace-nowrap">
                     <div className={`font-black text-xs sm:text-[13px] tracking-tighter shrink-0 ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
                       EQUIFAX
                     </div>
                     <div className="w-px h-3 sm:h-4 bg-slate-500/30 shrink-0"></div>
                     <div className={`font-black text-xs sm:text-[13px] tracking-tight flex items-center shrink-0 ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
                       <span className="text-blue-500 text-sm sm:text-[15px] font-black mr-0.5 leading-none">e</span>xperian
                     </div>
                     <div className="w-px h-3 sm:h-4 bg-slate-500/30 shrink-0"></div>
                     <div className={`font-bold text-xs sm:text-[13px] tracking-tight shrink-0 ${isDarkMode ? "text-slate-100" : "text-slate-800"}`}>
                       TransUnion<sup className="text-[8px] sm:text-[9px] ml-0.5 font-black text-blue-500 leading-none">tu</sup>
                     </div>
                  </div>
                  
                </div>

              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-6 rounded-[2rem] border border-dashed flex items-center justify-center text-center transition-all ${isDarkMode ? "bg-slate-800/20 border-slate-700" : "bg-slate-50/50 border-slate-200"}`}>
                <p className={`text-[10px] font-black uppercase tracking-widest ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>
                  More partner offers coming soon...
                </p>
              </div>
            </div>
          )}

          {activeView === "security" && (
            <div className="animate-slide-up space-y-4">
              <h4 className={`text-[14px] font-black uppercase tracking-widest px-2 mb-2 flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                <Shield size={16} strokeWidth={2.5} className="text-emerald-500" /> Security
              </h4>

              {/* Export both current year and previous year master ledgers */}
              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  📄 EXPORT MASTER LEDGER
                </label>
                <div className="flex flex-col gap-2.5">
                  <div className={`w-full py-3 px-4 rounded-xl font-bold text-xs border flex items-center justify-between transition-colors ${isDarkMode ? "bg-[#0F172A] border-slate-700 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                    <div className="flex items-center gap-2">
                      <FileText size={14} className="text-[#10B981]" />
                      <span>File Format</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded border ${isDarkMode ? "bg-slate-800 border-slate-600 text-white" : "bg-white border-slate-200 text-slate-900"}`}>CSV Spreadsheet</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => { 
                        if (handleExportData) handleExportData(currentYear); 
                      }}
                      className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
                      style={{ backgroundColor: signatureColor }}
                    >
                      EXPORT {currentYear} DATA
                    </button>
                    <button
                      type="button"
                      onClick={() => { 
                        if (handleExportData) handleExportData(previousYear); 
                      }}
                      className={`w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all active:scale-[0.98] ${
                        isDarkMode 
                          ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700" 
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      EXPORT {previousYear} DATA
                    </button>
                  </div>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-4 rounded-2xl border transition-all ${isDarkMode ? "bg-slate-800/40 border-slate-700/50" : "bg-white border-slate-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  🛠️ CONTACT SUPPORT
                </label>
                <div className="flex flex-col gap-2.5">
                  <div className={`w-full py-3 px-4 rounded-xl font-bold text-xs border text-center transition-colors ${isDarkMode ? "bg-[#0F172A] border-slate-700 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                    Response Window: Under 24 Hours
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = `mailto:support@ledgerplanner.com?subject=Ledger Planner 2.0 - Support Ticket [${userName || "User"}]`;
                    }}
                    className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
                    style={{ backgroundColor: signatureColor }}
                  >
                    OPEN SUPPORT TICKET
                  </button>
                </div>
              </div>

              <div className={`border-t ${isDarkMode ? "border-[#FFFFFF]" : "border-slate-300"}`}></div>

              <div className={`p-5 rounded-[2rem] border ${isDarkMode ? "bg-red-950/10 border-red-900/30" : "bg-red-50/40 border-red-200 shadow-sm"}`}>
                <label className={`block text-[10px] font-black uppercase tracking-widest mb-3 flex items-center gap-1.5 ${isDarkMode ? "text-red-400" : "text-red-500"}`}>
                  ⚠️ LEDGER PLANNER FACTORY RESET
                </label>
                <p className={`text-[11px] font-medium leading-relaxed mb-4 text-center ${isDarkMode ? "text-slate-400" : "text-slate-600"}`}>
                  Performing a Factory Reset wipes your data clean. This action cannot be reversed.
                  <br /><br />
                  Type <strong className="text-red-500 font-bold">RESET</strong> in all caps below to permanently wipe your system.
                </p>
                <input
                  type="text"
                  placeholder="TYPE RESET"
                  value={resetConfirm}
                  disabled={isResetting}
                  onChange={(e) => setResetConfirm(e.target.value)}
                  className={`w-full py-3.5 px-4 rounded-xl font-black text-xs tracking-widest text-center focus:outline-none transition-all border mb-3 ${
                    isDarkMode 
                      ? "bg-[#0F172A] border-slate-700/80 text-white focus:border-red-500" 
                      : "bg-white border-slate-200 text-slate-900 focus:border-red-400 shadow-inner"
                  } ${isResetting ? "opacity-50 cursor-not-allowed" : ""}`}
                />

                {isResetting ? (
                  <div className={`w-full p-4 rounded-xl border transition-all ${
                    isDarkMode ? "bg-[#0F172A] border-red-900/50" : "bg-white border-red-200 shadow-sm"
                  }`}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <RefreshCw size={13} className="text-red-500 animate-spin shrink-0" strokeWidth={2.5} />
                        <span className={`text-[10px] font-black uppercase tracking-widest truncate ${isDarkMode ? "text-slate-200" : "text-slate-800"}`}>
                          {resetStatusText || "Wiping System..."}
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-red-500 shrink-0">
                        {resetProgress}%
                      </span>
                    </div>
                    <div className={`w-full h-2.5 rounded-full overflow-hidden border ${isDarkMode ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
                      <div 
                        className="h-full bg-red-600 transition-all duration-300 ease-out shadow-[0_0_12px_rgba(220,38,38,0.6)]"
                        style={{ width: `${Math.max(5, Math.min(resetProgress, 100))}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      openGlobalAction(
                        "Factory Reset", 
                        "Are you absolutely certain you want to permanently wipe all tracking ledgers? This action cannot be undone.", 
                        "Execute Wipe", 
                        true, 
                        handleFactoryReset
                      );
                    }}
                    disabled={resetConfirm.trim() !== "RESET"}
                    className={`w-full py-3.5 rounded-xl font-black text-xs uppercase tracking-widest text-white transition-all border border-transparent flex items-center justify-center gap-2 ${
                      resetConfirm.trim() === "RESET" 
                        ? "bg-red-600 shadow-[0_6px_16px_rgba(220,38,38,0.3)] active:scale-[0.98] hover:bg-red-700" 
                        : "bg-slate-300 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-50 shadow-none"
                    }`}
                  >
                    <Trash2 size={14} strokeWidth={2.5} /> RESET MY LEDGER
                  </button>
                )}
              </div>

            </div>
          )}
          
        </div>
      </div>

      {isCurrencyOpen && (
        <div className="absolute inset-0 z-[140] flex items-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-fade-in" onClick={() => setIsCurrencyOpen(false)}></div>
          <div className={`w-full rounded-t-[2.5rem] shadow-2xl animate-slide-up relative z-[150] flex flex-col max-h-[60vh] ${
            isDarkMode ? "bg-[#1E293B]" : "bg-white"
          }`}>
            <div className={`p-5 border-b flex justify-between items-center ${isDarkMode ? "border-slate-700" : "border-slate-200"}`}>
              <h3 className={`font-black uppercase text-xs tracking-widest ${isDarkMode ? "text-white" : "text-slate-900"}`}>Select Active Currency Presets</h3>
              <button type="button" onClick={() => setIsCurrencyOpen(false)} className={closeButtonClass}><X size={18} strokeWidth={2.5} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2 flex-1">
              {availableCurrencies.map((currency) => (
                <button
                  type="button"
                  key={currency.code}
                  onClick={() => {
                    if (setContextCurrency) setContextCurrency(currency.code);
                    setIsCurrencyOpen(false);
                    localStorage.setItem("lp_currency", currency.code);
                    if (!isDemoMode && user) {
                      setDoc(doc(db, "users", user.uid, "settings", "currency"), { value: currency.code }, { merge: true })
                        .catch(err => console.error("Error saving currency:", err));
                    }
                    openGlobalAction("Currency Updated", `Ledger Planner has been set to ${currency.symbol}. Your currency has been updated.`, "Close", false, () => {}, true);
                  }}
                  className={`w-full p-4 rounded-xl border font-black text-xs uppercase tracking-wider flex items-center justify-between transition-colors ${
                    contextCurrency === currency.code
                      ? "text-white shadow-sm border-transparent"
                      : isDarkMode ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700" : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                  }`}
                  style={{ backgroundColor: contextCurrency === currency.code ? signatureColor : undefined }}
                >
                  <span>{currency.code}</span>
                  <img src={currency.flagUrl} alt={currency.code} className="w-6 h-4 rounded-sm object-cover shadow-sm" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
