// src/demoData.js

// EVERGREEN DATE ENGINE: Anchors every payday, bill, and transaction relative to today's live clock
const now = new Date();
const currentYear = now.getFullYear();
const currentMonth = now.getMonth();

// Returns a clean local Date object shifted by +/- N days from today (handles month/year rollovers safely)
const getRelativeDate = (offsetDays = 0) => {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
};

// Formats a Date object as YYYY-MM-DD
const toIsoDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

// Formats a Date object as YYYY-MM-DDT12:00:00 to prevent UTC timezone shifts
const toIsoMidday = (dateObj) => {
  return `${toIsoDate(dateObj)}T12:00:00`;
};

// Formats a Date object as "MMM D" (e.g., "Dec 7")
const toDisplayDate = (dateObj) => {
  return dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

// Helpers for fixed historical months (0-indexed)
const formatFixedIso = (year, monthIdx, day) => {
  return toIsoDate(new Date(year, monthIdx, day));
};

const formatFixedIsoMidday = (year, monthIdx, day) => {
  return toIsoMidday(new Date(year, monthIdx, day));
};

const formatFixedDisplayDate = (year, monthIdx, day) => {
  return toDisplayDate(new Date(year, monthIdx, day));
};

// ==========================================
// 1. ACCOUNTS & SAVINGS GOALS (REALISTIC COLUMBUS ARCHETYPE)
// ==========================================
export const demoAccounts = [
  { id: "acc1", name: "Huntington Checking", type: "Checking", balance: 2450.50, icon: "🏦" },
  { id: "acc2", name: "Cash Reserve", type: "Cash", balance: 400.00, icon: "💵" },
  { id: "acc3", name: "Emergency High-Yield Savings", type: "Savings", balance: 4850.00, isGoal: true, icon: "📈" },
  { id: "acc4", name: "Chase Freedom Unlimited", type: "Credit", balance: -312.40, icon: "💳" },
  { id: "acc5", name: "Fidelity 401(k)", type: "Investment", balance: 18400.00, isGoal: true, icon: "🌴" },
  { id: "acc6", name: "2019 Cadillac XTS", type: "Goal", balance: 6800.00, targetAmount: 14500.00, isGoal: true, icon: "🚘" }
];

// ==========================================
// 2. EVERGREEN 4-WEEK PAYDAY CONFIGURATION (ALWAYS STARTS 4 DAYS FROM TODAY)
// ==========================================
const payday1Date = getRelativeDate(4);
const payday2Date = getRelativeDate(11);
const payday3Date = getRelativeDate(18);
const payday4Date = getRelativeDate(25);

export const demoPaydayConfig = {
  frequency: "Weekly",
  "Payday 1": { date: toIsoDate(payday1Date), income: "850" },
  "Payday 2": { date: toIsoDate(payday2Date), income: "850" },
  "Payday 3": { date: toIsoDate(payday3Date), income: "850" },
  "Payday 4": { date: toIsoDate(payday4Date), income: "850" },
  "Payday 5": { date: "", income: "" }
};

// ==========================================
// 3. EVERGREEN BILLS & PLANS (6 PAID / 1 OVERDUE / 6 UPCOMING)
// ==========================================
const paidDate1 = getRelativeDate(-11);
const paidDate2 = getRelativeDate(-9);
const paidDate3 = getRelativeDate(-7);
const paidDate4 = getRelativeDate(-5);
const paidDate5 = getRelativeDate(-3);
const paidDate6 = getRelativeDate(-1);

const overdueDate1 = getRelativeDate(-2);  // Always 1 Past Due Bill (2 days ago)
const upcomingDate1 = getRelativeDate(1);  // Always Due Tomorrow (triggers live reminder & AI spotlight)
const upcomingDate2 = getRelativeDate(5);  // Routed to Payday 1
const upcomingDate3 = getRelativeDate(8);  // Routed to Payday 1
const upcomingDate4 = getRelativeDate(12); // Routed to Payday 2
const upcomingDate5 = getRelativeDate(15); // Routed to Payday 2
const upcomingDate6 = getRelativeDate(19); // Routed to Payday 3

const activeRollingBills = [
  // --- RECENTLY SETTLED BILLS (6 PAID IN THE PAST 11 DAYS) ---
  {
    id: "b1",
    name: "Short North Apartment Rent",
    amount: 1150.00,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(paidDate1),
    date: paidDate1.getDate(),
    fullDate: toDisplayDate(paidDate1),
    icon: "🏠",
    category: "Rent / Mortgage",
    hasReminder: false,
    paidAmount: 1150.00,
    linkedTxId: "tx_demo_rent",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate1)
  },
  {
    id: "b2",
    name: "City of Columbus Water & Sewer",
    amount: 58.20,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(paidDate2),
    date: paidDate2.getDate(),
    fullDate: toDisplayDate(paidDate2),
    icon: "💧",
    category: "Water / Trash",
    hasReminder: false,
    paidAmount: 58.20,
    linkedTxId: "tx_demo_water",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate2)
  },
  {
    id: "b3",
    name: "Spectrum Internet",
    amount: 79.99,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(paidDate3),
    date: paidDate3.getDate(),
    fullDate: toDisplayDate(paidDate3),
    icon: "📶",
    category: "Internet / Wi-Fi",
    hasReminder: false,
    paidAmount: 79.99,
    linkedTxId: "tx_demo_spectrum",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate3)
  },
  {
    id: "b4",
    name: "Progressive Auto Insurance",
    amount: 115.00,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 2",
    rawDate: toIsoDate(paidDate4),
    date: paidDate4.getDate(),
    fullDate: toDisplayDate(paidDate4),
    icon: "🚗",
    category: "Auto Loan / Maintenance",
    hasReminder: false,
    paidAmount: 115.00,
    linkedTxId: "tx_demo_prog",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate4)
  },
  {
    id: "b5",
    name: "Planet Fitness (Grandview)",
    amount: 24.99,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 2",
    rawDate: toIsoDate(paidDate5),
    date: paidDate5.getDate(),
    fullDate: toDisplayDate(paidDate5),
    icon: "🏋️",
    category: "Health & Fitness",
    hasReminder: false,
    paidAmount: 24.99,
    linkedTxId: "tx_demo_pf",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate5)
  },
  {
    id: "b6",
    name: "Spotify Duo",
    amount: 16.99,
    isPaid: true,
    isOverdue: false,
    payday: "Payday 2",
    rawDate: toIsoDate(paidDate6),
    date: paidDate6.getDate(),
    fullDate: toDisplayDate(paidDate6),
    icon: "🎧",
    isRecurring: true,
    category: "Streaming (Netflix/Hulu)",
    hasReminder: false,
    paidAmount: 16.99,
    linkedTxId: "tx_demo_stream",
    paidFromAccountId: "acc1",
    settledDate: toDisplayDate(paidDate6)
  },

  // --- SINGLE GUARANTEED PAST DUE BILL (ALWAYS 1 OVERDUE) ---
  {
    id: "b13",
    name: "Netflix Premium",
    amount: 22.99,
    isPaid: false,
    isOverdue: true,
    payday: "Due Now",
    rawDate: toIsoDate(overdueDate1),
    date: overdueDate1.getDate(),
    fullDate: toDisplayDate(overdueDate1),
    icon: "🍿",
    isRecurring: true,
    category: "Streaming (Netflix/Hulu)",
    hasReminder: true,
    reminderDays: 1
  },

  // --- UPCOMING UNPAID BILLS (WITH 1 DUE TOMORROW) ---
  {
    id: "b7",
    name: "AEP Ohio (Electric)",
    amount: 124.50,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(upcomingDate1),
    date: upcomingDate1.getDate(),
    fullDate: toDisplayDate(upcomingDate1),
    icon: "⚡",
    category: "Electric / Gas",
    hasReminder: true,
    reminderDays: 1
  },
  {
    id: "b8",
    name: "Columbia Gas of Ohio",
    amount: 64.20,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(upcomingDate2),
    date: upcomingDate2.getDate(),
    fullDate: toDisplayDate(upcomingDate2),
    icon: "🔥",
    category: "Electric / Gas",
    hasReminder: true,
    reminderDays: 2
  },
  {
    id: "b9",
    name: "Auto Loan",
    amount: 285.00,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 1",
    rawDate: toIsoDate(upcomingDate3),
    date: upcomingDate3.getDate(),
    fullDate: toDisplayDate(upcomingDate3),
    icon: "🚘",
    isInstallment: true,
    paidAmount: 5700.00,
    totalAmount: 14250.00,
    category: "Auto Loan / Maintenance",
    hasReminder: true,
    reminderDays: 2
  },
  {
    id: "b10",
    name: "Verizon Wireless",
    amount: 85.00,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 2",
    rawDate: toIsoDate(upcomingDate4),
    date: upcomingDate4.getDate(),
    fullDate: toDisplayDate(upcomingDate4),
    icon: "📱",
    category: "Phone / Mobile",
    hasReminder: false
  },
  {
    id: "b11",
    name: "Student Loan (FedLoan)",
    amount: 145.00,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 2",
    rawDate: toIsoDate(upcomingDate5),
    date: upcomingDate5.getDate(),
    fullDate: toDisplayDate(upcomingDate5),
    icon: "🎓",
    isInstallment: true,
    paidAmount: 3190.00,
    totalAmount: 11600.00,
    category: "Debt Payoff",
    hasReminder: true,
    reminderDays: 2
  },
  {
    id: "b12",
    name: "Chase Freedom Statement",
    amount: 95.00,
    isPaid: false,
    isOverdue: false,
    payday: "Payday 3",
    rawDate: toIsoDate(upcomingDate6),
    date: upcomingDate6.getDate(),
    fullDate: toDisplayDate(upcomingDate6),
    icon: "💳",
    category: "Credit Card Payment",
    hasReminder: false
  }
];

