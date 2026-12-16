/* Deterministic insights for the home feed. Each carries an optional action id the page wires up. */
import type { AppData } from "./types";
import {
  anomalies,
  budgetLines,
  checkCommitment,
  detectRecurring,
  installmentLoad,
  installmentPlans,
  leaks,
  monthSummary,
  netWorth,
  priceChanges,
  safeToSpend,
  baseline,
} from "./analytics";
import { catLabel, normalizeMerchant } from "./categories";
import { addMonths, currentMonth, ils, monthName, parseDate, todayStr } from "./format";

export type InsightTone = "hot" | "bad" | "good" | "info";
export type InsightAction =
  | { kind: "go"; to: string; label: string }
  | { kind: "add-fixed"; label: string; merchant: string; amount: number; category: string; every: 1 | 2 }
  | { kind: "prefill"; label: string; text: string }
  | { kind: "update-fixed"; label: string; fixedId: string; amount: number };

export interface Insight {
  id: string;
  tone: InsightTone;
  icon: "alert" | "repeat" | "trend" | "drop" | "spark" | "calendar" | "shield" | "check" | "coins";
  title: string;
  body: string;
  actions?: InsightAction[];
  weight: number; // higher shows first
}

export function buildInsights(d: AppData, month: string): Insight[] {
  const out: Insight[] = [];
  const isCurrent = month === currentMonth();
  const s = monthSummary(d, month);
  const today = todayStr();
  const day = parseDate(today).getDate();

  if (s.count === 0) {
    out.push({
      id: "empty",
      tone: "hot",
      icon: "spark",
      title: `עוד אין הוצאות ב${monthName(month, false)}`,
      body: "צילום מסך אחד מהאפליקציה של כרטיס האשראי מספיק כדי להתחיל.",
      actions: [{ kind: "go", to: "add", label: "הוסף צילום" }],
      weight: 100,
    });
  }

  if (isCurrent && s.income === 0 && d.profile?.expectedNetIncome && day >= (d.profile.payday ?? 10)) {
    out.push({
      id: "no-income",
      tone: "info",
      icon: "coins",
      title: "המשכורת של החודש עוד לא רשומה",
      body: "בלי הכנסה אמיתית החישובים נשענים על ההערכה שלך. אפשר לצלם את התלוש או את שורת המשכורת בעו״ש.",
      actions: [{ kind: "prefill", label: "רשום משכורת", text: `משכורת נטו ${d.profile.expectedNetIncome} נכנסה החודש` }],
      weight: 60,
    });
  }

  if (isCurrent && s.count > 0 && Math.max(s.income, d.profile?.expectedNetIncome ?? 0) > 0) {
    const sts = safeToSpend(d, month, today);
    if (sts.left < 0) {
      out.push({
        id: "over",
        tone: "bad",
        icon: "alert",
        title: `חרגת מהתוכנית ב-${ils(-sts.left)}`,
        body: "כל שקל מעכשיו בא על חשבון החיסכון או המינוס. עד סוף החודש: רק הכרחי.",
        weight: 95,
      });
    } else if (sts.pace > 1.15 && day > 5) {
      out.push({
        id: "pace",
        tone: "bad",
        icon: "trend",
        title: `אתה מוציא ${Math.round((sts.pace - 1) * 100)}% מהר מהתוכנית`,
        body: `בקצב הזה ייגמר לך המשתנה לפני סוף החודש. נשאר ${ils(sts.perDay)} ליום.`,
        weight: 85,
      });
    } else if (sts.pace > 0 && sts.pace < 0.85 && day > 7) {
      out.push({
        id: "pace-good",
        tone: "good",
        icon: "check",
        title: "אתה מתחת לקצב התכנון",
        body: `מצוין. אם תשמור על זה, יישאר לך בערך ${ils(sts.left - sts.perDay * sts.daysLeft * 0.7)} נוסף להעביר לחיסכון בסוף החודש.`,
        weight: 40,
      });
    }
  }

  const unsorted = (d.months[month]?.txns ?? []).filter((t) => t.kind === "expense" && (t.category === "other" || (t.category === "transfers" && !t.note)));
  if (unsorted.length >= 3) {
    const sumU = unsorted.reduce((a, t) => a + t.amount, 0);
    out.push({
      id: "unsorted",
      tone: "info",
      icon: "spark",
      title: `${unsorted.length} תנועות בלי הסבר (${ils(sumU)})`,
      body: "העברות ביט ו'אחר' מסתירות לאן הכסף הולך. דקה של סיווג — והניתוח והדוח נהיים מדויקים.",
      actions: [{ kind: "go", to: "activity", label: "לסווג" }],
      weight: 58,
    });
  }

  // the same bill charged twice in one month
  const billCats = new Set(["subscriptions", "telecom", "insurance", "utilities", "fitness", "education"]);
  const seenBills = new Map<string, number>();
  for (const t of d.months[month]?.txns ?? []) {
    if (t.kind !== "expense" || !(billCats.has(t.category) || t.fixedId)) continue;
    if (t.installment && t.installment.total > 1) continue;
    const k = `${normalizeMerchant(t.merchant)}|${Math.round(t.amount)}`;
    seenBills.set(k, (seenBills.get(k) ?? 0) + 1);
  }
  for (const [k, n] of seenBills) {
    if (n < 2) continue;
    const [name, amt] = k.split("|");
    out.push({
      id: `double-${k}`,
      tone: "bad",
      icon: "alert",
      title: `חיוב כפול? ${name} ${ils(Number(amt))} × ${n}`,
      body: "אותו חשבון באותו סכום חויב יותר מפעם אחת החודש. אם זו טעות — שיחה לשירות הלקוחות מחזירה את הכסף.",
      actions: [{ kind: "go", to: "activity", label: "לבדוק" }],
      weight: 88,
    });
  }

  // income lower than usual
  const bInc = baseline(d, month, 3).income;
  if (!isCurrent && bInc > 0 && s.income > 0 && s.income < bInc * 0.85) {
    out.push({
      id: "income-drop",
      tone: "info",
      icon: "coins",
      title: `ההכנסה ירדה ל-${ils(s.income)}`,
      body: `בדרך כלל ${ils(bInc)}. אם זה זמני (חופשה, מילואים, בונוס שלא חזר) — כדאי שגם ההוצאות של החודש הבא ירדו בהתאם.`,
      weight: 62,
    });
  }

  for (const a of anomalies(d, month).slice(0, 2)) {
    out.push({
      id: `anom-${a.category}`,
      tone: "bad",
      icon: "trend",
      title: `${catLabel(a.category)}: ${ils(a.now)} החודש`,
      body: a.usual > 0 ? `בדרך כלל ${ils(a.usual)}. זה פי ${a.ratio.toFixed(1)}.` : "קטגוריה שלא הייתה בחודשים הקודמים.",
      actions: [{ kind: "go", to: "activity", label: "הראה לי" }],
      weight: 80,
    });
  }

  for (const p of priceChanges(d, month).slice(0, 2)) {
    out.push({
      id: `price-${p.name}`,
      tone: "bad",
      icon: "alert",
      title: `${p.name} התייקר: ${ils(p.from)} ← ${ils(p.to)}`,
      body: `תוספת של ${ils((p.to - p.from) * 12)} בשנה. שיחה אחת לשימור לקוחות בדרך כלל מחזירה את המחיר.`,
      actions: [
        { kind: "go", to: "plan", label: "בדיקת מחיר בשוק" },
        ...(p.fixedId ? [{ kind: "update-fixed" as const, label: `לעדכן ל-${ils(p.to)}`, fixedId: p.fixedId, amount: p.to }] : []),
      ],
      weight: 78,
    });
  }

  for (const r of detectRecurring(d, month).slice(0, 2)) {
    out.push({
      id: `rec-${r.key}`,
      tone: "hot",
      icon: "repeat",
      title: `נראה כמו הוצאה קבועה: ${r.merchant}`,
      body: `בערך ${ils(r.avg)} ${r.every === 2 ? "כל חודשיים" : "בכל חודש"} (${r.months} חיובים). הוספה לקבועות משפרת את התחזית ומזכירה לך לבדוק אם עוד צריך.`,
      actions: [{ kind: "add-fixed", label: "הוסף לקבועות", merchant: r.merchant, amount: Math.round(r.avg), category: r.category, every: r.every }],
      weight: 70,
    });
  }

  for (const l of leaks(d, month).slice(0, 1)) {
    out.push({
      id: `leak-${l.category}`,
      tone: "info",
      icon: "drop",
      title: `${l.count} קניות קטנות ב${catLabel(l.category)} = ${ils(l.total)}`,
      body: `ממוצע ${ils(l.avg)} לקנייה. בקצב הזה ${ils(l.yearly)} בשנה — ואם היה מושקע, כ-${ils(l.in10y)} בעוד 10 שנים.`,
      weight: 55,
    });
  }

  for (const b of budgetLines(d, month).filter((x) => x.state !== "ok").slice(0, 2)) {
    out.push({
      id: `budget-${b.category}`,
      tone: b.state === "over" ? "bad" : "info",
      icon: "alert",
      title: b.state === "over" ? `חרגת מתקציב ${catLabel(b.category)}` : `${catLabel(b.category)} בדרך לחריגה`,
      body: `${ils(b.spent)} מתוך ${ils(b.limit)}${b.state === "watch" ? `. צפי לסוף החודש: ${ils(b.projected)}` : ""}.`,
      weight: b.state === "over" ? 75 : 50,
    });
  }

  const plans = installmentPlans(d, month);
  if (plans.length) {
    const next = installmentLoad(plans, addMonths(month, 1), 1)[0];
    const total = plans.reduce((a, p) => a + p.remainingAmount, 0);
    out.push({
      id: "inst",
      tone: "info",
      icon: "calendar",
      title: `${ils(total)} כבר מחויבים בתשלומים`,
      body: `${plans.length} עסקאות פתוחות. בחודש הבא ייצאו ${ils(next.amount)} עוד לפני שקנית משהו.`,
      actions: [{ kind: "go", to: "plan", label: "פירוט" }],
      weight: 45,
    });
  }

  for (const c of d.commitments.filter((x) => x.month === month && x.status === "open")) {
    const chk = checkCommitment(c, d);
    if (chk.spent === undefined) continue;
    const left = (c.targetAmount ?? 0) - chk.spent;
    out.push({
      id: `commit-${c.id}`,
      tone: left >= 0 ? "good" : "bad",
      icon: "shield",
      title: `ההתחייבות שלך: ${c.text}`,
      body: left >= 0 ? `עד עכשיו ${ils(chk.spent)} — נשאר מרווח של ${ils(left)}.` : `כבר ${ils(chk.spent)} — חריגה של ${ils(-left)}.`,
      weight: 65,
    });
  }

  const prev = addMonths(currentMonth(), -1);
  if (isCurrent && d.months[prev]?.txns.length && !d.reports[prev]) {
    out.push({
      id: "report",
      tone: "hot",
      icon: "spark",
      title: `הדוח של ${monthName(prev, false)} מוכן להפקה`,
      body: "ציון, מה לחתוך, מה לשמור ו-3 צעדים לחודש הזה.",
      actions: [{ kind: "go", to: "advisor", label: "לדוח" }],
      weight: 90,
    });
  }

  const b = baseline(d, month, 3);
  const nw = netWorth(d.accounts);
  if (d.accounts.length && b.spend > 0 && nw.liquid < b.spend * 3) {
    out.push({
      id: "ef",
      tone: "info",
      icon: "shield",
      title: `כרית ביטחון: ${(nw.liquid / b.spend).toFixed(1)} חודשים`,
      body: `היעד הוא לפחות 3 חודשי הוצאה (${ils(b.spend * 3)}) בכסף נזיל — קרן כספית או פיקדון.`,
      weight: 35,
    });
  }

  const target = d.profile?.savingsTarget ?? 0;
  if (!isCurrent && s.income > 0 && s.savingsRate * 100 >= target && target > 0) {
    out.push({
      id: "sr-good",
      tone: "good",
      icon: "check",
      title: `חסכת ${Math.round(s.savingsRate * 100)}% מההכנסה`,
      body: `מעל היעד שלך (${target}%). העבר את העודף להשקעה לפני שהוא נעלם.`,
      weight: 50,
    });
  }

  return out.sort((a, b2) => b2.weight - a.weight);
}
