import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Home, Wallet, Calendar as CalendarIcon, CreditCard, CheckSquare,
  Bell, Moon, Sun, Plus, Settings as SettingsIcon, LogOut, AlertCircle, CheckCircle2, X, ArrowRight, ShieldCheck
} from "lucide-react";

// === FIREBASE INITIALIZATION ===
import { auth, db, messaging, getMessagingInstance, VAPID_KEY } from "./firebase";
import { getToken, onMessage } from "firebase/messaging";
import { 
  signInWithEmailAndPassword, createUserWithEmailAndPassword, 
  onAuthStateChanged, signOut, GoogleAuthProvider, signInWithPopup, updateProfile 
} from "firebase/auth";
import { doc, setDoc, serverTimestamp, updateDoc, collection, addDoc, deleteDoc, getDocs } from "firebase/firestore";

// === CONTEXT & HOOKS ===
import { LedgerProvider, useLedger } from "./context/LedgerContext";
import { useLedgerData } from "./hooks/useLedgerData";
import { useBriefingEngine } from "./hooks/useBriefingEngine";
import { useExportLedger } from "./hooks/useExportLedger";
import { useBirthdayEngine } from "./hooks/useBirthdayEngine";

// === CORE VIEWS ===
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";
import Accounts from "./components/Accounts";
import Bills from "./components/Bills";
import Activity from "./components/Activity";
import Todo from "./components/Todo";
import Settings from "./components/Settings";

// === EXTRACTED COMPONENTS & MODALS ===
import LiveClockHeader from "./components/LiveClockHeader";
import QuickAddModal from "./components/modals/QuickAddModal";
import CommandCenter from "./components/modals/CommandCenter";
import TransferEngine from "./components/modals/TransferEngine";
import AccountBuilder from "./components/modals/AccountBuilder";
import PaydaySetup from "./components/modals/PaydaySetup";
import EditEntryDrawer from "./components/modals/EditEntryDrawer";
import PaymentModal from "./components/modals/PaymentModal";
import InstallmentPromptModal from "./components/modals/InstallmentPromptModal";

const SALES_CHECKOUT_URL = "https://ledgerplanner.com/#pricing";

const safeGetStorage = (key) => {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
};

const safeSetStorage = (key, value) => {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
  } catch (e) {}
};

const parseLocalDateStr = (dateStr) => {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  const parsed = new Date(y, m - 1, d);
  parsed.setHours(0, 0, 0, 0);
  return isNaN(parsed.getTime()) ? null : parsed;
};