// --- HISTORICAL BILL CONFIGURATIONS (FULL 12-MONTH COVERAGE FOR ANY VIEWING MONTH) ---
const historicalBills = [];

const pastMonthConfigs = [
  { monthIdx: 0,  rent: 1150, aep: 146, gas: 122, stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 120, water: 54 }, // Jan
  { monthIdx: 1,  rent: 1150, aep: 138, gas: 116, stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 80,  water: 52 }, // Feb
  { monthIdx: 2,  rent: 1150, aep: 104, gas: 84,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 70,  water: 55 }, // Mar
  { monthIdx: 3,  rent: 1150, aep: 92,  gas: 58,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 85,  water: 56 }, // Apr
  { monthIdx: 4,  rent: 1150, aep: 98,  gas: 46,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 160, water: 58 }, // May
  { monthIdx: 5,  rent: 1150, aep: 130, gas: 38,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 95,  water: 57 }, // Jun
  { monthIdx: 6,  rent: 1150, aep: 148, gas: 34,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 90,  water: 58 }, // Jul
  { monthIdx: 7,  rent: 1150, aep: 135, gas: 36,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 75,  water: 56 }, // Aug
  { monthIdx: 8,  rent: 1150, aep: 112, gas: 42,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 85,  water: 55 }, // Sep
  { monthIdx: 9,  rent: 1150, aep: 96,  gas: 64,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 90,  water: 54 }, // Oct
  { monthIdx: 10, rent: 1150, aep: 118, gas: 94,  stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 110, water: 55 }, // Nov
  { monthIdx: 11, rent: 1150, aep: 140, gas: 118, stream: 32.98, gym: 24.99, auto: 285, student: 145, card: 130, water: 56 }  // Dec
];

