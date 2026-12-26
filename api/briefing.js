// api/briefing.js
// VERCEL SERVERLESS EDGE ROUTE FOR LP 2.0 TWICE-DAILY AI WEALTH STRATEGIST (STRUCTURED ANALYTICS ENGINE)

export const config = {
  runtime: 'edge',
};

const parseLocalDateMillis = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return Date.UTC(year, month, day);
};

const formatCurrency = (val) => {
  const num = Number(val) || 0;
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const normalizeDollarFormatting = (text) => {
  if (!text || typeof text !== 'string') return text;
  // Convert any "$-123.45" into "-$123.45" and add commas to 4+ digit dollar figures
  return text
    .replace(/\$-(\d+(?:\.\d{2})?)/g, '-$$$1')
    .replace(/(-?\$)(\d{4,})(\.\d{2})?/g, (_, prefix, intPart, decPart = '') => {
      const withCommas = Number(intPart).toLocaleString('en-US');
      return `${prefix}${withCommas}${decPart}`;
    });
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response('OK', {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('[LP Briefing Engine] Missing GEMINI_API_KEY in environment variables.');
      throw new Error('System AI Key Configuration Missing');
    }

    const {
      userName,
      accounts,
      bills,
      transactions,
      todos,
      paydayConfig,
      currentPeriod,
      localDateStr,
      localDayName,
      isBirthdayToday,
      isBirthdayEve,
      isEntrepreneurMode
    } = await req.json();

    const safeAccountsRaw = Array.isArray(accounts) ? accounts : [];
    const safeBillsRaw = Array.isArray(bills) ? bills.filter((b) => !b.isArchived) : [];
    const safeTransactionsRaw = Array.isArray(transactions) ? transactions : [];
    const safeTodosRaw = Array.isArray(todos) ? todos : [];

    // Open (unchecked) To-Do tasks
    const incompleteTodos = safeTodosRaw
      .filter((t) => !t.isCompleted)
      .map((t) => (typeof t === 'string' ? t : t.text || t.title || 'Task'))
      .filter(Boolean);

    // 1. EXACT CALENDAR ANCHOR (USER LOCAL TIMEZONE)
    const todayMillis = parseLocalDateMillis(localDateStr) ?? Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate()
    );
    const todayDateObj = new Date(todayMillis);
    const currentMonthIdx = todayDateObj.getUTCMonth();
    const currentYearIdx = todayDateObj.getUTCFullYear();
    const msPerDay = 1000 * 60 * 60 * 24;

    // 2. SEPARATE LIQUID CASH VS. GOALS VS. CREDIT/BORROW ACCOUNTS
    const liquidCashAccounts = safeAccountsRaw.filter(
      (a) =>
        !a.isGoal &&
        (a.type === 'Checking' || a.type === 'Cash') &&
        !/borrow|credit|loan|debt/i.test(a.name || '')
    );

    const savingsGoalAccounts = safeAccountsRaw.filter((a) => Boolean(a.isGoal));

    const otherOrCreditAccounts = safeAccountsRaw.filter(
      (a) =>
        !a.isGoal &&
        !liquidCashAccounts.some((l) => l.id === a.id && l.name === a.name)
    );

    const totalLiquidCash = liquidCashAccounts.reduce(
      (sum, a) => sum + (Number(a.balance) || 0),
      0
    );

    // 3. NEXT PAYDAY COUNTDOWN & ACTIVE PAYDAY GROUP
    let nextPaydayInfo = null;
    if (!isEntrepreneurMode && paydayConfig && typeof paydayConfig === 'object') {
      const upcomingPaydays = ['Payday 1', 'Payday 2', 'Payday 3', 'Payday 4', 'Payday 5']
        .map((key) => {
          const entry = paydayConfig[key];
          if (!entry?.date) return null;
          const pMillis = parseLocalDateMillis(entry.date);
          if (pMillis === null) return null;
          const daysAway = Math.round((pMillis - todayMillis) / msPerDay);
          if (daysAway <= 0) return null;
          return {
            label: key,
            date: entry.date,
            daysAway,
            expectedIncome: formatCurrency(entry.income)
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.daysAway - b.daysAway);

      if (upcomingPaydays.length > 0) {
        nextPaydayInfo = upcomingPaydays[0];
      }
    }

    // 4. CHRONOLOGICAL UNPAID BILLS, DUE NOW + ACTIVE PAYDAY & 48-HOUR SUBSCRIPTION RADAR
    const unpaidBillsSorted = safeBillsRaw
      .filter((b) => !b.isPaid && !b.isArchived)
      .map((b) => {
        const bMillis = parseLocalDateMillis(b.rawDate);
        const daysUntilDue =
          bMillis !== null ? Math.round((bMillis - todayMillis) / msPerDay) : null;
        return {
          name: b.name || 'Unnamed Bill',
          numericAmount: Number(b.amount) || 0,
          amount: formatCurrency(b.amount),
          category: b.category || 'General',
          dueDate: b.fullDate || b.rawDate || 'TBD',
          rawDate: b.rawDate || '',
          payday: b.payday || 'Unscheduled',
          daysUntilDue,
          isOverdue: Boolean(b.isOverdue || (daysUntilDue !== null && daysUntilDue < 0)),
          isRecurring: Boolean(b.isRecurring),
          isInstallment: Boolean(b.isInstallment)
        };
      })
      .sort((a, b) => {
        if (a.daysUntilDue === null) return 1;
        if (b.daysUntilDue === null) return -1;
        return a.daysUntilDue - b.daysUntilDue;
      });

    // Current Pay Week: ONLY Due Now + active Payday group (matching the Bills screen exactly)
    const activePaydayLabel = nextPaydayInfo ? nextPaydayInfo.label : null;
    const payWeekBills = unpaidBillsSorted.filter((b) => {
      if (b.payday === 'Due Now' || b.isOverdue) return true;
      if (activePaydayLabel && b.payday === activePaydayLabel) return true;
      return false;
    });
    const payWeekUnpaidTotal = payWeekBills.reduce((sum, b) => sum + b.numericAmount, 0);
    const payWeekSafeToSpend = totalLiquidCash - payWeekUnpaidTotal;

    const currentMonthUnpaidTotal = unpaidBillsSorted
      .filter((b) => {
        if (b.isOverdue) return true;
        if (!b.rawDate) return false;
        const parts = b.rawDate.split('-');
        if (parts.length !== 3) return false;
        return (
          parseInt(parts[1], 10) - 1 === currentMonthIdx &&
          parseInt(parts[0], 10) === currentYearIdx
        );
      })
      .reduce((sum, b) => sum + b.numericAmount, 0);

    const trueSafeToSpend = totalLiquidCash - currentMonthUnpaidTotal;

    const urgentSubscriptions = unpaidBillsSorted.filter(
      (b) => b.isRecurring && b.daysUntilDue !== null && b.daysUntilDue >= 0 && b.daysUntilDue <= 2
    );

    const overdueOrDueTodayBills = unpaidBillsSorted.filter(
      (b) => b.isOverdue || b.payday === 'Due Now' || (b.daysUntilDue !== null && b.daysUntilDue <= 0)
    );

    const dailySpendingAllowance =
      nextPaydayInfo && nextPaydayInfo.daysAway > 0
        ? Math.max(0, payWeekSafeToSpend) / nextPaydayInfo.daysAway
        : null;

    // 5. RECENT TRANSACTIONS SUMMARY (FOR EVENING RECAP)
    const recentTransactions = safeTransactionsRaw.slice(0, 8).map((tx) => ({
      name: tx.name || 'Transaction',
      amount: formatCurrency(tx.amount),
      type: tx.type || 'Expense',
      category: tx.category || 'General',
      date: tx.date || ''
    }));

    const isVaultEmpty =
      safeAccountsRaw.length === 0 &&
      safeBillsRaw.length === 0 &&
      safeTransactionsRaw.length === 0;

    if (isVaultEmpty) {
      return new Response(
        JSON.stringify({
          briefing: {
            isEmptyVault: true,
            insightType: 'BUDGET INSIGHT',
            urgency: 'normal',
            title: 'Vault Ready',
            summary:
              'Your financial ledger is clean and standing by for your first account or bill entry.',
            nextMove:
              'Add your primary checking balance in Accounts to unlock live runway math.',
            body:
              'Your financial ledger is clean and standing by for your first account or bill entry. Add your primary checking balance in Accounts to unlock live runway math.'
          }
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }

    const systemInstruction = `You are the personal wealth strategist inside Ledger Planner 2.0, speaking directly to ${userName || 'Founder'}.
Analyze the exact pre-computed financial snapshot below and generate a crisp, grounded, high-value briefing.

STRICT ACCURACY & FORMATTING RULES:
1. NEVER recommend paying routine bills or subscriptions from Savings Goals or Credit/Borrow/Loan accounts. Only Checking/Cash accounts pay bills.
2. NEVER invent categories or guess what a merchant is. Use the exact bill name, category, dollar amount, and daysUntilDue provided.
3. CURRENCY FORMATTING: Always place the minus sign BEFORE the dollar sign for negative amounts (e.g., "-$324.50", NEVER "$-324.50") and always include commas for thousands (e.g., "$1,444.00").
4. ONLY set insightType to "SUBSCRIPTION ALERT" and urgency to "alert" if "Urgent Subscriptions Due Within 48 Hours" is non-empty OR "Overdue Or Due Today Bills" is non-empty OR "Pay Week Safe To Spend" is negative. Otherwise, set insightType to "BUDGET INSIGHT" and urgency to "normal".
5. Focus your main insight strictly on "Due Now + Active Payday" bills, while keeping the full month total as a calm secondary check. Do NOT treat a bill outside the active payday group as an immediate emergency if Pay Week Safe To Spend is comfortably positive.
6. If the user has Open To-Do Tasks, briefly weave the task count or top task into either the summary or nextMove when helpful.

STYLE & COPYWRITING RULES:
- BANNED PHRASES: Never use corporate buzzwords like "operating capital", "functional operational baseline", "near-term obligations", "defensive posture", "liquidity assessment", "telemetry", or "is sitting at". Write like a sharp, clear-headed human advisor.
- TITLE: Must be 2 to 4 punchy words maximum so it fits on a single line (e.g., "Strong Runway Ahead", "Netflix Auto-Draft Tomorrow", "Tight Cash Before Payday").
- SUMMARY: Maximum 2 short, punchy sentences citing exact dollar figures from the snapshot. Get straight to the numbers without filler openings.
  - If Window is AM: Highlight available cash vs. this pay week's bills, Pay Week Safe to Spend, and daily allowance until payday (plus open To-Do count if any).
  - If Window is PM: Highlight today's spending or cash position, remaining unpaid bills for the pay week/month, and readiness for tomorrow.
- NEXT MOVE: 1 crisp, actionable sentence (under 20 words) telling the user the single smartest step right now.
- BODY: Combine the summary and nextMove cleanly into one smooth paragraph for fallback compatibility.

SPECIAL MODES:
- Birthday Today (${isBirthdayToday ? 'YES' : 'NO'}): Open the summary with a warm, brief birthday wish to ${userName || 'Founder'} before sharing their numbers.
- Birthday Eve (${isBirthdayEve ? 'YES' : 'NO'}): Briefly acknowledge tomorrow is ${userName || 'Founder'}'s birthday while confirming their cash status.
- Entrepreneur Mode (${isEntrepreneurMode ? 'YES' : 'NO'}): Never mention W-2 paydays. Focus on protecting cash runway, upcoming overhead bills, and keeping daily discretionary spending disciplined.`;

    const promptText = `Today's Date: ${localDayName || ''} ${localDateStr || ''}
Evaluation Window: ${currentPeriod || 'AM'}
Mode: ${isEntrepreneurMode ? 'Entrepreneur / Creator Mode' : 'Standard Payday Mode'}

EXACT VAULT SNAPSHOT:
- Liquid Checking & Cash Balance: ${formatCurrency(totalLiquidCash)} (${JSON.stringify(liquidCashAccounts.map((a) => ({ name: a.name, balance: formatCurrency(a.balance) })))})
- Due Now + Active Payday Unpaid Bills (${activePaydayLabel || 'Due Now Only'}): ${formatCurrency(payWeekUnpaidTotal)} (${payWeekBills.length} bill${payWeekBills.length === 1 ? '' : 's'})
- Pay Week Safe To Spend: ${formatCurrency(payWeekSafeToSpend)}
- Remaining Unpaid Bills This Month (Secondary Check): ${formatCurrency(currentMonthUnpaidTotal)}
- Full-Month True Safe To Spend: ${formatCurrency(trueSafeToSpend)}
- Next Scheduled Payday: ${nextPaydayInfo ? `${nextPaydayInfo.label} on ${nextPaydayInfo.date} (in ${nextPaydayInfo.daysAway} days, expected +${nextPaydayInfo.expectedIncome})` : 'None scheduled'}
- Daily Spending Allowance Until Payday: ${dailySpendingAllowance !== null ? `${formatCurrency(dailySpendingAllowance)}/day` : 'N/A'}
- Open To-Do Tasks: ${incompleteTodos.length} (${JSON.stringify(incompleteTodos.slice(0, 5))})
- Savings Goals (DO NOT USE FOR BILLS): ${JSON.stringify(savingsGoalAccounts.map((g) => ({ name: g.name, balance: formatCurrency(g.balance) })))}
- Credit / Borrow / Other Accounts (DO NOT USE FOR BILLS): ${JSON.stringify(otherOrCreditAccounts.map((c) => ({ name: c.name, type: c.type, balance: formatCurrency(c.balance) })))}
- Urgent Subscriptions Due Within 48 Hours: ${JSON.stringify(urgentSubscriptions.map(({ numericAmount, ...rest }) => rest))}
- Overdue Or Due Today Bills: ${JSON.stringify(overdueOrDueTodayBills.map(({ numericAmount, ...rest }) => rest))}
- Next 5 Chronological Unpaid Bills: ${JSON.stringify(unpaidBillsSorted.slice(0, 5).map(({ numericAmount, ...rest }) => rest))}
- Recent Activity Transactions: ${JSON.stringify(recentTransactions)}`;

    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    const geminiPayload = {
      contents: [{
        parts: [{ text: promptText }]
      }],
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            insightType: {
              type: 'STRING',
              enum: ['BUDGET INSIGHT', 'SUBSCRIPTION ALERT']
            },
            urgency: {
              type: 'STRING',
              enum: ['normal', 'alert']
            },
            title: {
              type: 'STRING'
            },
            summary: {
              type: 'STRING'
            },
            nextMove: {
              type: 'STRING'
            },
            body: {
              type: 'STRING'
            }
          },
          required: ['insightType', 'urgency', 'title', 'summary', 'nextMove', 'body']
        }
      }
    };

    const response = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(geminiPayload),
    });

    if (!response.ok) {
      const errorDetails = await response.text();
      console.error(`[LP Briefing Engine] Google API error (${response.status}):`, errorDetails);
      throw new Error(`Google Engine Fault: ${response.status}`);
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const textPart = parts.find((p) => p.text && p.text.trim().startsWith('{')) || parts[parts.length - 1];
    const rawContent = textPart?.text?.trim() || '';

    if (!rawContent) {
      console.error('[LP Briefing Engine] Google returned empty candidate content.');
      throw new Error('Empty response from model');
    }

    const cleanJson = rawContent.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
    const parsedBriefing = JSON.parse(cleanJson);

    const formattedBriefing = {
      ...parsedBriefing,
      title: normalizeDollarFormatting(parsedBriefing.title),
      summary: normalizeDollarFormatting(parsedBriefing.summary),
      nextMove: normalizeDollarFormatting(parsedBriefing.nextMove),
      body: normalizeDollarFormatting(parsedBriefing.body),
    };

    return new Response(JSON.stringify({ briefing: formattedBriefing }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });

  } catch (error) {
    console.error('[LP Briefing Engine Fallback Triggered]:', error.message || error);

    const emergencyBriefing = {
      insightType: 'BUDGET INSIGHT',
      urgency: 'normal',
      title: 'Ledger On Track',
      summary: 'Your checking balance and upcoming bill schedule are synced and ready for review. Keep an eye on your Safe to Spend cushion before your next cycle.',
      nextMove: 'Open your Bills tab to confirm upcoming due dates for the week.',
      body: 'Your checking balance and upcoming bill schedule are synced and ready for review. Open your Bills tab to confirm upcoming due dates for the week.'
    };

    return new Response(JSON.stringify({ briefing: emergencyBriefing }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
}
