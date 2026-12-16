/* Small wins worth noticing: no-spend days, streaks, achievements. */
import type { AppData } from "./types";
import { addMonths, currentMonth, daysInMonth, monthOf, parseDate, todayStr } from "./format";
import { monthSummary, monthsWithData, netWorth, baseline } from "./analytics";

/** Days this month with no variable spending (fixed bills don't count). */
export function noSpendDays(d: AppData, month = currentMonth(), today = todayStr()): { days: number; of: number } {
  const isCur = monthOf(today) === month;
  const upto = isCur ? parseDate(today).getDate() : daysInMonth(month);
  const spent = new Set<number>();
  for (const t of d.months[month]?.txns ?? []) {
    if (t.kind !== "expense" || t.fixedId) continue;
    spent.add(parseDate(t.date).getDate());
  }
  let n = 0;
  for (let i = 1; i <= upto; i++) if (!spent.has(i)) n++;
  return { days: n, of: upto };
}

/** Consecutive months, ending last month, that have both data and a report. */
export function closeStreak(d: AppData): number {
  let m = addMonths(currentMonth(), -1);
  let n = 0;
  while (d.reports[m] && (d.months[m]?.txns.length ?? 0) > 0) {
    n++;
    m = addMonths(m, -1);
  }
  return n;
}

export interface Achievement {
  id: string;
  title: string;
  hint: string;
  earned: boolean;
}

export function achievements(d: AppData): Achievement[] {
  const months = monthsWithData(d);
  const txCount = Object.values(d.months).reduce((a, m) => a + m.txns.length, 0);
  const sums = months.filter((m) => m < currentMonth()).map((m) => monthSummary(d, m));
  const target = (d.profile?.savingsTarget ?? 20) / 100;
  const b = baseline(d, currentMonth(), 3);
  const nw = netWorth(d.accounts);
  const ef = b.spend > 0 ? nw.liquid / b.spend : 0;
  const kept = d.commitments.filter((c) => c.status === "kept").length;
  const reports = Object.values(d.reports);
  const rated = Object.values(d.months).flatMap((m) => m.txns).filter((t) => t.worth).length;
  const list: Achievement[] = [
    { id: "first", title: "צעד ראשון", hint: "להוסיף את התנועות הראשונות", earned: txCount > 0 },
    { id: "hundred", title: "100 תנועות", hint: "לתעד 100 תנועות", earned: txCount >= 100 },
    { id: "three", title: "שלושה חודשים", hint: "3 חודשים מתועדים", earned: months.length >= 3 },
    { id: "year", title: "שנה שלמה", hint: "12 חודשים מתועדים", earned: months.length >= 12 },
    { id: "report", title: "מול המראה", hint: "להפיק דוח חודשי ראשון", earned: reports.length > 0 },
    { id: "a-grade", title: "ציון A", hint: "לקבל A בדוח חודשי", earned: reports.some((r) => r.grade.startsWith("A")) },
    { id: "target", title: "עמדתי ביעד", hint: "לחסוך לפחות את יעד החיסכון בחודש שלם", earned: sums.some((s) => s.income > 0 && s.savingsRate >= target) },
    { id: "positive", title: "שלושה ירוקים", hint: "3 חודשים ברצף עם עודף", earned: sums.length >= 3 && sums.slice(-3).every((s) => s.net > 0) },
    { id: "cushion", title: "כרית ביטחון", hint: "3 חודשי הוצאה בכסף נזיל", earned: ef >= 3 },
    { id: "investor", title: "משקיע", hint: "הפקדה לחיסכון או השקעה", earned: sums.some((s) => s.invest > 0) || (d.months[currentMonth()] ? monthSummary(d, currentMonth()).invest > 0 : false) },
    { id: "promise", title: "איש של מילה", hint: "לעמוד בהתחייבות חודשית", earned: kept > 0 },
    { id: "honest", title: "כנות עצמית", hint: "לדרג 20 הוצאות „היה שווה?”", earned: rated >= 20 },
    { id: "fixed", title: "יודע מה יוצא", hint: "להגדיר הוצאות קבועות", earned: d.fixed.length >= 3 },
    { id: "goal", title: "יש מטרה", hint: "להגדיר יעד חיסכון", earned: d.goals.length > 0 },
    { id: "goal-done", title: "יעד הושג", hint: "להשלים יעד", earned: d.goals.some((g) => g.saved >= g.target && g.target > 0) },
  ];
  return list;
}