pastMonthConfigs.forEach(cfg => {
  if (cfg.monthIdx < currentMonth) {
    const m = cfg.monthIdx;
    const billsForMonth = [
      { name: "Short North Apartment Rent", amount: cfg.rent, payday: "Payday 1", day: 1, icon: "🏠", cat: "Rent / Mortgage" },
      { name: "City of Columbus Water & Sewer", amount: cfg.water, payday: "Payday 1", day: 3, icon: "💧", cat: "Water / Trash" },
      { name: "Spectrum Internet", amount: 79.99, payday: "Payday 1", day: 6, icon: "📶", cat: "Internet / Wi-Fi" },
      { name: "Progressive Auto Insurance", amount: 115.00, payday: "Payday 2", day: 9, icon: "🚗", cat: "Auto Loan / Maintenance" },
      { name: "Planet Fitness (Grandview)", amount: cfg.gym, payday: "Payday 2", day: 12, icon: "🏋️", cat: "Health & Fitness" },
      { name: "Spotify & Netflix Bundle", amount: cfg.stream, payday: "Payday 2", day: 14, icon: "🍿", cat: "Streaming (Netflix/Hulu)" },
      { name: "AEP Ohio (Electric)", amount: cfg.aep, payday: "Payday 3", day: 16, icon: "⚡", cat: "Electric / Gas" },
      { name: "Columbia Gas of Ohio", amount: cfg.gas, payday: "Payday 3", day: 18, icon: "🔥", cat: "Electric / Gas" },
      { name: "Auto Loan", amount: cfg.auto, payday: "Payday 3", day: 20, icon: "🚘", cat: "Auto Loan / Maintenance" },
      { name: "Verizon Wireless", amount: 85.00, payday: "Payday 4", day: 24, icon: "📱", cat: "Phone / Mobile" },
      { name: "Student Loan (FedLoan)", amount: cfg.student, payday: "Payday 4", day: 26, icon: "🎓", cat: "Debt Payoff" },
      { name: "Chase Freedom Payment", amount: cfg.card, payday: "Payday 4", day: 28, icon: "💳", cat: "Credit Card Payment" }
    ];

    billsForMonth.forEach((b, idx) => {
      historicalBills.push({
        id: `hb_${m}_${idx}`,
        name: b.name,
        amount: b.amount,
        isPaid: true,
        isOverdue: false,
        payday: b.payday,
        rawDate: formatFixedIso(currentYear, m, b.day),
        date: b.day,
        fullDate: formatFixedDisplayDate(currentYear, m, b.day),
        icon: b.icon,
        category: b.cat,
        hasReminder: false,
        paidAmount: b.amount,
        linkedTxId: `tx_hist_b_${m}_${idx}`,
        paidFromAccountId: "acc1",
        settledDate: formatFixedDisplayDate(currentYear, m, b.day)
      });
    });
  }
});