function LedgerApp() {
  // 1. INITIATE THE BACKGROUND DATA PUMP
  useLedgerData();

  // 2. PULL MASTER STATES FROM THE CLOUD
  const { 
    user, setUser, isDemoMode, setIsDemoMode, 
    accounts, setAccounts, bills, setBills, transactions, setTransactions, todos, setTodos, paydayConfig, setPaydayConfig,
    isDarkMode, setIsDarkMode, signatureColor, setSignatureColor,
    isEntrepreneurMode, setIsEntrepreneurMode, currencySymbol = "$"
  } = useLedger();

  // === DYNAMIC COMPUTATIONS ===
  const userNameDisplay = isDemoMode ? "Aaron" : user?.displayName?.split(" ")[0] || user?.email?.split("@")[0] || "Founder";

  // === LOCAL UI & ROUTING STATE ===
  const [isMounted, setIsMounted] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [activeTab, setActiveTab] = useState("home");
  
  const [manualThemeOverride, setManualThemeOverride] = useState(false);
  const scrollRef = useRef(null);

  // === BIOMETRIC ENROLLMENT HANDOFF STATE ===
  const [showBiometricEnrollModal, setShowBiometricEnrollModal] = useState(false);
  const pendingBiometricRef = useRef({ email: "", password: "", name: "" });

  // === DEMO CONVERSION ENGINE ===
  const [, setDemoActionCount] = useState(0);
  const [hasSeenDemoNudge, setHasSeenDemoNudge] = useState(false);
  const [isDemoNudgeOpen, setIsDemoNudgeOpen] = useState(false);

  const registerDemoAction = () => {
    if (!isDemoMode || hasSeenDemoNudge) return;
    setDemoActionCount((prev) => {
      const next = prev + 1;
      if (next >= 2) {
        setHasSeenDemoNudge(true);
        setTimeout(() => {
          triggerHaptic(30);
          setIsDemoNudgeOpen(true);
        }, 900);
      }
      return next;
    });
  };

  const handleGoToPricing = () => {
    triggerHaptic(30);
    window.location.href = SALES_CHECKOUT_URL;
  };

  // === FORT KNOX OFFLINE ENGINE ===
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Auth Forms
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");

  // Modal Visibility Toggles
  const [isQabOpen, setIsQabOpen] = useState(false);
  const [qabDrawerTab] = useState("bills");
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [initialSettingsView, setInitialSettingsView] = useState("main");
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [isCashOutOpen, setIsCashOutOpen] = useState(false);
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isAddGoalOpen, setIsAddGoalOpen] = useState(false);
  const [isPaydaySetupOpen, setIsPaydaySetupOpen] = useState(false);
  const [collapsedPaydays, setCollapsedPaydays] = useState({});

  // Briefing Consumption States
  const [hasConsumedAMBriefing, setHasConsumedAMBriefing] = useState(false);
  const [hasConsumedPMBriefing, setHasConsumedPMBriefing] = useState(false);

  // Activity States
  const [activitySearch, setActivitySearch] = useState("");
  const [activityFilter, setActivityFilter] = useState("All");

  // Todo States
  const [newTodoText, setNewTodoText] = useState("");
  const [newTodoPriority, setNewTodoPriority] = useState(3);
  const [newTodoType, setNewTodoType] = useState("task");

  // Global Action Modal
  const [globalActionConfig, setGlobalActionConfig] = useState({
    isOpen: false, title: "", message: "", confirmText: "Confirm", isDestructive: false, isAlertOnly: false, onConfirm: null
  });

  // Branded Auto-Dismissing Toast Banner
  const [toastBanner, setToastBanner] = useState(null);
  const toastTimerRef = useRef(null);

  const triggerToast = ({ title, subtitle, accentColor }) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastBanner({
      id: Date.now(),
      title,
      subtitle,
      accentColor: accentColor || signatureColor
    });
    registerDemoAction();
    toastTimerRef.current = setTimeout(() => {
      setToastBanner(null);
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Master Buffers
  const [cashOutGoal, setCashOutGoal] = useState(null);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [isEditingEntry, setIsEditingEntry] = useState(false);
  const [editEntryData, setEditEntryData] = useState({});
  const [paymentModalConfig, setPaymentModalConfig] = useState({ isOpen: false, billId: null, accountId: "", isPayInFull: false });
  const [installmentPromptConfig, setInstallmentPromptConfig] = useState({ isOpen: false, billId: null, nextDate: "", amountToPay: 0, nextAmountDue: "", accountId: "" });
  const [editPaydayConfig, setEditPaydayConfig] = useState(paydayConfig);
  const [resetConfirm, setResetConfirm] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [resetProgress, setResetProgress] = useState(0);
  const [resetStatusText, setResetStatusText] = useState("");

  // Push Notifications
  const [isPushEnabled, setIsPushEnabled] = useState(() => {
    if (typeof window !== "undefined" && "Notification" in window) return Notification.permission === "granted";
    return false;
  });

  const [showConfetti, setShowConfetti] = useState(false);
  const [confettiSeed, setConfettiSeed] = useState(0);
  const confettiTimerRef = useRef(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const sessionMonth = useRef(new Date().getMonth());

  // === UNIVERSAL UTILS ===
  const triggerHaptic = (pattern = 50) => {
    if (typeof window !== "undefined" && window.navigator && window.navigator.vibrate) window.navigator.vibrate(pattern);
  };
  
  const triggerVictory = () => { 
    triggerHaptic([30, 50, 30]); 
    if (confettiTimerRef.current) clearTimeout(confettiTimerRef.current);
    setConfettiSeed(prev => prev + 1);
    setShowConfetti(true); 
    confettiTimerRef.current = setTimeout(() => setShowConfetti(false), 5200);
  };

  useEffect(() => {
    return () => {
      if (confettiTimerRef.current) clearTimeout(confettiTimerRef.current);
    };
  }, []);

  // Pre-calculate confetti paths once per celebration so background ticks never cause mid-air jumps
  const confettiPieces = useMemo(() => {
    const colors = [signatureColor, "#10B981", "#F97316"];
    return [...Array(132)].map((_, i) => {
      const isStrip = Math.random() > 0.6;
      const peakX = (Math.random() - 0.5) * 1000;
      const peakY = -(Math.random() * 400 + 200);
      const endX = peakX + (Math.random() - 0.5) * 500;
      const endY = 800 + Math.random() * 300;
      return {
        id: i,
        backgroundColor: colors[Math.floor(Math.random() * colors.length)],
        width: isStrip ? "8px" : "12px",
        height: isStrip ? "24px" : "12px",
        borderRadius: Math.random() > 0.5 && !isStrip ? "50%" : "2px",
        animationDuration: `${Math.random() * 1.5 + 3.7}s`,
        animationDelay: `${Math.random() * 0.3}s`,
        peakX: `${peakX}px`,
        peakY: `${peakY}px`,
        endX: `${endX}px`,
        endY: `${endY}px`,
        tz: `${(Math.random() - 0.5) * 600}px`,
        rx: `${(Math.random() > 0.5 ? 1 : -1) * (Math.random() * 1440 + 720)}deg`,
        ry: `${(Math.random() > 0.5 ? 1 : -1) * (Math.random() * 1440 + 720)}deg`,
        rz: `${(Math.random() > 0.5 ? 1 : -1) * (Math.random() * 720 + 360)}deg`,
        scale: `${Math.random() * 0.6 + 0.6}`
      };
    });
  }, [confettiSeed, signatureColor]);

  const closeGlobalAction = () => setGlobalActionConfig(prev => ({ ...prev, isOpen: false }));

  const openGlobalAction = (title, message, confirmText, isDestructive, onConfirm, isAlertOnly = false) => {
    triggerHaptic(20);
    setGlobalActionConfig({ isOpen: true, title, message, confirmText, isDestructive, isAlertOnly, onConfirm });
  };
  
  const executeGlobalAction = () => {
    if (globalActionConfig.onConfirm) globalActionConfig.onConfirm();
    closeGlobalAction();
  };

  // === OFFLINE INTERCEPTOR ===
  const triggerOfflineLock = () => {
    openGlobalAction(
      "Vault Locked",
      "You are currently offline. Ledger Planner is in Read-Only mode to protect your data. Please reconnect to log new transactions.",
      "Understood",
      false,
      null,
      true
    );
  };

  // === DEDICATED HOOKS INJECTIONS ===
  useBirthdayEngine({
    user,
    isDemoMode,
    triggerVictory,
    openGlobalAction
  });

  const { handleExportData } = useExportLedger({
    bills,
    transactions,
    accounts,
    isDemoMode,
    isOnline,
    triggerHaptic,
    triggerVictory,
    openGlobalAction,
    triggerOfflineLock
  });

  // INTERCEPTED MODAL OPENERS
  const handleOpenQab = () => { if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; } setIsQabOpen(true); };
  const handleOpenTransfer = () => { if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; } setIsTransferOpen(true); };
  const handleOpenCashOut = (val) => { if (val && !isOnline && !isDemoMode) { triggerOfflineLock(); return; } setIsCashOutOpen(val); };
  const handleOpenAddAccount = () => { if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; } setIsAddAccountOpen(true); };
  const handleOpenAddGoal = () => { if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; } setIsAddGoalOpen(true); };
  const handleOpenPaydaySetup = () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    setEditPaydayConfig(paydayConfig);
    setIsPaydaySetupOpen(true);
  };

  const handleManualThemeChange = (nextDark) => {
    setIsDarkMode(nextDark);
    setManualThemeOverride(true);
  };

  const enablePushNotifications = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    triggerHaptic(50);
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        setIsPushEnabled(true);
        const msgInstance = typeof getMessagingInstance === "function" ? await getMessagingInstance() : messaging;
        if (msgInstance && user && !isDemoMode) {
          const registration = await navigator.serviceWorker.ready;
          const token = await getToken(msgInstance, { 
            vapidKey: VAPID_KEY, 
            serviceWorkerRegistration: registration 
          });
          
          if (token) {
            await setDoc(doc(db, "users", user.uid), { fcmToken: token, fcmTokenUpdatedAt: serverTimestamp() }, { merge: true });
          }
        }
        openGlobalAction("Notifications On", "The structural system channel bridges are live.", "Close", false, () => closeGlobalAction(), true);
      } else {
        setIsPushEnabled(false);
      }
    } catch (e) {
      console.error("Push system activation fault:", e);
    }
  };

  const changeTab = (tabId) => {
    triggerHaptic(20);
    setActiveTab(tabId);
    if (scrollRef.current) scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEntryDrawer = (entry) => { setSelectedEntry(entry); setIsEditingEntry(false); };
  const closeEntryDrawer = () => { setSelectedEntry(null); setIsEditingEntry(false); };

  const toggleCollapse = (payday) => {
    triggerHaptic(15);
    setCollapsedPaydays(prev => ({ ...prev, [payday]: !prev[payday] }));
  };

  const clearPaydayConfig = () => { 
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    setEditPaydayConfig({ frequency: "Weekly", "Payday 1": { date: "", income: "" }, "Payday 2": { date: "", income: "" }, "Payday 3": { date: "", income: "" }, "Payday 4": { date: "", income: "" }, "Payday 5": { date: "", income: "" } });
    triggerHaptic(50); 
  };
  
  const savePaydayConfig = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    try {
      setPaydayConfig(editPaydayConfig);
      if (!isDemoMode && user) {
        await setDoc(doc(db, "users", user.uid, "settings", "paydayConfig"), editPaydayConfig);
      }
      setIsPaydaySetupOpen(false);
      triggerVictory();
      registerDemoAction();
    } catch (error) {
      console.error("Error saving payday config:", error);
    }
  };

  const calculatePaydayGroup = (dateString) => {
    const localBillDate = parseLocalDateStr(dateString);
    if (!localBillDate) return "Unscheduled";

    const todayLocal = new Date();
    todayLocal.setHours(0, 0, 0, 0);
    if (localBillDate <= todayLocal) return "Due Now";

    const activePaydays = [];
    for (let i = 1; i <= 5; i++) {
      const pdId = `Payday ${i}`;
      if (paydayConfig && paydayConfig[pdId] && paydayConfig[pdId].date) {
        const d = parseLocalDateStr(paydayConfig[pdId].date);
        if (d) activePaydays.push({ id: pdId, date: d });
      }
    }
    if (activePaydays.length === 0) return "Unscheduled";

    activePaydays.sort((a, b) => a.date - b.date);
    const lastPayday = activePaydays[activePaydays.length - 1].date;
    const horizonDate = new Date(lastPayday);
    horizonDate.setDate(horizonDate.getDate() + 7);
    if (localBillDate > horizonDate) return "Unscheduled";

    if (localBillDate < activePaydays[0].date) return activePaydays[0].id;
    let assignedPd = activePaydays[0].id;
    for (let i = 0; i < activePaydays.length; i++) {
      if (localBillDate >= activePaydays[i].date) assignedPd = activePaydays[i].id;
      else break;
    }
    return assignedPd;
  };

  const handleSaveNextInstallmentDate = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (!installmentPromptConfig.nextDate) return;
    
    const bill = bills.find(b => b.id === installmentPromptConfig.billId);
    const targetAcc = accounts.find(a => a.id === installmentPromptConfig.accountId);
    if (!bill || !targetAcc) return;
    
    const dateObj = parseLocalDateStr(installmentPromptConfig.nextDate);
    if (!dateObj) return;

    const sortableDay = dateObj.getDate();
    const displayDate = dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const newPayday = calculatePaydayGroup(installmentPromptConfig.nextDate);
    
    const amountToPay = installmentPromptConfig.amountToPay || 0;
    const newPaidAmt = (bill.paidAmount || 0) + amountToPay;

    const parsedNextAmount = parseFloat(installmentPromptConfig.nextAmountDue);
    const finalNextAmount = (!isNaN(parsedNextAmount) && parsedNextAmount >= 0) ? parsedNextAmount : (bill.amount || 0);
    
    const now = new Date();
    const autoTimeStamp = `${now.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;

    try {
      if (isDemoMode) {
        const txId = `tx_demo_${Date.now()}`;
        setTransactions([{ id: txId, name: bill.name || "Bill", icon: bill.icon || "🧾", amount: amountToPay, date: autoTimeStamp, type: "Expense", category: bill.category || "Bill Payment", accountId: targetAcc.id, isBillPayment: true }, ...transactions]);
        setAccounts(accounts.map(a => a.id === targetAcc.id ? { ...a, balance: (a.balance || 0) - amountToPay } : a));
        
        setBills(bills.map(b => b.id === bill.id ? { 
          ...b, 
          rawDate: installmentPromptConfig.nextDate, 
          date: sortableDay, 
          fullDate: displayDate, 
          payday: newPayday, 
          isOverdue: false, 
          paidAmount: newPaidAmt, 
          amount: finalNextAmount
        } : b));
      } else {
        await addDoc(collection(db, "users", user.uid, "transactions"), { name: bill.name || "Bill", icon: bill.icon || "🧾", amount: amountToPay, date: autoTimeStamp, type: "Expense", category: bill.category || "Bill Payment", accountId: targetAcc.id, isBillPayment: true, createdAt: serverTimestamp() });
        await updateDoc(doc(db, "users", user.uid, "accounts", targetAcc.id), { balance: (targetAcc.balance || 0) - amountToPay });
        
        await updateDoc(doc(db, "users", user.uid, "bills", bill.id), { 
          rawDate: installmentPromptConfig.nextDate, 
          date: sortableDay, 
          fullDate: displayDate, 
          payday: newPayday, 
          isOverdue: false, 
          paidAmount: newPaidAmt, 
          amount: finalNextAmount
        });
      }
      triggerVictory(); 
      registerDemoAction();
      setInstallmentPromptConfig({ isOpen: false, billId: null, nextDate: "", amountToPay: 0, nextAmountDue: "", accountId: "" });
    } catch (error) {
      console.error("Error saving next installment:", error);
    }
  };

  const executeUndoBillPayment = async (bill) => {
    const refundAccountId = bill.paidFromAccountId;
    const targetAcc = accounts.find(a => a.id === refundAccountId);
    const linkedTx = transactions.find(t => t.id === bill.linkedTxId);
    const exactRefundAmount = linkedTx ? (linkedTx.amount || 0) : (bill.amount || 0);

    let newPaidAmount = bill.paidAmount || 0;
    if (bill.isInstallment) newPaidAmount = Math.max(0, (bill.paidAmount || 0) - exactRefundAmount);

    try {
      if (isDemoMode) {
        setBills(bills.map(b => b.id === bill.id ? { ...b, isPaid: false, paidAmount: newPaidAmount, paidFromAccountId: null, linkedTxId: null, settledDate: null } : b));
        if (targetAcc) setAccounts(accounts.map(a => a.id === targetAcc.id ? { ...a, balance: a.balance + exactRefundAmount } : a));
        if (bill.linkedTxId) setTransactions(transactions.filter(t => t.id !== bill.linkedTxId));
      } else {
        await updateDoc(doc(db, "users", user.uid, "bills", bill.id), { isPaid: false, paidAmount: newPaidAmount, paidFromAccountId: null, linkedTxId: null, settledDate: null });
        if (targetAcc) await updateDoc(doc(db, "users", user.uid, "accounts", targetAcc.id), { balance: targetAcc.balance + exactRefundAmount });
        if (bill.linkedTxId) await deleteDoc(doc(db, "users", user.uid, "transactions", bill.linkedTxId));
      }
      triggerHaptic(50);
    } catch (error) {
      console.error("Error undoing bill payment:", error);
    }
  };

  const handleBillClick = async (id) => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    const bill = bills.find(b => b.id === id);
    if (!bill) return;
    if (bill.isPaid) {
      const linkedTx = transactions.find(t => t.id === bill.linkedTxId);
      const refundDisplay = (linkedTx ? (linkedTx.amount || 0) : (bill.amount || 0)).toFixed(2);
      openGlobalAction(
        "Undo Bill Payment",
        `Mark "${bill.name || "this bill"}" as unpaid? ${currencySymbol}${refundDisplay} will be refunded to your account and the payment record will be removed.`,
        "Undo Payment",
        true,
        () => executeUndoBillPayment(bill)
      );
      return;
    }
    const defaultCheckingOrCash = accounts.find(a => !a.isGoal && !a.isArchived && (a.type === "Checking" || a.type === "Cash"));
    setPaymentModalConfig({
      isOpen: true,
      billId: id,
      accountId: defaultCheckingOrCash?.id || "",
      isPayInFull: false
    });
  };

  const confirmPaymentRoute = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    const bill = bills.find(b => b.id === paymentModalConfig.billId);
    let targetAcc = accounts.find(a => a.id === paymentModalConfig.accountId);
    if (!targetAcc) targetAcc = accounts.find(a => !a.isGoal && !a.isArchived && (a.type === "Checking" || a.type === "Cash"));

    if (!bill || !targetAcc) return;
    const now = new Date();
    const autoTimeStamp = `${now.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    const settledDateStamp = now.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    
    const remainingBalance = (bill.totalAmount || 0) - (bill.paidAmount || 0);
    const amountToPay = paymentModalConfig.isPayInFull ? remainingBalance : (bill.amount || 0);

    // --- DEFERRED ROUTING (STAGED INSTALLMENT) ---
    if (bill.isInstallment) {
      const newPaidAmt = (bill.paidAmount || 0) + amountToPay;
      if (newPaidAmt < (bill.totalAmount || 0) && !paymentModalConfig.isPayInFull) {
        triggerHaptic(50); 
        setPaymentModalConfig({ isOpen: false, billId: null, accountId: "", isPayInFull: false });
        setInstallmentPromptConfig({ 
          isOpen: true, 
          billId: bill.id, 
          nextDate: "", 
          amountToPay: amountToPay, 
          nextAmountDue: (bill.amount || 0).toString(), 
          accountId: targetAcc.id 
        });
        return;
      }
    }

    // --- IMMEDIATE ROUTING (PAY IN FULL / FINAL INSTALLMENT / STANDARD BILLS) ---
    const isInstallmentCompleted = Boolean(bill.isInstallment);
    const formattedTotalInstallment = (Number(bill.totalAmount) || Number(bill.amount) || amountToPay).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

    const celebrateInstallmentPayoff = () => {
      triggerVictory();
      registerDemoAction();
      if (isInstallmentCompleted) {
        openGlobalAction(
          "Installment Paid Off!",
          `Congratulations! You have completed all payments for ${bill.name || "this installment plan"} (${currencySymbol}${formattedTotalInstallment}).`,
          "Awesome!",
          false,
          null,
          true
        );
      }
    };

    try {
      if (isDemoMode) {
        const txId = `tx_demo_${Date.now()}`;
        setTransactions([{ id: txId, name: bill.name || "Bill", icon: bill.icon || "🧾", amount: amountToPay, date: autoTimeStamp, type: "Expense", category: bill.category || "Bill Payment", accountId: targetAcc.id, isBillPayment: true }, ...transactions]);
        setAccounts(accounts.map(a => a.id === targetAcc.id ? { ...a, balance: (a.balance || 0) - amountToPay } : a));
        
        if (bill.isInstallment) {
          const newPaidAmt = (bill.paidAmount || 0) + amountToPay;
          setBills(bills.map(b => b.id === bill.id ? { ...b, isPaid: true, paidAmount: newPaidAmt, paidFromAccountId: targetAcc.id, linkedTxId: txId, settledDate: settledDateStamp } : b));
        } else {
          setBills(bills.map(b => b.id === bill.id ? { ...b, isPaid: true, paidAmount: 0, paidFromAccountId: targetAcc.id, linkedTxId: txId, settledDate: settledDateStamp } : b));
        }
        setPaymentModalConfig({ isOpen: false, billId: null, accountId: "", isPayInFull: false });
        celebrateInstallmentPayoff();
      } else {
        const txRef = await addDoc(collection(db, "users", user.uid, "transactions"), { name: bill.name || "Bill", icon: bill.icon || "🧾", amount: amountToPay, date: autoTimeStamp, type: "Expense", category: bill.category || "Bill Payment", accountId: targetAcc.id, isBillPayment: true, createdAt: serverTimestamp() });
        await updateDoc(doc(db, "users", user.uid, "accounts", targetAcc.id), { balance: (targetAcc.balance || 0) - amountToPay });
        
        if (bill.isInstallment) {
          const newPaidAmt = (bill.paidAmount || 0) + amountToPay;
          await updateDoc(doc(db, "users", user.uid, "bills", bill.id), { isPaid: true, paidAmount: newPaidAmt, paidFromAccountId: targetAcc.id, linkedTxId: txRef.id, settledDate: settledDateStamp });
        } else {
          await updateDoc(doc(db, "users", user.uid, "bills", bill.id), { isPaid: true, paidAmount: 0, paidFromAccountId: targetAcc.id, linkedTxId: txRef.id, settledDate: settledDateStamp });
        }
        setPaymentModalConfig({ isOpen: false, billId: null, accountId: "", isPayInFull: false });
        celebrateInstallmentPayoff();
      }
    } catch (error) {
      console.error("Error confirming payment:", error);
    }
  };

  const handleSaveEntryEdit = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (!selectedEntry) return;
    
    const isTransaction = !bills.some(b => b.id === selectedEntry.id);
    const colName = isTransaction ? "transactions" : "bills";

    const newAmount = parseFloat(editEntryData.amount) || 0;
    const oldAmount = parseFloat(selectedEntry.amount) || 0;
    const amountDelta = newAmount - oldAmount;
    const updatePayload = {
      name: (editEntryData.name || selectedEntry.name || "Unnamed").trim(),
      amount: newAmount,
      category: editEntryData.category || selectedEntry.category || "Other",
      icon: editEntryData.icon || selectedEntry.icon || "🧾"
    };

    if (!isTransaction) {
      if (editEntryData.rawDate && editEntryData.rawDate !== selectedEntry.rawDate) {
        const localBillDate = parseLocalDateStr(editEntryData.rawDate);
        if (localBillDate) {
          updatePayload.rawDate = editEntryData.rawDate;
          updatePayload.date = localBillDate.getDate();
          updatePayload.fullDate = localBillDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
          updatePayload.payday = calculatePaydayGroup(editEntryData.rawDate);
          const todayLocal = new Date();
          todayLocal.setHours(0, 0, 0, 0);
          updatePayload.isOverdue = localBillDate < todayLocal;
          if (localBillDate.getTime() === todayLocal.getTime()) updatePayload.payday = "Due Now";
        }
      }

      const reminderActive = editEntryData.hasReminder !== false;
      updatePayload.hasReminder = reminderActive;
      updatePayload.reminderDays = reminderActive
        ? (editEntryData.reminderDays !== undefined ? Number(editEntryData.reminderDays) : 2)
        : 0;

      updatePayload.isRecurring = editEntryData.isRecurring || false;
      updatePayload.recurringFrequency = editEntryData.isRecurring
        ? (editEntryData.recurringFrequency === "annual" ? "annual" : "monthly")
        : "monthly";
      updatePayload.isInstallment = editEntryData.isInstallment || false;
      if (editEntryData.isInstallment) {
        updatePayload.totalAmount = parseFloat(editEntryData.totalAmount) || 0;
        updatePayload.paidAmount = parseFloat(editEntryData.paidAmount) || 0;
      } else {
        updatePayload.totalAmount = 0;
        updatePayload.paidAmount = 0;
      }
    }

    try {
      if (isDemoMode) {
        if (colName === "bills") {
          setBills(bills.map(b => b.id === selectedEntry.id ? { ...b, ...updatePayload } : b));
        } else {
          setTransactions(transactions.map(t => t.id === selectedEntry.id ? { ...t, ...updatePayload } : t));
          if (selectedEntry.accountId && amountDelta !== 0) {
            const isIncome = selectedEntry.type === "Income";
            const balanceChange = isIncome ? amountDelta : -amountDelta;
            setAccounts(accounts.map(a => a.id === selectedEntry.accountId ? { ...a, balance: (a.balance || 0) + balanceChange } : a));
          }
        }
      } else {
        await updateDoc(doc(db, "users", user.uid, colName, selectedEntry.id), updatePayload);
        if (isTransaction && selectedEntry.accountId && amountDelta !== 0) {
          const targetAcc = accounts.find(a => a.id === selectedEntry.accountId);
          if (targetAcc) {
            const isIncome = selectedEntry.type === "Income";
            const balanceChange = isIncome ? amountDelta : -amountDelta;
            await updateDoc(doc(db, "users", user.uid, "accounts", targetAcc.id), { balance: (targetAcc.balance || 0) + balanceChange });
          }
        }
      }

      setSelectedEntry({ ...selectedEntry, ...updatePayload });
      setIsEditingEntry(false);
      triggerVictory();
      registerDemoAction();
    } catch (error) {
      console.error("Error saving entry edit:", error);
    }
  };

  const handleAddTodo = async (e, emojiPayload = "📝") => {
    e.preventDefault();
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (!newTodoText.trim()) return;

    try {
      if (isDemoMode) {
        const newDemoItem = {
          id: `td_demo_${Date.now()}`,
          text: newTodoText.trim(),
          priority: newTodoPriority,
          type: newTodoType,
          emoji: emojiPayload,
          isCompleted: false
        };
        setTodos([newDemoItem, ...todos]);
      } else {
        if (!user) return;
        await addDoc(collection(db, "users", user.uid, "todos"), {
          text: newTodoText.trim(),
          priority: newTodoPriority,
          type: newTodoType,
          emoji: emojiPayload,
          isCompleted: false,
          createdAt: serverTimestamp()
        });
      }
      triggerVictory();
      registerDemoAction();
      setNewTodoText("");
      if (newTodoPriority !== 3) setNewTodoPriority(3);
    } catch (error) { 
      console.error("Error adding todo:", error); 
    }
  };

  const toggleTodoStatus = async (todoId) => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    triggerHaptic(20);
    const todo = todos.find(t => t.id === todoId);
    if (!todo) return;

    try {
      if (isDemoMode) {
        setTodos(prev => prev.map(t => t.id === todoId ? { ...t, isCompleted: !t.isCompleted } : t));
      } else {
        if (!user) return;
        await updateDoc(doc(db, "users", user.uid, "todos", todoId), { isCompleted: !todo.isCompleted });
      }
    } catch (error) {
      console.error("Error toggling todo status:", error);
    }
  };

  const clearCompletedTodos = () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    openGlobalAction(
      "Clear Completed",
      "Are you sure you want to permanently delete all completed tasks?",
      "Delete All",
      true,
      async () => {
        try {
          if (isDemoMode) {
            setTodos(todos.filter(t => !t.isCompleted));
            triggerHaptic(50);
            return;
          }
          const completedTasks = todos.filter(t => t.isCompleted);
          await Promise.all(completedTasks.map(t => deleteDoc(doc(db, "users", user.uid, "todos", t.id))));
          triggerHaptic(50);
        } catch (error) {
          console.error("Error clearing completed todos:", error);
        }
      }
    );
  };

  const handleFactoryReset = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (resetConfirm.trim().toUpperCase() !== "RESET" || isDemoMode || isResetting) return;
    try {
      setIsResetting(true);
      setResetProgress(5);
      setResetStatusText("Scanning ledger records...");

      const collectionsToWipe = [
        { name: "transactions", label: "Clearing Activity History..." },
        { name: "bills", label: "Clearing Bills & Schedules..." },
        { name: "accounts", label: "Clearing Accounts & Goals..." },
        { name: "todos", label: "Clearing To-Do List..." }
      ];

      const snapshots = [];
      let totalDocs = 0;

      for (const col of collectionsToWipe) {
        const snap = await getDocs(collection(db, "users", user.uid, col.name));
        snapshots.push({ ...col, docs: snap.docs });
        totalDocs += snap.docs.length;
      }

      if (totalDocs === 0) {
        setResetProgress(50);
        setResetStatusText("Finalizing clean slate...");
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        let deletedCount = 0;
        for (const group of snapshots) {
          if (group.docs.length > 0) {
            setResetStatusText(group.label);
            for (const document of group.docs) {
              await deleteDoc(doc(db, "users", user.uid, group.name, document.id));
              deletedCount++;
              const pct = Math.min(95, Math.round(10 + (deletedCount / totalDocs) * 85));
              setResetProgress(pct);
            }
          }
        }
      }

      setResetProgress(100);
      setResetStatusText("Ledger Reset Complete!");
      setTransactions([]);
      setBills([]);
      setAccounts([]);
      setTodos([]);
      setResetConfirm("");
      triggerVictory();

      setTimeout(() => {
        setIsResetting(false);
        setResetProgress(0);
        setResetStatusText("");
      }, 1400);
    } catch (error) {
      console.error("Factory reset failed:", error);
      setIsResetting(false);
      setResetProgress(0);
      setResetStatusText("");
    }
  };

  const handleRolloverMonth = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (isDemoMode) return;
    openGlobalAction("Start New Month", "Advance active tracking timelines. This will archive completed bills.", "Start Over", true, async () => {
      try {
        const completedBills = bills.filter(b => b.isPaid && !b.isRecurring);
        await Promise.all(
          completedBills.map(b => updateDoc(doc(db, "users", user.uid, "bills", b.id), { isArchived: true }))
        );

        const recurringBills = bills.filter(b => b.isRecurring);
        const rolloverPromises = [];
        for (const b of recurringBills) {
          if (b.rawDate) {
            const parts = b.rawDate.split("-");
            if (parts.length === 3) {
              const year = Number(parts[0]);
              const monthIndex = Number(parts[1]) - 1;
              const originalDay = Number(parts[2]);
              const isAnnual = b.recurringFrequency === "annual";
              const targetYear = isAnnual ? year + 1 : year;
              const targetMonthIndex = isAnnual ? monthIndex : monthIndex + 1;
              const maxDaysInTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
              const clampedDay = Math.min(originalDay, maxDaysInTargetMonth);
              const nextDateObj = new Date(targetYear, targetMonthIndex, clampedDay);
              const nextDate = `${nextDateObj.getFullYear()}-${String(nextDateObj.getMonth() + 1).padStart(2, "0")}-${String(nextDateObj.getDate()).padStart(2, "0")}`;

              rolloverPromises.push(
                updateDoc(doc(db, "users", user.uid, "bills", b.id), {
                  rawDate: nextDate,
                  date: nextDateObj.getDate(),
                  fullDate: nextDateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
                  isPaid: false,
                  paidAmount: b.isInstallment ? b.paidAmount : 0,
                  settledDate: null
                })
              );
            }
          }
        }
        await Promise.all(rolloverPromises);
        triggerVictory();
      } catch (error) {
        console.error("Error rolling over month:", error);
      }
    });
  };

  const handleUpdateDisplayName = async (newName) => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    if (!newName || !newName.trim() || !user) return;
    const finalName = newName.trim();
    if (isDemoMode) { triggerHaptic(50); return; }
    try {
      await updateProfile(auth.currentUser, { displayName: finalName });
      await setDoc(doc(db, "users", user.uid), { firstName: finalName }, { merge: true });
      setUser({ ...user, displayName: finalName });
    } catch (error) {
      console.error("Failed to update display name:", error);
    }
  };

  // === PUSH NOTIFICATION TAP ROUTING ENGINE ===
  const handlePushNotificationRoute = (payloadData = {}) => {
    if (!payloadData) return;

    // 1. Direct Smart Credit Offer Shortcut (from 1st/15th promo push)
    if (payloadData.openOffer === "smart-credit" || payloadData.route === "settings-offers") {
      setIsNotificationsOpen(false);
      setInitialSettingsView("offers");
      setIsSettingsOpen(true);
      return;
    }

    // 2. AI Briefing / Birthday Alert -> Open Command Center
    if (payloadData.route === "notifications") {
      setIsSettingsOpen(false);
      setIsNotificationsOpen(true);
      if (payloadData.triggerBirthdayConfetti === "true") {
        setTimeout(() => triggerVictory(), 500);
      }
      return;
    }

    // 3. Direct Tab Navigation (bills, accounts, todo, activity, home)
    const validTabs = ["home", "accounts", "bills", "activity", "todo"];
    if (payloadData.route && validTabs.includes(payloadData.route)) {
      setIsNotificationsOpen(false);
      setIsSettingsOpen(false);
      changeTab(payloadData.route);
    }
  };

  // === RETENTION ROUTING CAPTURE ENGINE ===
  useEffect(() => {
    setIsMounted(true);
    const isDemo = window.location.hostname.includes("demo");
    if (isDemo) setIsDemoMode(true);

    // Handle deep links when launched directly from a push notification URL
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const offerParam = params.get("offer");
      const tabParam = params.get("tab");

      if (offerParam === "smart-credit") {
        setTimeout(() => {
          setInitialSettingsView("offers");
          setIsSettingsOpen(true);
        }, 400);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (tabParam) {
        if (tabParam === "notifications") {
          setTimeout(() => setIsNotificationsOpen(true), 400);
        } else if (["home", "accounts", "bills", "activity", "todo"].includes(tabParam)) {
          setTimeout(() => changeTab(tabParam), 200);
        }
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        const payloadData = event.data?.data || event.data;
        if (payloadData) {
          setTimeout(() => handlePushNotificationRoute(payloadData), 100);
        }
      });
    }

    if (messaging) {
      onMessage(messaging, (payload) => {
        if (payload?.data) {
          handlePushNotificationRoute(payload.data);
        }
      });
    }
  }, [setIsDemoMode]);

  useEffect(() => {
    if (!isMounted || isDemoMode) return;
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setTimeout(() => setIsAuthLoading(false), 1200);
    });
    return () => unsubscribeAuth();
  }, [isMounted, isDemoMode, setUser]);

  // CALM TIME MONITOR
  useEffect(() => {
    const checkSchedule = () => {
      const now = new Date();
      if (!manualThemeOverride) {
        const currentHour = now.getHours();
        setIsDarkMode(currentHour >= 22 || currentHour < 5);
      }
      if (now.getMonth() !== sessionMonth.current) {
        setNeedsRefresh(true);
      }
    };
    checkSchedule();
    const interval = setInterval(checkSchedule, 60000);
    return () => clearInterval(interval);
  }, [manualThemeOverride, setIsDarkMode]);

  const handleEnrollBiometrics = async () => {
    const { email: targetEmail, password: targetPassword, name: displayName } = pendingBiometricRef.current;
    try {
      if (targetEmail && targetPassword) {
        if (typeof window !== "undefined" && window.navigator?.credentials && window.PasswordCredential) {
          const cred = new window.PasswordCredential({
            id: targetEmail,
            password: targetPassword,
            name: displayName || targetEmail
          });
          await window.navigator.credentials.store(cred);
        }
        safeSetStorage("lp_passkey_enrolled", "true");
        safeSetStorage("lp_remembered_biometric_user", targetEmail);
        triggerHaptic([30, 50, 30]);
      }
    } catch (err) {
      if (targetEmail) {
        safeSetStorage("lp_passkey_enrolled", "true");
        safeSetStorage("lp_remembered_biometric_user", targetEmail);
      }
    } finally {
      pendingBiometricRef.current = { email: "", password: "", name: "" };
      setShowBiometricEnrollModal(false);
    }
  };

  const handleSkipBiometrics = () => {
    pendingBiometricRef.current = { email: "", password: "", name: "" };
    setShowBiometricEnrollModal(false);
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault(); 
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    setIsAuthLoading(true); setAuthError("");
    const cleanEmail = email.trim();
    const rawPassword = password;
    const cleanFirstName = firstName.trim();
    try {
      if (isLoginMode) { await signInWithEmailAndPassword(auth, cleanEmail, rawPassword); }
      else {
        const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, rawPassword);
        await updateProfile(userCredential.user, { displayName: cleanFirstName });
        await setDoc(doc(db, "users", userCredential.user.uid), { firstName: cleanFirstName, email: cleanEmail, createdAt: serverTimestamp() }, { merge: true });
        setUser({ ...userCredential.user, displayName: cleanFirstName });
      }
      if (cleanEmail && rawPassword && safeGetStorage("lp_passkey_enrolled") !== "true") {
        pendingBiometricRef.current = { email: cleanEmail, password: rawPassword, name: cleanFirstName || auth.currentUser?.displayName || cleanEmail };
        setShowBiometricEnrollModal(true);
      }
    } catch (error) {
      setAuthError("Authentication failed. Please try again."); 
      setIsAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    setIsAuthLoading(true); setAuthError("");
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (error) { setAuthError("Google Sign-In failed."); setIsAuthLoading(false); }
  };

  const handleLogout = () => {
    if (!isOnline && !isDemoMode) { triggerOfflineLock(); return; }
    openGlobalAction(
      "Log Out",
      "Are you sure you want to log out of your session?",
      "Log Out",
      true,
      async () => {
        if (isDemoMode) { window.location.href = "https://ledgerplanner.com"; return; }
        try { await signOut(auth); }
        catch (error) { console.error("Logout forced locally:", error); }
        finally { setUser(null); setActiveTab("home"); closeGlobalAction(); }
      }
    );
  };

  const formatPaydayDateStr = (dateString) => {
    if (!dateString) return "TBD";
    const parts = dateString.split("-");
    if (parts.length === 3) return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return dateString;
  };

  const formatDisplayDate = (dateString) => {
    if (!dateString) return "";
    const parts = dateString.split("-");
    if (parts.length === 3) return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return dateString;
  };

  const todayForDynamic = new Date(); todayForDynamic.setHours(0, 0, 0, 0);
  const dynamicBills = bills.map(bill => {
    let currentPayday = bill.payday;
    let isOverdue = bill.isOverdue || false;
    if (bill.rawDate && !bill.isPaid) {
      const localBDate = parseLocalDateStr(bill.rawDate);
      if (localBDate) {
        if (localBDate < todayForDynamic) { currentPayday = "Due Now"; isOverdue = true; } 
        else if (localBDate.getTime() === todayForDynamic.getTime()) { currentPayday = "Due Now"; isOverdue = false; } 
        else { currentPayday = calculatePaydayGroup(bill.rawDate); isOverdue = false; }
      }
    }
    return { ...bill, payday: currentPayday || "Unscheduled", isOverdue: isOverdue };
  }).sort((a, b) => {
    if (a.isOverdue && !b.isOverdue) return -1;
    if (!a.isOverdue && b.isOverdue) return 1;
    if (a.payday === "Due Now" && b.payday !== "Due Now") return -1;
    if (a.payday !== "Due Now" && b.payday === "Due Now") return 1;
    if (!a.rawDate) return 1; if (!b.rawDate) return -1;
    return new Date(a.rawDate || 0) - new Date(b.rawDate || 0);
  });

  // === UNIFIED AI BRIEFING & ALERTS STRATEGIST ENGINE ===
  const { briefingData, hasUnreadBriefing, refreshBriefing } = useBriefingEngine({
    needsRefresh,
    dynamicBills,
    changeTab,
    setIsNotificationsOpen,
    handleOpenPaydaySetup,
    userName: userNameDisplay,
    hasConsumedAMBriefing,
    hasConsumedPMBriefing,
    formatPaydayDateStr,
    isEntrepreneurMode
  });

  const handleDismissAIBriefing = () => {
    if (briefingData.isAM) {
      setHasConsumedAMBriefing(true);
    } else {
      setHasConsumedPMBriefing(true);
    }
  };

  const currentLiveBalance = accounts.filter(a => !a.isGoal && (a.type === "Checking" || a.type === "Cash")).reduce((sum, acc) => sum + (acc.balance || 0), 0);

  const renderHeroShell = (title, graphicContent) => {
    const hasUrgentRedAlert =
      dynamicBills.some((b) => !b.isPaid && (b.isOverdue || b.payday === "Due Now")) ||
      (!isPushEnabled && !isDemoMode);
    const hasUnreadGoldBriefing = Boolean(hasUnreadBriefing);

    return (
      <header className={`px-6 pt-10 pb-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] relative overflow-hidden mb-8 z-30 rounded-b-[3rem] ${isDarkMode ? "bg-[#1E293B]" : "bg-white"}`}>
        <div className="flex justify-between items-center mb-6 relative z-30 h-10">
          <div className="flex items-center gap-2">
            <button onClick={() => { handleManualThemeChange(!isDarkMode); triggerHaptic(20); }} className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors shadow-sm ${isDarkMode ? "bg-slate-800 border-slate-700 text-slate-300 hover:text-[#1877F2]" : "bg-white border-slate-100 text-slate-400 hover:text-[#1877F2]"}`}>
              {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button onClick={() => setIsNotificationsOpen(true)} className={`relative w-10 h-10 rounded-full flex items-center justify-center border transition-colors shadow-sm ${isDarkMode ? "bg-slate-800 border-slate-700 text-slate-300" : "bg-white border-slate-100 text-slate-400"}`} style={{ color: isNotificationsOpen ? signatureColor : undefined }}>
              <Bell size={18} />
              {hasUrgentRedAlert ? (
                <span className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full border-[1.5px] animate-pulse bg-red-500 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]"></span>
              ) : hasUnreadGoldBriefing ? (
                <span className="absolute top-0 right-0 w-2.5 h-2.5 rounded-full border-[1.5px] animate-pulse bg-[#FBBF24] border-[#D97706] shadow-[0_0_10px_rgba(251,191,36,0.95)]"></span>
              ) : null}
            </button>
          </div>

          <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center z-20 origin-top -top-5 lg:hidden">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 bg-[#1877F2]/20 blur-xl rounded-full -z-10 pointer-events-none" style={{ backgroundColor: `${signatureColor}33` }}></div>
            <img src="/login-logo.png" alt="Ledger Planner" className={`relative z-10 w-16 h-16 rounded-full shadow-[0_12px_24px_rgba(24,119,242,0.3)] object-cover border-[3px] transition-colors ${isDarkMode ? "border-slate-800" : "border-white"}`} style={{ shadowColor: signatureColor }} />
          </div>

          <div className="flex items-center gap-2 relative z-30">
            <button onClick={() => { setInitialSettingsView("main"); setIsSettingsOpen(true); }} className={`relative w-10 h-10 rounded-full flex items-center justify-center border transition-colors shadow-sm ${isDarkMode ? "bg-slate-800 border-slate-700 text-slate-300" : "bg-white border-slate-100 text-slate-400"}`} style={{ color: isSettingsOpen ? signatureColor : undefined }}>
              <SettingsIcon size={18} />
            </button>
            <button onClick={handleLogout} className={`h-10 px-3.5 rounded-full flex items-center justify-center gap-2 border transition-colors shadow-sm ${isDarkMode ? "bg-slate-800 border-slate-700 text-red-400 hover:bg-red-900/30" : "bg-white border-slate-100 text-red-500 hover:bg-red-50"}`}>
              <LogOut size={14} strokeWidth={2.5} />
              <span className="text-[10px] font-black uppercase tracking-widest hidden sm:inline">{isDemoMode ? "Exit" : "Logout"}</span>
            </button>
          </div>
        </div>
        <div className="relative z-10 flex justify-center px-1 mb-6">
          <h2 title={title || "Overview"} className={`text-3xl font-black tracking-tight leading-tight truncate max-w-full ${isDarkMode ? "text-white" : "text-slate-900"}`}>{title || "Overview"}</h2>
        </div>
        <div className="relative z-10 w-full h-auto opacity-100">{graphicContent}</div>
        <LiveClockHeader isDarkMode={isDarkMode} />
      </header>
    );
  };

  if (!isMounted) return <div className={`min-h-screen ${isDarkMode ? "bg-[#0F172A]" : "bg-[#F8FAFC]"}`}></div>;
  if (isAuthLoading && !isDemoMode) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? "bg-[#0F172A]" : "bg-[#F8FAFC]"}`}>
        <div className="w-12 h-12 border-4 border-t-transparent rounded-full animate-spin" style={{ borderColor: signatureColor, borderTopColor: "transparent" }}></div>
      </div>
    );
  }
  if (!user && !isDemoMode) {
    return (
      <Login
        email={email} setEmail={setEmail} password={password} setPassword={setPassword}
        firstName={firstName} setFirstName={setFirstName} isLoginMode={isLoginMode} setIsLoginMode={setIsLoginMode}
        handleAuthSubmit={handleAuthSubmit} handleGoogleLogin={handleGoogleLogin}
        authError={authError} setAuthError={setAuthError} isAuthLoading={isAuthLoading}
      />
    );
  }

  return (
    <div onContextMenu={(e) => e.preventDefault()} className={`h-screen overflow-hidden w-full font-sans relative flex flex-col transition-colors duration-500 select-none pt-0 [-webkit-touch-callout:none] ${isDarkMode ? "bg-[#0F172A]" : "bg-[#F8FAFC]"}`}>
      {/* Signature Top Chrome Edge for Desktop */}
      <div className="hidden md:block w-full h-1.5 shrink-0 z-[200]" style={{ backgroundColor: signatureColor }}></div>
      <div className={`w-full flex-1 min-h-0 relative flex flex-col lg:flex-row transition-colors duration-500 overflow-hidden ${isDarkMode ? "bg-[#0F172A]" : "bg-[#F8FAFC]"}`}>
        
        {/* DESKTOP SIDEBAR VIEWPORT CONTROLLER */}
        <div className={`hidden lg:flex w-[280px] flex-col border-r z-40 p-6 transition-colors duration-500 shrink-0 ${isDarkMode ? "bg-[#1E293B] border-slate-800" : "bg-white border-slate-100"}`}>
          <div className="flex items-center gap-4 mb-8 mt-4 shrink-0">
            <img src="/login-logo.png" alt="Ledger Planner" className={`w-12 h-12 rounded-full object-cover border-[2px] transition-colors ${isDarkMode ? "border-slate-700" : "border-slate-100"}`} />
            <div>
              <h1 className={`font-black tracking-tighter text-lg leading-tight ${isDarkMode ? "text-white" : "text-slate-900"}`}>Ledger Planner</h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <div className={`w-2 h-2 rounded-full animate-pulse ${isDemoMode ? "bg-[#F97316]" : "bg-[#10B981]"}`}></div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{isDemoMode ? "Demo Vault" : "Master Engine"}</p>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            {[{ id: "home", icon: Home, label: "Dashboard" }, { id: "accounts", icon: Wallet, label: "Accounts" }, { id: "bills", icon: CalendarIcon, label: "Bills & Plans" }, { id: "activity", icon: CreditCard, label: "Activity" }, { id: "todo", icon: CheckSquare, label: "To-Do List" }].map((tab) => (
              <button key={tab.id} onClick={() => changeTab(tab.id)} className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all duration-300 ${activeTab === tab.id ? isDarkMode ? "bg-slate-800" : "bg-blue-50" : isDarkMode ? "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`} style={{ color: activeTab === tab.id ? signatureColor : undefined }}>
                <tab.icon size={20} strokeWidth={activeTab === tab.id ? 2.5 : 2} /><span className="text-xs font-black uppercase tracking-widest">{tab.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-auto pt-4 shrink-0">
            <button onClick={handleOpenQab} className="w-full py-4 rounded-2xl flex items-center justify-center gap-2 text-white font-black uppercase tracking-widest text-xs transition-transform active:scale-95 hover:-translate-y-1" style={{ backgroundColor: signatureColor }}><Plus size={18} /> Quick Add</button>
          </div>
        </div>

        {/* PRIMARY VIEWPORT ROUTER */}
        <div className="flex-1 flex flex-col relative h-full min-h-0 overflow-hidden">
          
          {/* PINNED TOP STATUS / DEMO CONVERSION BAR (INVERTS LIGHT/DARK THEME AUTOMATICALLY) */}
          {!isOnline ? (
            <div className="w-full shrink-0 bg-[#F97316] text-white text-[10px] font-black uppercase tracking-widest py-2 px-4 flex items-center justify-center gap-1.5 z-50 shadow-md">
              <AlertCircle size={12} strokeWidth={3} /> Connection Lost: Read-Only Mode
            </div>
          ) : isDemoMode ? (
            <div className={`w-full shrink-0 px-4 sm:px-6 lg:pr-8 py-2.5 flex items-center justify-between gap-3 z-50 border-b shadow-sm transition-colors duration-300 ${isDarkMode ? "bg-white border-slate-200 text-[#0F172A]" : "bg-[#0F172A] border-slate-800 text-white"}`}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F97316] animate-pulse shadow-[0_0_8px_rgba(249,115,22,0.85)] shrink-0"></span>
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest truncate">
                  Live Demo <span className={`hidden md:inline font-bold ${isDarkMode ? "text-slate-500" : "text-slate-400"}`}>• Resets on refresh</span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleGoToPricing}
                className="px-3.5 sm:px-4 py-1.5 rounded-full bg-[#F97316] hover:bg-orange-500 text-white text-[10px] sm:text-[11px] font-black uppercase tracking-widest flex items-center gap-1.5 shadow-[0_0_14px_rgba(249,115,22,0.5)] transition-transform active:scale-95 shrink-0"
              >
                Start 14-Day Free Trial <ArrowRight size={12} strokeWidth={3} />
              </button>
            </div>
          ) : null}

          <div className="flex-1 min-h-0 overflow-y-auto hide-scrollbar pb-32" ref={scrollRef}>
            {activeTab === "home" && (
              <Dashboard 
                userName={userNameDisplay} 
                accounts={accounts} 
                bills={dynamicBills} 
                transactions={transactions} 
                paydayConfig={paydayConfig} 
                setIsNotificationsOpen={setIsNotificationsOpen} 
                isDarkMode={isDarkMode} 
                renderHeroShell={renderHeroShell} 
                changeTab={changeTab} 
                signatureColor={signatureColor}
                formatPaydayDateStr={formatPaydayDateStr}
                setIsPaydaySetupOpen={handleOpenPaydaySetup}
                collapsedPaydays={collapsedPaydays}
                toggleCollapse={toggleCollapse}
                handleBillClick={handleBillClick}
                setSelectedEntry={openEntryDrawer}
                isEntrepreneurMode={isEntrepreneurMode} 
              />
            )}
            
            {activeTab === "accounts" && (
              <Accounts 
                userName={userNameDisplay} 
                accounts={accounts} 
                transactions={transactions} 
                paydayConfig={paydayConfig} 
                isEntrepreneurMode={isEntrepreneurMode}
                isDarkMode={isDarkMode} 
                setIsTransferOpen={handleOpenTransfer}
                setIsAddAccountOpen={handleOpenAddAccount}
                setIsAddGoalOpen={handleOpenAddGoal}
                setSelectedAccount={setSelectedAccount} 
                renderHeroShell={renderHeroShell} 
                isDemoMode={isDemoMode} 
                triggerCelebration={triggerVictory} 
                setIsCashOutOpen={handleOpenCashOut} 
                setCashOutGoal={setCashOutGoal} 
                signatureColor={signatureColor} 
              />
            )}

            {activeTab === "bills" && (
              <Bills 
                userName={userNameDisplay} 
                bills={dynamicBills} 
                paydayConfig={paydayConfig} 
                isDarkMode={isDarkMode} 
                renderHeroShell={renderHeroShell} 
                accounts={accounts} 
                signatureColor={signatureColor} 
                handleBillClick={handleBillClick} 
                setSelectedEntry={openEntryDrawer} 
                collapsedPaydays={collapsedPaydays}
                toggleCollapse={toggleCollapse}
                liveHeroBalance={currentLiveBalance}
                isEntrepreneurMode={isEntrepreneurMode} 
                openGlobalAction={openGlobalAction}
              />
            )}

            {activeTab === "activity" && (
              <Activity 
                userName={userNameDisplay} 
                transactions={transactions} 
                isDarkMode={isDarkMode} 
                setSelectedEntry={openEntryDrawer} 
                renderHeroShell={renderHeroShell} 
                signatureColor={signatureColor} 
                activitySearch={activitySearch}
                setActivitySearch={setActivitySearch}
                activityFilter={activityFilter}
                setActivityFilter={setActivityFilter}
              />
            )}
            {activeTab === "todo" && (
              <Todo 
                userName={userNameDisplay} 
                todos={todos} 
                isDarkMode={isDarkMode} 
                renderHeroShell={renderHeroShell} 
                signatureColor={signatureColor} 
                triggerVictory={triggerVictory} 
                newTodoText={newTodoText}
                setNewTodoText={setNewTodoText}
                newTodoPriority={newTodoPriority}
                setNewTodoPriority={setNewTodoPriority}
                newTodoType={newTodoType}
                setNewTodoType={setNewTodoType}
                handleAddTodo={handleAddTodo}
                toggleTodoStatus={toggleTodoStatus}
                clearCompletedTodos={clearCompletedTodos}
                openGlobalAction={openGlobalAction}
              />
            )}
          </div>

          <div className="fixed lg:hidden bottom-28 right-6 z-50">
            <button onClick={() => { triggerHaptic(20); handleOpenQab(); }} className={`w-14 h-14 rounded-full flex items-center justify-center text-white shadow-lg border-4 ${isDarkMode ? "border-[#0F172A]" : "border-white"}`} style={{ backgroundColor: signatureColor }}><Plus size={28} /></button>
          </div>

          {/* RESPONSIVE MOBILE NAVIGATION DOCK */}
          <div className={`lg:hidden fixed bottom-0 left-0 w-full backdrop-blur-md border-t px-2 h-[88px] pb-4 pt-2 flex justify-between items-center z-[100] ${isDarkMode ? "bg-[#1E293B]/95 border-slate-800" : "bg-white/95 border-slate-100"}`}>
            {[{ id: "home", icon: Home, label: "Home" }, { id: "accounts", icon: Wallet, label: "Accounts" }, { id: "bills", icon: CalendarIcon, label: "Bills" }, { id: "activity", icon: CreditCard, label: "Activity" }, { id: "todo", icon: CheckSquare, label: "To-Do" }].map((tab) => (
              <button key={tab.id} onClick={() => changeTab(tab.id)} className="flex-1 flex flex-col items-center justify-center gap-1 group h-full">
                <tab.icon size={30} strokeWidth={2} className="transition-all duration-300" style={{ color: activeTab === tab.id ? signatureColor : isDarkMode ? "#FFFFFF" : "#64748B" }} />
                <span className="text-[10px] font-black uppercase tracking-wide transition-all" style={{ color: activeTab === tab.id ? signatureColor : isDarkMode ? "#FFFFFF" : "#64748B" }}>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* === BRANDED AUTO-DISMISSING TOAST BANNER === */}
        {toastBanner && (
          <div
            key={toastBanner.id}
            onClick={() => setToastBanner(null)}
            className={`fixed top-14 left-1/2 -translate-x-1/2 z-[250] w-[92%] max-w-sm px-4 py-3.5 rounded-2xl shadow-2xl border flex items-center gap-3 cursor-pointer animate-slide-up transition-all ${
              isDarkMode
                ? "bg-[#1E293B]/95 border-slate-700 text-white backdrop-blur-md"
                : "bg-white/95 border-slate-200 text-slate-900 backdrop-blur-md"
            }`}
          >
            <div className={`w-10 h-10 rounded-full flex items-center justify-center p-0.5 border shrink-0 relative ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
              <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
              <span
                className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-white border-2 border-white dark:border-slate-800"
                style={{ backgroundColor: toastBanner.accentColor }}
              >
                <CheckCircle2 size={10} strokeWidth={3} />
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-black uppercase tracking-widest leading-tight" style={{ color: toastBanner.accentColor }}>
                {toastBanner.title}
              </p>
              <p className={`text-xs font-bold truncate mt-0.5 ${isDarkMode ? "text-slate-200" : "text-slate-700"}`}>
                {toastBanner.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setToastBanner(null);
              }}
              className={`p-1.5 rounded-full transition-colors shrink-0 ${isDarkMode ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"}`}
            >
              <X size={14} strokeWidth={2.5} />
            </button>
          </div>
        )}

        {/* === THE CORE MODAL INJECTIONS === */}
        {isQabOpen && <QuickAddModal onClose={() => setIsQabOpen(false)} triggerHaptic={triggerHaptic} triggerVictory={triggerVictory} triggerToast={triggerToast} forcedTab={qabDrawerTab} />}
        
        {isNotificationsOpen && <CommandCenter 
          setIsNotificationsOpen={setIsNotificationsOpen} 
          needsRefresh={needsRefresh} 
          dynamicBills={dynamicBills} 
          changeTab={changeTab} 
          handleOpenPaydaySetup={handleOpenPaydaySetup}
          userName={userNameDisplay} 
          formatPaydayDateStr={formatPaydayDateStr} 
          isPushEnabled={isPushEnabled} 
          enablePushNotifications={enablePushNotifications}
          aiBriefingText={briefingData.data}
          isLoadingBriefing={briefingData.isLoading}
          refreshBriefing={refreshBriefing}
          handleDismissAIBriefing={handleDismissAIBriefing}
          hasConsumedAMBriefing={hasConsumedAMBriefing}
          hasConsumedPMBriefing={hasConsumedPMBriefing}
          isDemoMode={isDemoMode}
        />}
        
        <TransferEngine isTransferOpen={isTransferOpen} setIsTransferOpen={setIsTransferOpen} isCashOutOpen={isCashOutOpen} setIsCashOutOpen={handleOpenCashOut} cashOutGoal={cashOutGoal} setCashOutGoal={setCashOutGoal} triggerHaptic={triggerHaptic} triggerVictory={triggerVictory} />
        
        <AccountBuilder 
          isAddAccountOpen={isAddAccountOpen} 
          setIsAddAccountOpen={setIsAddAccountOpen} 
          isAddGoalOpen={isAddGoalOpen} 
          setIsAddGoalOpen={setIsAddGoalOpen} 
          selectedAccount={selectedAccount} 
          setSelectedAccount={setSelectedAccount} 
          openGlobalAction={openGlobalAction} 
          triggerHaptic={triggerHaptic} 
          triggerVictory={triggerVictory} 
        />

        {isPaydaySetupOpen && (
          <PaydaySetup 
            setIsPaydaySetupOpen={setIsPaydaySetupOpen} 
            editPaydayConfig={editPaydayConfig}
            setEditPaydayConfig={setEditPaydayConfig}
            clearPaydayConfig={clearPaydayConfig}
            savePaydayConfig={savePaydayConfig}
            formatDisplayDate={formatDisplayDate}
            signatureColor={signatureColor}
            isDarkMode={isDarkMode}
            isDemoMode={isDemoMode}
          />
        )}
        
        {selectedEntry && !selectedAccount && (
          <EditEntryDrawer 
            selectedEntry={selectedEntry} 
            setSelectedEntry={setSelectedEntry}
            isEditingEntry={isEditingEntry}
            setIsEditingEntry={setIsEditingEntry}
            editEntryData={editEntryData}
            setEditEntryData={setEditEntryData}
            closeEntryDrawer={closeEntryDrawer}
            handleSaveEntryEdit={handleSaveEntryEdit}
            openGlobalAction={openGlobalAction}
            formatDisplayDate={formatDisplayDate}
            accounts={accounts}
            signatureColor={signatureColor}
            isDarkMode={isDarkMode}
            isDemoMode={isDemoMode}
          />
        )}
        
        {paymentModalConfig.isOpen && (
          <PaymentModal 
            paymentModalConfig={paymentModalConfig} 
            setPaymentModalConfig={setPaymentModalConfig}
            confirmPaymentRoute={confirmPaymentRoute}
            bills={bills}
            accounts={accounts}
            signatureColor={signatureColor}
            isDarkMode={isDarkMode}
          />
        )}

        <InstallmentPromptModal
          isOpen={installmentPromptConfig.isOpen}
          onClose={() => setInstallmentPromptConfig({ isOpen: false, billId: null, nextDate: "", amountToPay: 0, nextAmountDue: "", accountId: "" })}
          installmentPromptConfig={installmentPromptConfig}
          setInstallmentPromptConfig={setInstallmentPromptConfig}
          handleSaveNextInstallmentDate={handleSaveNextInstallmentDate}
          formatDisplayDate={formatDisplayDate}
          signatureColor={signatureColor}
          currencySymbol={currencySymbol}
          isDarkMode={isDarkMode}
          isDemoMode={isDemoMode}
        />

        {isSettingsOpen && (
          <Settings 
            userName={userNameDisplay} 
            user={user} 
            isDarkMode={isDarkMode} 
            setIsDarkMode={handleManualThemeChange} 
            setIsSettingsOpen={(val) => {
              setIsSettingsOpen(val);
              if (!val) setInitialSettingsView("main");
            }} 
            initialSettingsView={initialSettingsView}
            handleRolloverMonth={handleRolloverMonth} 
            handleFactoryReset={handleFactoryReset} 
            resetConfirm={resetConfirm} 
            setResetConfirm={setResetConfirm} 
            isResetting={isResetting}
            resetProgress={resetProgress}
            resetStatusText={resetStatusText}
            isDemoMode={isDemoMode} 
            openGlobalAction={openGlobalAction} 
            signatureColor={signatureColor} 
            setSignatureColor={setSignatureColor} 
            handleUpdateDisplayName={handleUpdateDisplayName} 
            isEntrepreneurMode={isEntrepreneurMode} 
            setIsEntrepreneurMode={setIsEntrepreneurMode} 
            handleExportData={handleExportData} 
            triggerVictory={triggerVictory} 
          />
        )}

        {/* === BIOMETRIC ENROLLMENT MODAL (HANDED OFF FROM LOGIN) === */}
        {!isDemoMode && showBiometricEnrollModal && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
            <div className={`w-full max-w-sm p-6 rounded-[2.2rem] shadow-2xl transition-colors ${isDarkMode ? "bg-[#1E293B] border border-slate-700" : "bg-white"}`}>
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 bg-blue-500/10 rounded-2xl flex items-center justify-center mb-4" style={{ color: signatureColor }}>
                  <ShieldCheck size={28} className="stroke-[2.5]" />
                </div>
                <h3 className={`text-xl font-black uppercase tracking-tight mb-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>Secure Your Vault</h3>
                <p className={`text-xs font-bold leading-relaxed mb-6 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  Activate biometric verification so you can unlock Ledger Planner with Face ID or Touch ID on future visits.
                </p>

                <div className="flex gap-3 w-full">
                  <button
                    type="button"
                    onClick={handleSkipBiometrics}
                    className={`flex-1 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all active:scale-95 ${isDarkMode ? "bg-slate-800 text-slate-300 hover:bg-slate-700" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={handleEnrollBiometrics}
                    className="flex-1 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest text-white shadow-lg transition-all active:scale-95 shadow-blue-500/20"
                    style={{ backgroundColor: signatureColor }}
                  >
                    Enable Touch
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === DEMO "AHA! MOMENT" CONVERSION MODAL === */}
        {isDemoMode && isDemoNudgeOpen && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center px-4">
            <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setIsDemoNudgeOpen(false)}></div>
            <div className={`relative w-full max-w-sm p-6 rounded-[2rem] shadow-2xl animate-slide-up ${isDarkMode ? "bg-[#1E293B] border border-slate-700" : "bg-white border border-slate-100"}`}>
              <div className="flex flex-col items-center text-center">
                <div className={`w-16 h-16 rounded-full flex items-center justify-center p-0.5 border mb-4 shrink-0 ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
                </div>
                <span className="px-3 py-1 rounded-full bg-orange-500/15 text-[#F97316] text-[10px] font-black uppercase tracking-widest mb-2">
                  Live Demo Preview
                </span>
                <h3 className={`text-lg font-black uppercase tracking-widest mb-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>
                  Like What You See?
                </h3>
                <p className={`text-sm font-bold leading-relaxed mb-6 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>
                  You’re exploring Aaron’s live demo vault. Lock in your own private, zero-bank-sync financial command center in under 60 seconds.
                </p>
                <div className="flex flex-col gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={handleGoToPricing}
                    className="w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest text-white bg-[#F97316] hover:bg-orange-500 shadow-[0_8px_20px_rgba(249,115,22,0.35)] flex items-center justify-center gap-2 transition-transform active:scale-95"
                  >
                    Start 14-Day Free Trial <ArrowRight size={15} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDemoNudgeOpen(false)}
                    className={`w-full py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-colors ${isDarkMode ? "bg-slate-800 text-slate-300 hover:bg-slate-700" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
                  >
                    Keep Exploring Demo
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {globalActionConfig.isOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center px-4">
            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={closeGlobalAction}></div>
            <div className={`relative w-full max-w-sm p-6 rounded-[2rem] shadow-2xl animate-slide-up ${isDarkMode ? "bg-[#1E293B] border border-slate-700" : "bg-white border border-slate-100"}`}>
              <div className="flex flex-col items-center text-center">
                <div className={`w-16 h-16 rounded-full flex items-center justify-center p-0.5 border mb-4 shrink-0 ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
                </div>
                <h3 className={`text-lg font-black uppercase tracking-widest mb-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>{globalActionConfig.title}</h3>
                <p className={`text-sm font-bold leading-relaxed mb-6 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{globalActionConfig.message}</p>
                <div className="flex gap-3 w-full">
                  {!globalActionConfig.isAlertOnly && (
                    <button onClick={closeGlobalAction} className={`flex-1 py-3.5 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-colors ${isDarkMode ? "bg-slate-800 text-slate-300 hover:bg-slate-700" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>Cancel</button>
                  )}
                  <button onClick={executeGlobalAction} className={`flex-1 py-3.5 rounded-2xl font-black text-[10px] uppercase tracking-widest text-white shadow-lg transition-transform active:scale-95 ${globalActionConfig.isDestructive ? "bg-red-500 shadow-[0_8px_16px_rgba(239,68,68,0.3)]" : "bg-[#1877F2] shadow-[0_8px_16px_rgba(24,119,242,0.3)]"}`} style={{ backgroundColor: !globalActionConfig.isDestructive ? signatureColor : undefined }}>{globalActionConfig.confirmText}</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showConfetti && (
          <div className="fixed inset-0 z-[200] pointer-events-none flex items-center justify-center overflow-hidden" style={{ perspective: "1000px" }}>
            {confettiPieces.map((piece) => (
              <div 
                key={piece.id} 
                className="absolute animate-[confettiFall_ease-out_forwards]" 
                style={{ 
                  backgroundColor: piece.backgroundColor, 
                  left: "50%", top: "60%",
                  width: piece.width, height: piece.height,
                  borderRadius: piece.borderRadius,
                  transformStyle: "preserve-3d",
                  animationDuration: piece.animationDuration,
                  animationDelay: piece.animationDelay,
                  animationTimingFunction: "cubic-bezier(0.25, 0.46, 0.45, 0.94)", 
                  "--peak-x": piece.peakX, 
                  "--peak-y": piece.peakY, 
                  "--end-x": piece.endX, 
                  "--end-y": piece.endY, 
                  "--tz": piece.tz, 
                  "--rx": piece.rx, 
                  "--ry": piece.ry, 
                  "--rz": piece.rz, 
                  "--scale": piece.scale
                }} 
              />
            ))}
            <style>{"@keyframes confettiFall { 0% { transform: translate3d(-50%, -50%, 0) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(0); opacity: 1; } 15% { transform: translate3d(calc(-50% + var(--peak-x)), calc(-50% + var(--peak-y)), var(--tz)) rotateX(calc(var(--rx) * 0.15)) rotateY(calc(var(--ry) * 0.15)) rotateZ(calc(var(--rz) * 0.15)) scale(var(--scale)); opacity: 1; } 80% { opacity: 1; } 100% { transform: translate3d(calc(-50% + var(--end-x)), calc(-50% + var(--end-y)), var(--tz)) rotateX(var(--rx)) rotateY(var(--ry)) rotateZ(var(--rz)) scale(var(--scale)); opacity: 0; } }"}</style>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AppWrapper() {
  return (
    <LedgerProvider>
      <LedgerApp />
    </LedgerProvider>
  );
}
