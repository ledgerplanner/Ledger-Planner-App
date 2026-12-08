import React, { useState } from 'react';
import { X, ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { collection, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase';
import { useLedger } from '../../context/LedgerContext';

const evaluateSafeExpression = (expr) => {
  const normalized = String(expr || "").replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  if (!normalized || !/^[0-9+\-*/.]+$/.test(normalized)) return null;

  const tokens = normalized.match(/(\d+\.?\d*|\.\d+|[+\-*/])/g);
  if (!tokens || tokens.join("") !== normalized) return null;

  const values = [];
  const ops = [];

  const precedence = (op) => (op === "+" || op === "-" ? 1 : 2);
  const applyOp = () => {
    const op = ops.pop();
    const b = values.pop();
    const a = values.pop();
    if (a === undefined || b === undefined) throw new Error("Invalid expression");
    if (op === "+") values.push(a + b);
    else if (op === "-") values.push(a - b);
    else if (op === "*") values.push(a * b);
    else if (op === "/") {
      if (b === 0) throw new Error("Division by zero");
      values.push(a / b);
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^[+\-*/]$/.test(token)) {
      if (i === 0 && token === "-") {
        values.push(0);
        ops.push("-");
        continue;
      }
      if (i === 0 || /^[+\-*/]$/.test(tokens[i - 1])) return null;
      while (ops.length && precedence(ops[ops.length - 1]) >= precedence(token)) {
        applyOp();
      }
      ops.push(token);
    } else {
      const num = parseFloat(token);
      if (isNaN(num)) return null;
      values.push(num);
    }
  }

  while (ops.length) {
    applyOp();
  }

  if (values.length !== 1 || !isFinite(values[0])) return null;
  return Math.round(values[0] * 100) / 100;
};

export default function TransferEngine({
  isTransferOpen,
  setIsTransferOpen,
  isCashOutOpen,
  setIsCashOutOpen,
  cashOutGoal,
  setCashOutGoal,
  triggerHaptic,
  triggerVictory
}) {
  const {
    user,
    isDemoMode,
    accounts = [],
    setAccounts,
    transactions = [],
    setTransactions,
    isDarkMode,
    signatureColor = "#1877F2",
    currencySymbol = "$"
  } = useLedger();

  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmount, setTransferAmount] = useState("0");

  const [cashOutAmount, setCashOutAmount] = useState("0");
  const [cashOutToAccount, setCashOutToAccount] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const closeButtonClass = `p-2 rounded-full transition-colors ${isDarkMode ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"}`;

  // === SAFE TRANSFER NUMPAD LOGIC ===
  const handleTransferNumpad = (btn) => {
    if (triggerHaptic) triggerHaptic(15);
    if (transferAmount === "Error") {
      setTransferAmount(btn === "=" ? "0" : btn === "." ? "0." : btn);
      return;
    }

    if (btn === "=") {
      try {
        const result = evaluateSafeExpression(transferAmount);
        if (result !== null) {
          setTransferAmount(String(result));
        } else {
          setTransferAmount("Error");
          setTimeout(() => setTransferAmount("0"), 1000);
        }
      } catch (e) {
        setTransferAmount("Error");
        setTimeout(() => setTransferAmount("0"), 1000);
      }
      return;
    }

    const isOperator = ["+", "-", "×", "÷"].includes(btn);
    const lastChar = transferAmount.slice(-1);

    if (isOperator) {
      if (["+", "-", "×", "÷"].includes(lastChar)) {
        setTransferAmount(transferAmount.slice(0, -1) + btn);
      } else {
        setTransferAmount(transferAmount + btn);
      }
      return;
    }

    if (btn === ".") {
      const currentSegment = transferAmount.split(/[+\-×÷]/).pop() || "";
      if (currentSegment.includes(".")) return;
      if (currentSegment === "") {
        setTransferAmount(transferAmount + "0.");
        return;
      }
    }

    if (transferAmount === "0" && btn !== ".") {
      setTransferAmount(btn);
    } else {
      setTransferAmount(transferAmount + btn);
    }
  };

  const getResolvedTransferAmount = () => {
    try {
      const evaluated = evaluateSafeExpression(transferAmount);
      if (evaluated !== null) return evaluated;
    } catch (e) {
      return NaN;
    }
    return parseFloat(transferAmount);
  };

  const executeTransfer = async () => {
    if (isSubmitting) return;
    const amt = getResolvedTransferAmount();
    if (isNaN(amt) || amt <= 0 || !transferFrom || !transferTo || transferFrom === transferTo) return;
    if (!isDemoMode && !user?.uid) return;

    const fromAcc = accounts.find((a) => a.id === transferFrom);
    const toAcc = accounts.find((a) => a.id === transferTo);
    if (!fromAcc || !toAcc) return;

    setIsSubmitting(true);
    try {
      const currentTime = new Date();
      const autoTimeStamp = `${currentTime.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${currentTime.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
      const sentName = `${fromAcc.name} → ${toAcc.name} (Sent)`;
      const receivedName = `${fromAcc.name} → ${toAcc.name} (Received)`;

      const oldToBalance = Number(toAcc.balance) || 0;
      const newToBalance = oldToBalance + amt;
      const isGoalCompleted = toAcc.isGoal && oldToBalance < (Number(toAcc.targetAmount) || 0) && newToBalance >= (Number(toAcc.targetAmount) || 0);

      if (isDemoMode) {
        setAccounts((prev) =>
          prev.map((a) => {
            if (a.id === fromAcc.id) return { ...a, balance: (Number(a.balance) || 0) - amt };
            if (a.id === toAcc.id) return { ...a, balance: (Number(a.balance) || 0) + amt };
            return a;
          })
        );
        const ts = Date.now();
        setTransactions([
          { id: `tx_demo_${ts}_1`, name: sentName, icon: "🔀", amount: amt, date: autoTimeStamp, type: "Expense", category: "Transfers (Venmo/Zelle)", accountId: fromAcc.id },
          { id: `tx_demo_${ts}_2`, name: receivedName, icon: "🔀", amount: amt, date: autoTimeStamp, type: "Income", category: "Transfers (Venmo/Zelle)", accountId: toAcc.id },
          ...transactions
        ]);
      } else {
        await updateDoc(doc(db, "users", user.uid, "accounts", fromAcc.id), { balance: (Number(fromAcc.balance) || 0) - amt });
        await updateDoc(doc(db, "users", user.uid, "accounts", toAcc.id), { balance: (Number(toAcc.balance) || 0) + amt });
        await addDoc(collection(db, "users", user.uid, "transactions"), { name: sentName, icon: "🔀", amount: amt, date: autoTimeStamp, type: "Expense", category: "Transfers (Venmo/Zelle)", accountId: fromAcc.id, createdAt: serverTimestamp() });
        await addDoc(collection(db, "users", user.uid, "transactions"), { name: receivedName, icon: "🔀", amount: amt, date: autoTimeStamp, type: "Income", category: "Transfers (Venmo/Zelle)", accountId: toAcc.id, createdAt: serverTimestamp() });
      }

      if (isGoalCompleted || toAcc.isGoal) {
        if (triggerVictory) triggerVictory();
      } else if (triggerHaptic) {
        triggerHaptic(50);
      }

      setIsTransferOpen(false);
      setTransferAmount("0");
      setTransferFrom("");
      setTransferTo("");
    } catch (error) {
      console.error("Transfer failed:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // === SAFE CASH OUT NUMPAD LOGIC ===
  const handleCashOutNumpad = (btn) => {
    if (triggerHaptic) triggerHaptic(15);
    if (!cashOutGoal) return;
    const maxBalance = Number(cashOutGoal.balance) || 0;

    if (btn === "CLR") {
      setCashOutAmount("0");
      return;
    }

    if (btn === ".") {
      if (cashOutAmount.includes(".")) return;
      const nextVal = cashOutAmount + ".";
      if (parseFloat(nextVal) <= maxBalance) {
        setCashOutAmount(nextVal);
      }
      return;
    }

    const nextVal = cashOutAmount === "0" ? btn : cashOutAmount + btn;
    const parts = nextVal.split(".");
    if (parts[1] && parts[1].length > 2) return;

    if (parseFloat(nextVal) <= maxBalance) {
      setCashOutAmount(nextVal);
    }
  };

  const handleCashOutGoalSubmit = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    const amt = parseFloat(cashOutAmount);
    const goalBal = Number(cashOutGoal?.balance) || 0;
    if (isNaN(amt) || amt <= 0 || !cashOutGoal || !cashOutToAccount || amt > goalBal) return;
    if (!isDemoMode && !user?.uid) return;

    const destAcc = accounts.find((a) => a.id === cashOutToAccount);
    if (!destAcc) return;

    setIsSubmitting(true);
    try {
      const currentTime = new Date();
      const autoTimeStamp = `${currentTime.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${currentTime.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
      const txName = `Cash Out: ${cashOutGoal.name} → ${destAcc.name}`;

      if (isDemoMode) {
        setAccounts((prev) =>
          prev.map((a) => {
            if (a.id === cashOutGoal.id) return { ...a, balance: Math.max(0, (Number(a.balance) || 0) - amt) };
            if (a.id === destAcc.id) return { ...a, balance: (Number(a.balance) || 0) + amt };
            return a;
          })
        );
        setTransactions([
          { id: `tx_demo_co_${Date.now()}`, name: txName, icon: cashOutGoal.icon || "🎯", amount: amt, date: autoTimeStamp, type: "Income", category: "Transfers (Venmo/Zelle)", accountId: destAcc.id, isCashOut: true },
          ...transactions
        ]);
      } else {
        await updateDoc(doc(db, "users", user.uid, "accounts", cashOutGoal.id), { balance: Math.max(0, goalBal - amt) });
        await updateDoc(doc(db, "users", user.uid, "accounts", destAcc.id), { balance: (Number(destAcc.balance) || 0) + amt });
        await addDoc(collection(db, "users", user.uid, "transactions"), { name: txName, icon: cashOutGoal.icon || "🎯", amount: amt, date: autoTimeStamp, type: "Income", category: "Transfers (Venmo/Zelle)", accountId: destAcc.id, createdAt: serverTimestamp(), isCashOut: true });
      }

      if (triggerVictory) triggerVictory();

      setIsCashOutOpen(false);
      setCashOutGoal(null);
      setCashOutAmount("0");
      setCashOutToAccount("");
    } catch (error) {
      console.error("Cash out failed:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resolvedTransferAmt = getResolvedTransferAmount();
  const isTransferDisabled =
    isSubmitting ||
    isNaN(resolvedTransferAmt) ||
    resolvedTransferAmt <= 0 ||
    !transferFrom ||
    !transferTo ||
    transferFrom === transferTo;

  const cashOutParsedAmt = parseFloat(cashOutAmount);
  const cashOutMaxBal = Number(cashOutGoal?.balance) || 0;
  const isCashOutDisabled =
    isSubmitting ||
    isNaN(cashOutParsedAmt) ||
    cashOutParsedAmt <= 0 ||
    cashOutParsedAmt > cashOutMaxBal ||
    !cashOutToAccount;

  return (
    <>
      {/* INTERNAL TRANSFERS CARD VIEW */}
      {isTransferOpen && (
        <div className="fixed inset-0 z-[120] flex items-end lg:items-center lg:justify-center">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => !isSubmitting && setIsTransferOpen(false)}></div>
          <div className={`w-full lg:max-w-md rounded-t-[2.5rem] lg:rounded-[2.5rem] shadow-2xl animate-slide-up relative z-[130] flex flex-col overflow-hidden transition-all ${isDarkMode ? "bg-[#1E293B] border border-slate-800" : "bg-white border border-slate-100"}`}>
            <div className={`p-6 border-b flex justify-between items-center shrink-0 ${isDarkMode ? "border-slate-800" : "border-slate-100"}`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center p-0.5 border shrink-0 ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
                </div>
                <h3 className={`font-black uppercase tracking-widest flex items-center gap-2 ${isDarkMode ? "text-white" : "text-slate-900"}`}>Internal Transfer</h3>
              </div>
              <button type="button" onClick={() => !isSubmitting && setIsTransferOpen(false)} className={closeButtonClass}><X size={18} /></button>
            </div>

            <div className="p-6 flex flex-col flex-1">
              <div className="grid grid-cols-2 gap-3 mb-4 items-center relative">
                <div className={`p-3.5 rounded-2xl border text-center flex flex-col items-center justify-center min-h-[82px] transition-colors relative ${isDarkMode ? "bg-slate-800/60 border-slate-700/50" : "bg-slate-50 border-slate-100 shadow-inner"}`}>
                  <span className="text-[9px] font-black text-slate-400 tracking-widest uppercase mb-1">Source</span>
                  <span className="text-xl leading-none mb-1">{accounts.find((a) => a.id === transferFrom)?.icon || "🏦"}</span>
                  <span className={`text-xs font-black truncate max-w-full leading-tight uppercase tracking-wider ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>{accounts.find((a) => a.id === transferFrom)?.name || "Select Account..."}</span>
                  <span className="text-[10px] font-extrabold text-[#10B981] mt-0.5">{currencySymbol}{(Number(accounts.find((a) => a.id === transferFrom)?.balance) || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                  <select
                    value={transferFrom}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setTransferFrom(nextFrom);
                      if (nextFrom && nextFrom === transferTo) setTransferTo("");
                    }}
                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer z-20"
                  >
                    <option value="">Select Account...</option>
                    {accounts.filter((a) => !a.isArchived).map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border flex items-center justify-center z-10 shadow-md transform bg-white text-slate-500 border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400">
                  <ArrowRightLeft size={14} className="animate-[spin_4s_linear_infinite]" />
                </div>

                <div className={`p-3.5 rounded-2xl border text-center flex flex-col items-center justify-center min-h-[82px] transition-colors relative ${isDarkMode ? "bg-slate-800/60 border-slate-700/50" : "bg-slate-50 border-slate-100 shadow-inner"}`}>
                  <span className="text-[9px] font-black text-slate-400 tracking-widest uppercase mb-1">Destination</span>
                  <span className="text-xl leading-none mb-1">{accounts.find((a) => a.id === transferTo)?.icon || "🏦"}</span>
                  <span className={`text-xs font-black truncate max-w-full leading-tight uppercase tracking-wider ${isDarkMode ? "text-slate-300" : "text-slate-700"}`}>{accounts.find((a) => a.id === transferTo)?.name || "Select Account..."}</span>
                  <span className="text-[10px] font-extrabold text-[#10B981] mt-0.5">{currencySymbol}{(Number(accounts.find((a) => a.id === transferTo)?.balance) || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
                  <select
                    value={transferTo}
                    onChange={(e) => setTransferTo(e.target.value)}
                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer z-20"
                  >
                    <option value="">Select Account...</option>
                    {accounts
                      .filter((a) => !a.isArchived && a.id !== transferFrom)
                      .map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="text-center relative flex justify-center items-center mb-4 min-h-[70px] border border-dashed rounded-2xl dark:border-slate-800 border-slate-200/80 px-4 bg-slate-50/20 dark:bg-slate-900/10">
                <span className="text-5xl font-black tracking-tighter drop-shadow-sm text-[#10B981]">
                  {transferAmount === "Error" ? "Error" : `${currencySymbol}${transferAmount}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (triggerHaptic) triggerHaptic(15);
                    setTransferAmount(transferAmount === "Error" ? "0" : transferAmount.slice(0, -1) || "0");
                  }}
                  className="absolute right-4 p-3 rounded-full text-2xl active:scale-90 transition-all text-slate-400 hover:text-red-500"
                >
                  ⌫
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "-", ".", "0", "=", "+"].map((btn) => (
                  <button
                    type="button"
                    key={btn}
                    onClick={() => handleTransferNumpad(btn)}
                    className={`w-full h-12 rounded-xl text-xl font-bold flex items-center justify-center transition-all border active:scale-95 touch-manipulation ${isDarkMode ? "bg-slate-800/40 border-slate-700/50 text-slate-200 hover:bg-slate-700/40" : "bg-slate-100 border-slate-200/60 text-slate-800 hover:bg-slate-200/50"}`}
                  >
                    {btn}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={executeTransfer}
                disabled={isTransferDisabled}
                className={`w-full mt-4 h-14 shrink-0 rounded-2xl font-black uppercase tracking-widest text-xs text-white transition-all active:scale-95 flex items-center justify-center gap-2 ${isTransferDisabled ? "bg-slate-300 dark:bg-slate-700 opacity-50 cursor-not-allowed shadow-none" : "bg-[#10B981] shadow-[0_8px_20px_rgba(16,185,129,0.35)]"}`}
              >
                {isSubmitting ? "Transferring..." : "Execute Transfer"} <ArrowRightLeft size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DISBURSE GOAL FUNDS CASH OUT DRAWER VIEW */}
      {isCashOutOpen && cashOutGoal && (
        <div className="fixed inset-0 z-[120] flex items-end lg:items-center lg:justify-center">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => { if (!isSubmitting) { setIsCashOutOpen(false); setCashOutGoal(null); } }}></div>
          <div className={`w-full lg:max-w-md rounded-t-[2.5rem] lg:rounded-[2.5rem] shadow-2xl animate-slide-up relative z-[130] flex flex-col overflow-hidden transition-all ${isDarkMode ? "bg-[#1E293B] border border-slate-800" : "bg-white border border-slate-100"}`}>
            <div className={`p-6 border-b flex justify-between items-center shrink-0 ${isDarkMode ? "border-slate-800" : "border-slate-100"}`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center p-0.5 border shrink-0 ${isDarkMode ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <img src="/login-logo.png" alt="Ledger Planner" className="w-full h-full object-cover rounded-full" />
                </div>
                <h3 className={`font-black uppercase tracking-widest ${isDarkMode ? "text-white" : "text-slate-900"}`}>Cash Out: {cashOutGoal.name}</h3>
              </div>
              <button type="button" onClick={() => { if (!isSubmitting) { setIsCashOutOpen(false); setCashOutGoal(null); } }} className={closeButtonClass}><X size={18} /></button>
            </div>

            <div className="p-6 flex flex-col flex-1">
              <div className="relative mb-4">
                <label className={`absolute left-4 top-2 text-[9px] font-black uppercase tracking-widest z-10 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>CASH OUT TO WHICH ACCOUNT?</label>
                <select
                  value={cashOutToAccount}
                  onChange={(e) => setCashOutToAccount(e.target.value)}
                  className={`w-full pt-6 pb-2 px-5 rounded-2xl border font-bold text-sm appearance-none transition-colors outline-none focus:border-slate-400 dark:focus:border-slate-500 bg-transparent relative z-10 ${isDarkMode ? "border-slate-700 text-white" : "border-slate-200 text-slate-900"}`}
                >
                  <option value="" disabled>Select Account...</option>
                  {accounts
                    .filter((a) => !a.isGoal && !a.isArchived && (a.type === "Checking" || a.type === "Savings" || a.type === "Cash"))
                    .map((a) => (
                      <option key={a.id} value={a.id} className={isDarkMode ? "bg-[#1E293B]" : "bg-white"}>
                        {a.name} ({currencySymbol}{(Number(a.balance) || 0).toLocaleString("en-US", { minimumFractionDigits: 2 })})
                      </option>
                    ))}
                </select>
              </div>

              <div className="text-center relative flex justify-center items-center mb-4 min-h-[64px] border border-dashed rounded-2xl dark:border-slate-800 border-slate-200/80 px-4 bg-slate-50/20 dark:bg-slate-900/10">
                <span className="text-4xl font-black tracking-tighter text-[#10B981]">{currencySymbol}{cashOutAmount}</span>
                <div className="absolute right-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (triggerHaptic) triggerHaptic(20);
                      setCashOutAmount(String(cashOutMaxBal.toFixed(2)));
                    }}
                    className="px-2 py-1 rounded-md text-[9px] font-black uppercase tracking-wider border border-transparent"
                    style={{ backgroundColor: `${signatureColor}1A`, color: signatureColor }}
                  >
                    MAX
                  </button>
                  <button type="button" onClick={() => handleCashOutNumpad("CLR")} className="p-2 rounded-full text-sm text-slate-400 hover:text-red-500">⌫</button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0"].map((num) => (
                  <button
                    type="button"
                    key={num}
                    onClick={() => handleCashOutNumpad(num)}
                    className={`h-11 rounded-xl text-lg font-bold flex items-center justify-center transition-all border active:scale-95 ${isDarkMode ? "bg-slate-800/40 border-slate-700/50 text-slate-200 hover:bg-slate-700" : "bg-slate-100 border-slate-200/60 text-slate-800 hover:bg-slate-200"}`}
                  >
                    {num}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCashOutGoalSubmit}
                disabled={isCashOutDisabled}
                className={`w-full mt-4 h-14 shrink-0 rounded-2xl font-black uppercase tracking-widest text-xs text-white shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 ${isCashOutDisabled ? "bg-slate-300 dark:bg-slate-700 opacity-40 shadow-none cursor-not-allowed" : "bg-[#10B981] shadow-[0_8px_20px_rgba(16,185,129,0.35)]"}`}
              >
                {isSubmitting ? "Disbursing..." : "Disburse Funds"} <CheckCircle2 size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