export const demoBills = [...activeRollingBills, ...historicalBills];

// ==========================================
// 4. EVERGREEN TRANSACTIONS & CASH FLOW ENGINE (ALWAYS ANCHORED TO TODAY)
// ==========================================
const historicalTransactions = [];

const historicalInflowProfiles = [
  { m: 0,  weeklyPay: 850, extra: [] },
  { m: 1,  weeklyPay: 850, extra: [{ name: "Market Research Honorarium", amt: 175, day: 18, cat: "Side Hustle & Freelance", icon: "🪙" }] },
  { m: 2,  weeklyPay: 850, extra: [{ name: "IRS Federal Tax Refund", amt: 1850, day: 19, cat: "Tax Refund", icon: "💵" }, { name: "Q1 Team Milestone Bonus", amt: 600, day: 30, cat: "Bonuses & Tips", icon: "🏆" }] },
  { m: 3,  weeklyPay: 850, extra: [{ name: "Reimbursement & Stipend", amt: 120, day: 22, cat: "Other Income", icon: "✨" }] },
  { m: 4,  weeklyPay: 700, extra: [] },
  { m: 5,  weeklyPay: 850, extra: [{ name: "Chase Sapphire Cashback", amt: 145, day: 25, cat: "Cashback & Bonuses", icon: "💳" }] },
  { m: 6,  weeklyPay: 850, extra: [{ name: "Freelance Creative Retainer", amt: 950, day: 15, cat: "Side Hustle & Freelance", icon: "🎨" }] },
  { m: 7,  weeklyPay: 850, extra: [{ name: "Vanguard Dividend Yield", amt: 110, day: 28, cat: "Dividends & Capital Gains", icon: "📈" }] },
  { m: 8,  weeklyPay: 850, extra: [{ name: "Autumn Consulting Milestone", amt: 320, day: 19, cat: "Side Hustle & Freelance", icon: "💼" }] },
  { m: 9,  weeklyPay: 850, extra: [{ name: "Chase Freedom Cashback", amt: 135, day: 24, cat: "Cashback & Bonuses", icon: "💳" }] },
  { m: 10, weeklyPay: 850, extra: [{ name: "Annual Loyalty Stipend", amt: 450, day: 20, cat: "Bonuses & Tips", icon: "🏆" }] },
  { m: 11, weeklyPay: 850, extra: [{ name: "Year-End Performance Bonus", amt: 1100, day: 18, cat: "Bonuses & Tips", icon: "🎉" }] }
];

