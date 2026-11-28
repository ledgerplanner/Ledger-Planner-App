import admin from 'firebase-admin';

// Securely initialize Firebase Admin using Vercel Environment Variables
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') : undefined,
    }),
  });
}

const db = admin.firestore();
const messaging = admin.messaging();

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
  return text
    .replace(/\$-(\d+(?:\.\d{2})?)/g, '-$$$1')
    .replace(/(-?\$)(\d{4,})(\.\d{2})?/g, (_, prefix, intPart, decPart = '') => {
      const withCommas = Number(intPart).toLocaleString('en-US');
      return `${prefix}${withCommas}${decPart}`;
    });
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

// Anchor server clock to Eastern Time (America/New_York) so UTC never shifts alerts a day early
const getEasternClockParts = (dateObj = new Date()) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    weekday: 'long',
  });
  const parts = formatter.formatToParts(dateObj);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const year = parseInt(map.year, 10);
  const month = parseInt(map.month, 10);
  const day = parseInt(map.day, 10);
  const hour = parseInt(map.hour, 10) % 24;
  return {
    year,
    month,
    day,
    hour,
    weekday: map.weekday || '',
    todayMillis: Date.UTC(year, month - 1, day),
    todayStr: `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    localDateStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
};

export default async function handler(req, res) {
  try {
    // 6. Verify Vercel CRON_SECRET when configured
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers?.authorization || '';
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('[LP Cron Engine] Missing GEMINI_API_KEY in environment variables.');
      throw new Error('System AI Key Configuration Missing');
    }

    const usersSnapshot = await db.collection('users').get();
    let sentCount = 0;

    // 1. Align AI model endpoint with api/briefing.js
    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    // 2. Anchor calendar and AM/PM window to Eastern Time
    const clock = getEasternClockParts();
    const isAM = clock.hour >= 5 && clock.hour < 17;
    const period = isAM ? 'AM' : 'PM';
    const msPerDay = 1000 * 60 * 60 * 24;

    const todayMillis = clock.todayMillis;
    const todayStr = clock.todayStr;
    const currentDateNumber = clock.day;
    const currentMonthIdx = clock.month - 1;
    const currentYearIdx = clock.year;

    const tomorrowMillis = todayMillis + msPerDay;
    const tomorrowObj = new Date(tomorrowMillis);
    const tomorrowStr = `${String(tomorrowObj.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrowObj.getUTCDate()).padStart(2, '0')}`;

    for (const userDoc of usersSnapshot.docs) {
      const userData = userDoc.data();
      const fcmToken = userData.fcmToken || userData.pushToken;
      const userName = userData.firstName || userData.name || 'Founder';
      
      const isEntrepreneurMode = userData.isEntrepreneurMode || false;
      const hasSmartCredit = userData.hasSmartCredit || false;

      if (!fcmToken) continue;

      const pushPayloads = [];

      // === 1. HYDRATE USER CONTEXT & BIRTHDAY CALCULATION ===
      let isBirthdayToday = false;
      let isBirthdayEve = false;
      if (userData.birthday) {
        const bdayStr = userData.birthday.length > 5 ? userData.birthday.substring(5) : userData.birthday;
        isBirthdayToday = (bdayStr === todayStr);
        isBirthdayEve = (bdayStr === tomorrowStr);
      }

      // Fetch Payday Config
      const paydayDoc = await db.collection(`users/${userDoc.id}/settings`).doc('paydayConfig').get();
      const paydayConfig = paydayDoc.exists ? paydayDoc.data() : null;

      // Fetch Upcoming Bills
      const billsSnapshot = await db.collection(`users/${userDoc.id}/bills`)
        .where('isPaid', '==', false)
        .get();
      
      const rawBills = billsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      const unpaidBillsSorted = rawBills
        .map((b) => {
          const bMillis = parseLocalDateMillis(b.rawDate);
          const daysUntilDue = bMillis !== null ? Math.round((bMillis - todayMillis) / msPerDay) : null;
          return {
            id: b.id,
            name: b.name || 'Unnamed Bill',
            amount: Number(b.amount) || 0,
            formattedAmount: formatCurrency(b.amount),
            category: b.category || 'General',
            dueDate: b.fullDate || b.rawDate || 'TBD',
            rawDate: b.rawDate || '',
            daysUntilDue,
            isOverdue: Boolean(b.isOverdue || (daysUntilDue !== null && daysUntilDue < 0)),
            isRecurring: Boolean(b.isRecurring),
            isInstallment: Boolean(b.isInstallment),
            hasReminder: b.hasReminder !== false,
            reminderDays: b.reminderDays !== undefined ? Number(b.reminderDays) : 2,
          };
        })
        .sort((a, b) => {
          if (a.daysUntilDue === null) return 1;
          if (b.daysUntilDue === null) return -1;
          return a.daysUntilDue - b.daysUntilDue;
        });

      // Fetch Accounts
      const accountsSnapshot = await db.collection(`users/${userDoc.id}/accounts`).get();
      const accounts = accountsSnapshot.docs.map(d => d.data());

      // Fetch Recent Transactions
      const txSnapshot = await db.collection(`users/${userDoc.id}/transactions`)
        .orderBy('date', 'desc')
        .limit(10)
        .get();
      const safeTransactions = txSnapshot.docs.map(d => {
        const tx = d.data();
        return {
          name: tx.name || 'Transaction',
          amount: formatCurrency(tx.amount),
          type: tx.type || 'Expense',
          category: tx.category || 'General',
          date: tx.date || '',
        };
      });

      // === 2. TRIGGER SWEEP A: OVERDUE & DUE TODAY BILLS (MULTI-BILL SUMMARY) ===
      const urgentBills = unpaidBillsSorted.filter(
        (b) => b.isOverdue || (b.daysUntilDue !== null && b.daysUntilDue <= 0)
      );
      const hasUrgentBill = urgentBills.length > 0;

      if (hasUrgentBill && !isBirthdayToday) {
        const leadBillName = urgentBills[0].name || 'A bill';
        const urgentBody =
          urgentBills.length === 1
            ? `${leadBillName} (${urgentBills[0].formattedAmount}) requires immediate attention. Tap to review.`
            : `${leadBillName} and ${urgentBills.length - 1} other bill${urgentBills.length - 1 === 1 ? '' : 's'} require immediate attention. Tap to review.`;

        pushPayloads.push({
          token: fcmToken,
          notification: {
            title: `🚨 Action Required`,
            body: urgentBody,
          },
          data: { 
            route: "bills",
            url: "/?tab=bills",
            tag: `lp-urgent-bill-${clock.localDateStr}`
          }
        });
      }

      // === 2.5 TRIGGER SWEEP A.5: BILL REMINDERS ===
      if (!isBirthdayToday) {
        for (const bill of unpaidBillsSorted) {
          if (bill.hasReminder && bill.daysUntilDue !== null && bill.daysUntilDue > 0 && bill.daysUntilDue <= bill.reminderDays) {
            const dayLabel = bill.daysUntilDue === 1 ? "tomorrow" : `in ${bill.daysUntilDue} days`;
            pushPayloads.push({
              token: fcmToken,
              notification: {
                title: `🔔 Upcoming Bill: ${bill.name}`,
                body: `${bill.formattedAmount} is due ${dayLabel}. Tap to view your plan.`,
              },
              data: { 
                route: "bills",
                url: "/?tab=bills",
                tag: `lp-reminder-${bill.id}-${bill.daysUntilDue}d`
              }
            });
          }
        }
      }

      // === 3. TRIGGER SWEEP B: PAYDAY EVE REMINDER ===
      let isPaydayTomorrow = false;
      let nextPaydayInfo = null;
      if (paydayConfig && !isEntrepreneurMode) {
        const upcomingPaydays = ["Payday 1", "Payday 2", "Payday 3", "Payday 4", "Payday 5"]
          .map((pdId) => {
            const entry = paydayConfig[pdId];
            if (!entry?.date) return null;
            const pMillis = parseLocalDateMillis(entry.date);
            if (pMillis === null) return null;
            if (pMillis === tomorrowMillis) {
              isPaydayTomorrow = true;
            }
            const daysAway = Math.round((pMillis - todayMillis) / msPerDay);
            if (daysAway <= 0) return null;
            return {
              label: pdId,
              date: entry.date,
              daysAway,
              expectedIncome: formatCurrency(entry.income),
            };
          })
          .filter(Boolean)
          .sort((a, b) => a.daysAway - b.daysAway);

        if (upcomingPaydays.length > 0) {
          nextPaydayInfo = upcomingPaydays[0];
        }
      }

      if (isPaydayTomorrow && !isBirthdayToday) {
        pushPayloads.push({
          token: fcmToken,
          notification: {
            title: `💰 Payday Eve`,
            body: `Your projected income arrives tomorrow. Tap to plan your next moves.`,
          },
          data: { 
            route: "home",
            url: "/?tab=home",
            tag: `lp-payday-eve-${clock.localDateStr}`
          }
        });
      }

      // === 3.5 TRIGGER SWEEP B.5: SMART CREDIT PROMO (EXCLUDING CREDIT/BORROW ACCOUNTS) ===
      const isPromoDay = currentDateNumber === 1 || currentDateNumber === 15;
      const liquidCashAccounts = accounts.filter(
        (a) =>
          !a.isGoal &&
          (a.type === "Checking" || a.type === "Cash") &&
          !/borrow|credit|loan|debt/i.test(a.name || '')
      );
      const liquidCash = liquidCashAccounts.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);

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
        .reduce((sum, b) => sum + b.amount, 0);

      const trueSafeToSpend = liquidCash - currentMonthUnpaidTotal;
      const isCashHealthy = trueSafeToSpend >= 100;

      if (isPromoDay && !hasSmartCredit && !hasUrgentBill && isCashHealthy && !isBirthdayToday) {
        pushPayloads.push({
          token: fcmToken,
          notification: {
            title: `🛡️ 7 Day Pass Unlocked!`,
            body: `Control your future credit score. Add an average of up to +34pts to your score in as little as 30 days.`,
          },
          data: { 
            route: "smart-credit",
            url: "/?tab=accounts",
            tag: `lp-smart-credit-promo-${clock.localDateStr}`
          }
        });
      }

      // === 4. EXECUTE AI PIPELINE (ALIGNED WITH API/BRIEFING.JS) ===
      const urgentSubscriptions = unpaidBillsSorted.filter(
        (b) => b.isRecurring && b.daysUntilDue !== null && b.daysUntilDue >= 0 && b.daysUntilDue <= 2
      );

      const dailySpendingAllowance =
        nextPaydayInfo && nextPaydayInfo.daysAway > 0
          ? Math.max(0, trueSafeToSpend) / nextPaydayInfo.daysAway
          : null;

      const isVaultEmpty = accounts.length === 0 && rawBills.length === 0 && safeTransactions.length === 0;

      let parsedBriefing = null;

      if (isVaultEmpty) {
        parsedBriefing = {
          insightType: "BUDGET INSIGHT",
          urgency: "normal",
          title: "Vault Ready",
          summary: "Your financial ledger is clean and standing by for your first account or bill entry.",
          nextMove: "Add your primary checking balance in Accounts to unlock live runway math.",
          body: "Your financial ledger is clean and standing by for your first account or bill entry. Add your primary checking balance in Accounts to unlock live runway math."
        };
      } else {
        const systemInstruction = `You are the personal wealth strategist inside Ledger Planner 2.0, speaking directly to ${userName}.
Analyze the exact pre-computed financial snapshot below and generate a crisp, grounded, high-value briefing.

STRICT ACCURACY & FORMATTING RULES:
1. NEVER recommend paying routine bills or subscriptions from Savings Goals or Credit/Borrow/Loan accounts. Only Checking/Cash accounts pay bills.
2. NEVER invent categories or guess what a merchant is. Use the exact bill name, category, dollar amount, and daysUntilDue provided.
3. CURRENCY FORMATTING: Always place the minus sign BEFORE the dollar sign for negative amounts (e.g., "-$324.50", NEVER "$-324.50") and always include commas for thousands (e.g., "$1,444.00").
4. ONLY set insightType to "SUBSCRIPTION ALERT" and urgency to "alert" if "Urgent Subscriptions Due Within 48 Hours" is non-empty OR "Overdue Or Due Today Bills" is non-empty OR "True Safe To Spend" is negative. Otherwise, set insightType to "BUDGET INSIGHT" and urgency to "normal".
5. Do NOT treat a bill 4+ days away as an immediate emergency if True Safe To Spend is comfortably positive.

STYLE & COPYWRITING RULES:
- BANNED PHRASES: Never use corporate buzzwords like "operating capital", "functional operational baseline", "near-term obligations", "defensive posture", "liquidity assessment", "telemetry", or "is sitting at". Write like a sharp, clear-headed human advisor.
- TITLE: Must be 2 to 4 punchy words maximum so it fits on a single line (e.g., "Strong Runway Ahead", "Netflix Auto-Draft Tomorrow", "Tight Cash Before Payday").
- SUMMARY: Maximum 2 short, punchy sentences citing exact dollar figures from the snapshot. Get straight to the numbers without filler openings.
  - If Window is AM: Highlight available cash vs. upcoming bills, Safe to Spend, and daily allowance until payday.
  - If Window is PM: Highlight today's spending or cash position, remaining unpaid bills this month, and readiness for tomorrow.
- NEXT MOVE: 1 crisp, actionable sentence (under 20 words) telling the user the single smartest step right now.
- BODY: Combine the summary and nextMove cleanly into one smooth paragraph for fallback compatibility.

SPECIAL MODES:
- Birthday Today (${isBirthdayToday ? 'YES' : 'NO'}): Open the summary with a warm, brief birthday wish to ${userName} before sharing their numbers.
- Birthday Eve (${isBirthdayEve ? 'YES' : 'NO'}): Briefly acknowledge tomorrow is ${userName}'s birthday while confirming their cash status.
- Entrepreneur Mode (${isEntrepreneurMode ? 'YES' : 'NO'}): Never mention W-2 paydays. Focus on protecting cash runway, upcoming overhead bills, and keeping daily discretionary spending disciplined.`;

        const promptText = `Today's Date: ${clock.weekday} ${clock.localDateStr}
Evaluation Window: ${period}
Mode: ${isEntrepreneurMode ? 'Entrepreneur / Creator Mode' : 'Standard Payday Mode'}

EXACT VAULT SNAPSHOT:
- Liquid Checking & Cash Balance: ${formatCurrency(liquidCash)}
- Remaining Unpaid Bills This Month: ${formatCurrency(currentMonthUnpaidTotal)}
- True Safe To Spend: ${formatCurrency(trueSafeToSpend)}
- Next Scheduled Payday: ${nextPaydayInfo ? `${nextPaydayInfo.label} on ${nextPaydayInfo.date} (in ${nextPaydayInfo.daysAway} days, expected +${nextPaydayInfo.expectedIncome})` : 'None scheduled'}
- Daily Spending Allowance Until Payday: ${dailySpendingAllowance !== null ? `${formatCurrency(dailySpendingAllowance)}/day` : 'N/A'}
- Urgent Subscriptions Due Within 48 Hours: ${JSON.stringify(urgentSubscriptions.map(b => ({ name: b.name, amount: b.formattedAmount, daysUntilDue: b.daysUntilDue })))}
- Overdue Or Due Today Bills: ${JSON.stringify(urgentBills.map(b => ({ name: b.name, amount: b.formattedAmount, daysUntilDue: b.daysUntilDue })))}
- Next 5 Chronological Unpaid Bills: ${JSON.stringify(unpaidBillsSorted.slice(0, 5).map(b => ({ name: b.name, amount: b.formattedAmount, dueDate: b.dueDate, daysUntilDue: b.daysUntilDue })))}
- Recent Activity Transactions: ${JSON.stringify(safeTransactions)}`;

        const geminiPayload = {
          contents: [{ parts: [{ text: promptText }] }],
          systemInstruction: { parts: [{ text: systemInstruction }] },
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                insightType: {
                  type: "STRING",
                  enum: ["BUDGET INSIGHT", "SUBSCRIPTION ALERT"]
                },
                urgency: {
                  type: "STRING",
                  enum: ["normal", "alert"]
                },
                title: {
                  type: "STRING"
                },
                summary: {
                  type: "STRING"
                },
                nextMove: {
                  type: "STRING"
                },
                body: {
                  type: "STRING"
                }
              },
              required: ["insightType", "urgency", "title", "summary", "nextMove", "body"]
            }
          }
        };

        try {
          const response = await fetch(geminiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(geminiPayload),
          });

          if (!response.ok) {
            const errText = await response.text();
            console.error(`[LP Cron Engine] Google API error (${response.status}) for user ${userDoc.id}:`, errText);
          } else {
            const data = await response.json();
            const rawContent = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
            if (rawContent) {
              const cleanJson = rawContent.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
              const rawParsed = JSON.parse(cleanJson);
              parsedBriefing = {
                ...rawParsed,
                title: normalizeDollarFormatting(rawParsed.title),
                summary: normalizeDollarFormatting(rawParsed.summary),
                nextMove: normalizeDollarFormatting(rawParsed.nextMove),
                body: normalizeDollarFormatting(rawParsed.body),
              };
            }
          }
        } catch (aiError) {
          console.error(`[LP Cron Engine] AI generation exception for user ${userDoc.id}:`, aiError);
        }
      }

      // === 5. THE IRONCLAD FALLBACK ===
      if (!parsedBriefing || !parsedBriefing.title) {
        if (isBirthdayToday) {
          parsedBriefing = {
            insightType: "BUDGET INSIGHT",
            urgency: "normal",
            title: "🎉 Happy Birthday!",
            summary: `Happy Birthday, ${userName}! Have fun celebrating your special day.`,
            nextMove: "Enjoy your celebration today.",
            body: `Happy Birthday, ${userName}! Have fun celebrating your special day.`
          };
        } else if (isBirthdayEve) {
          parsedBriefing = {
            insightType: "BUDGET INSIGHT",
            urgency: "normal",
            title: "🎂 Birthday Eve!",
            summary: `Tomorrow is your Birthday, ${userName}! The Ledger Planner team is ready to celebrate with you.`,
            nextMove: "Review your upcoming bills so tomorrow stays stress-free.",
            body: `Tomorrow is your Birthday, ${userName}! The Ledger Planner team is ready to celebrate with you.`
          };
        } else {
          parsedBriefing = {
            insightType: "BUDGET INSIGHT",
            urgency: "normal",
            title: "Ledger On Track",
            summary: "Your checking balance and upcoming bill schedule are synced and ready for review. Keep an eye on your Safe to Spend cushion before your next cycle.",
            nextMove: "Open your Bills tab to confirm upcoming due dates for the week.",
            body: "Your checking balance and upcoming bill schedule are synced and ready for review. Open your Bills tab to confirm upcoming due dates for the week."
          };
        }
      }

      // === 6. PERSIST TO FIRESTORE ===
      await db.collection('users').doc(userDoc.id).update({
        aiBriefingText: JSON.stringify(parsedBriefing),
        lastBriefingTime: admin.firestore.FieldValue.serverTimestamp()
      });

      // === 7. DISPATCH DYNAMIC AI NOTIFICATION (AM ONLY) ===
      if (isAM) {
        pushPayloads.push({
          token: fcmToken,
          notification: {
            title: `🤖 AI MORNING BRIEFING • ${parsedBriefing.title}`,
            body: parsedBriefing.body,
          },
          data: {
            route: "notifications",
            url: "/?tab=notifications",
            triggerBirthdayConfetti: isBirthdayToday ? "true" : "false",
            tag: `lp-ai-briefing-${clock.localDateStr}`
          }
        });
      }

      // === 8. DISPATCH QUEUED NOTIFICATIONS & CLEAN UP EXPIRED TOKENS ===
      for (const payload of pushPayloads) {
        try {
          await messaging.send(payload);
          sentCount++;
        } catch (msgErr) {
          console.error(`[LP Cron Engine] Push dispatch error for user ${userDoc.id}:`, msgErr);
          const errorCode = msgErr?.code || msgErr?.errorInfo?.code || '';
          if (
            errorCode === 'messaging/registration-token-not-registered' ||
            errorCode === 'messaging/invalid-registration-token'
          ) {
            await db.collection('users').doc(userDoc.id).update({
              fcmToken: admin.firestore.FieldValue.delete(),
              pushToken: admin.firestore.FieldValue.delete(),
            });
            console.log(`[LP Cron Engine] Removed expired push token for user ${userDoc.id}.`);
          }
        }
      }
    }
    
    res.status(200).json({ success: true, messagesSent: sentCount });
  } catch (error) {
    console.error("[LP Cron Engine Critical Failure]:", error);
    res.status(500).json({ error: error.message });
  }
}