historicalInflowProfiles.forEach(profile => {
  if (profile.m < currentMonth) {
    [7, 14, 21, 28].forEach((pDay, pIdx) => {
      historicalTransactions.push({
        id: `h_pay_${profile.m}_${pIdx}`,
        name: "Employer Payroll Direct Deposit",
        amount: profile.weeklyPay,
        type: "Income",
        date: `${formatFixedDisplayDate(currentYear, profile.m, pDay)}, 6:00 AM`,
        rawDate: formatFixedIsoMidday(currentYear, profile.m, pDay),
        icon: "💻",
        category: "Primary Salary",
        accountId: "acc1"
      });
    });

    profile.extra.forEach((ext, eIdx) => {
      historicalTransactions.push({
        id: `h_ext_${profile.m}_${eIdx}`,
        name: ext.name,
        amount: ext.amt,
        type: "Income",
        date: `${formatFixedDisplayDate(currentYear, profile.m, ext.day)}, 11:00 AM`,
        rawDate: formatFixedIsoMidday(currentYear, profile.m, ext.day),
        icon: ext.icon,
        category: ext.cat,
        accountId: "acc1"
      });
    });
  }
});

historicalBills.forEach(hb => {
  historicalTransactions.push({
    id: hb.linkedTxId,
    name: hb.name,
    amount: hb.amount,
    type: "Expense",
    date: `${hb.fullDate}, 8:00 AM`,
    rawDate: `${hb.rawDate}T12:00:00`,
    icon: hb.icon,
    category: hb.category,
    accountId: hb.paidFromAccountId,
    isBillPayment: true
  });
});

const todayDate = getRelativeDate(0);
const twoDaysAgoDate = getRelativeDate(-2);
const threeDaysAgoDate = getRelativeDate(-3);

export const demoTransactions = [
  // --- GOAL VAULT CONTRIBUTION (TODAY) ---
  {
    id: "tx_goal_cadillac",
    name: "Transfer to 2019 Cadillac XTS Vault",
    amount: 150.00,
    type: "Expense",
    date: `${toDisplayDate(todayDate)}, 11:15 AM`,
    rawDate: toIsoMidday(todayDate),
    icon: "🚘",
    category: "Savings Goal Transfer",
    accountId: "acc1",
    isDirectGoalEntry: true
  },

  // --- RECENT ORANGE VARIABLE SPENDING (TODAY) ---
  {
    id: "t_today_var1",
    name: "Kroger (Short North Fresh Market)",
    amount: 68.40,
    type: "Expense",
    date: `${toDisplayDate(todayDate)}, 2:15 PM`,
    rawDate: toIsoMidday(todayDate),
    icon: "🛒",
    category: "Groceries",
    accountId: "acc1"
  },
  {
    id: "t_today_var2",
    name: "Fox in the Snow (Italian Village)",
    amount: 12.50,
    type: "Expense",
    date: `${toDisplayDate(todayDate)}, 9:30 AM`,
    rawDate: toIsoMidday(todayDate),
    icon: "☕",
    category: "Dining Out",
    accountId: "acc1"
  },

  // --- RECENT BLUE BILL OUTFLOW (YESTERDAY) ---
  {
    id: "tx_demo_stream",
    name: "Spotify Duo",
    amount: 16.99,
    type: "Expense",
    date: `${toDisplayDate(paidDate6)}, 8:30 AM`,
    rawDate: toIsoMidday(paidDate6),
    icon: "🎧",
    category: "Streaming (Netflix/Hulu)",
    accountId: "acc1",
    isBillPayment: true
  },

  // --- RECENT VARIABLE FUEL (2 DAYS AGO) ---
  {
    id: "t_today_var3",
    name: "Speedway (High St Fuel)",
    amount: 38.50,
    type: "Expense",
    date: `${toDisplayDate(twoDaysAgoDate)}, 8:15 AM`,
    rawDate: toIsoMidday(twoDaysAgoDate),
    icon: "⛽",
    category: "Gas / Fuel",
    accountId: "acc4"
  },

  // --- RECENT GREEN INFLOW (3 DAYS AGO - MATCHES 4 DAYS UNTIL NEXT PAYDAY) ---
  {
    id: "t_today_inflow",
    name: "Employer Payroll Direct Deposit",
    amount: 850.00,
    type: "Income",
    date: `${toDisplayDate(threeDaysAgoDate)}, 6:00 AM`,
    rawDate: toIsoMidday(threeDaysAgoDate),
    icon: "💻",
    category: "Primary Salary",
    accountId: "acc1"
  },

  // --- RECENT SETTLED MONTHLY FIXED BILLS ---
  {
    id: "tx_demo_pf",
    name: "Planet Fitness (Grandview)",
    amount: 24.99,
    type: "Expense",
    date: `${toDisplayDate(paidDate5)}, 7:30 AM`,
    rawDate: toIsoMidday(paidDate5),
    icon: "🏋️",
    category: "Health & Fitness",
    accountId: "acc1",
    isBillPayment: true
  },
  {
    id: "tx_demo_prog",
    name: "Progressive Auto Insurance",
    amount: 115.00,
    type: "Expense",
    date: `${toDisplayDate(paidDate4)}, 8:00 AM`,
    rawDate: toIsoMidday(paidDate4),
    icon: "🚗",
    category: "Auto Loan / Maintenance",
    accountId: "acc1",
    isBillPayment: true
  },
  {
    id: "tx_demo_spectrum",
    name: "Spectrum Internet",
    amount: 79.99,
    type: "Expense",
    date: `${toDisplayDate(paidDate3)}, 8:00 AM`,
    rawDate: toIsoMidday(paidDate3),
    icon: "📶",
    category: "Internet / Wi-Fi",
    accountId: "acc1",
    isBillPayment: true
  },
  {
    id: "tx_demo_water",
    name: "City of Columbus Water & Sewer",
    amount: 58.20,
    type: "Expense",
    date: `${toDisplayDate(paidDate2)}, 8:00 AM`,
    rawDate: toIsoMidday(paidDate2),
    icon: "💧",
    category: "Water / Trash",
    accountId: "acc1",
    isBillPayment: true
  },
  {
    id: "tx_demo_rent",
    name: "Short North Apartment Rent",
    amount: 1150.00,
    type: "Expense",
    date: `${toDisplayDate(paidDate1)}, 8:00 AM`,
    rawDate: toIsoMidday(paidDate1),
    icon: "🏠",
    category: "Rent / Mortgage",
    accountId: "acc1",
    isBillPayment: true
  },

  ...historicalTransactions
];

// ==========================================
// 5. TO-DO LIST (10 ITEMS: 5 TASKS / 5 SHOPPING)
// ==========================================
export const demoTodos = [
  { id: "td1", text: "Stash $150 into 2019 Cadillac XTS Vault", priority: 5, type: "task", isCompleted: true },
  { id: "td2", text: "Review AEP Ohio electric statement before Payday 1", priority: 4, type: "task", isCompleted: false },
  { id: "td3", text: "Verify Huntington checking cash buffer", priority: 3, type: "task", isCompleted: false },
  { id: "td4", text: "Schedule routine oil change at Byers Dublin", priority: 2, type: "task", isCompleted: false },
  { id: "td5", text: "Confirm Fidelity 401(k) company match allocation", priority: 1, type: "task", isCompleted: false },

  { id: "td6", text: "Target (Graceland): Household cleaning & air filters", priority: 4, type: "shopping", isCompleted: true },
  { id: "td7", text: "Kroger on High St: Weekly meal prep & fresh groceries", priority: 5, type: "shopping", isCompleted: false },
  { id: "td8", text: "Giant Eagle Market District: Whole bean espresso blend", priority: 3, type: "shopping", isCompleted: false },
  { id: "td9", text: "Costco (Polaris): Paper goods & bulk household supplies", priority: 2, type: "shopping", isCompleted: false },
  { id: "td10", text: "Easton Town Center: Pick up birthday gift", priority: 1, type: "shopping", isCompleted: false }
];
