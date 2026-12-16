/* Where the person stands on each principle, from their own data. */
import type { AppData } from "./types";
import { baseline, fixedMonthlyTotal, installmentPlans, leaks, monthsWithData, monthSummary, netWorth } from "./analytics";
import { currentMonth, ils, monthName } from "./format";

export interface Standing {
  ok: boolean | null; // null = not enough data
  text: string;
}

export function standings(d: AppData): Record<string, Standing> {
  const month = currentMonth();
  const b = baseline(d, month, 3);
  const has = b.months.length > 0;
  const income = Math.max(b.income, d.profile?.expectedNetIncome ?? 0);
  const nw = netWorth(d.accounts);
  const out: Record<string, Standing> = {};
  const none: Standing = { ok: null, text: "אין עדיין מספיק נתונים" };

  const investRate = income > 0 ? b.invest / income : 0;
  out["pay-first"] = has ? { ok: investRate >= 0.1, text: `מופקד לחיסכון: ${Math.round(investRate * 100)}% מההכנסה בממוצע` } : none;

  const ef = b.spend > 0 ? nw.liquid / b.spend : 0;
  out.emergency = has && d.accounts.length ? { ok: ef >= 3, text: `${ef.toFixed(1)} חודשי הוצאה בכסף נזיל` } : { ok: null, text: "הוסף חשבונות כדי לבדוק" };

  const consumer = d.accounts.filter((a) => a.type === "loan" || a.type === "other_debt").reduce((a, x) => a + x.balance, 0) + nw.overdraft;
  const fees = b.byCategory.fees ?? 0;
  out.debt = has || d.accounts.length ? { ok: consumer === 0 && fees < 20, text: consumer ? `חוב צרכני/מינוס: ${ils(consumer)}` : fees ? `עמלות וריביות: ${ils(fees)} בחודש` : "בלי חוב צרכני ובלי ריביות" } : none;

  const fixed = fixedMonthlyTotal(d.fixed, month);
  out.fixed = d.fixed.length && income ? { ok: fixed / income <= 0.5, text: `קבועות: ${Math.round((fixed / income) * 100)}% מההכנסה` } : { ok: null, text: "הגדר הוצאות קבועות כדי לבדוק" };

  const all = Object.values(d.months).flatMap((m) => m.txns);
  const rated = all.filter((t) => t.worth);
  const regret = rated.filter((t) => t.worth === "regret");
  out.conscious = rated.length >= 5 ? { ok: regret.length / rated.length < 0.25, text: `${regret.length} מתוך ${rated.length} הוצאות שדירגת — „חבל על הכסף”` } : { ok: null, text: "דרג כמה הוצאות „היה שווה?”" };

  const ms = monthsWithData(d).filter((m) => m < month);
  if (ms.length >= 4) {
    const first = ms.slice(0, 2).map((m) => monthSummary(d, m));
    const last = ms.slice(-2).map((m) => monthSummary(d, m));
    const avg = (a: typeof first, f: (s: (typeof first)[0]) => number) => a.reduce((x, s) => x + f(s), 0) / a.length;
    const dInc = avg(last, (s) => s.income) - avg(first, (s) => s.income);
    const dSpend = avg(last, (s) => s.spend) - avg(first, (s) => s.spend);
    out.creep = { ok: dSpend <= Math.max(0, dInc) * 0.5 + 100, text: `מאז ${monthName(ms[0])}: הכנסה ${dInc >= 0 ? "+" : "−"}${ils(Math.abs(dInc))}, הוצאה ${dSpend >= 0 ? "+" : "−"}${ils(Math.abs(dSpend))} בחודש` };
  } else out.creep = { ok: null, text: "צריך 4 חודשים של נתונים" };

  const lk = leaks(d, ms[ms.length - 1] ?? month);
  out.leaks = has ? { ok: lk.length === 0, text: lk.length ? `${lk[0].count} קניות קטנות ב-${ils(lk[0].total)} בחודש האחרון` : "לא נמצאו דליפות בולטות" } : none;

  const plans = installmentPlans(d, month);
  out.installments = has ? { ok: plans.length <= 1, text: plans.length ? `${plans.length} עסקאות פתוחות, ${ils(plans.reduce((a, p) => a + p.remainingAmount, 0))} עוד לשלם` : "אין תשלומים פתוחים" } : none;

  const invested = d.accounts.some((a) => ["brokerage", "gemel", "hishtalmut", "pension"].includes(a.type));
  out.index = d.accounts.length ? { ok: invested, text: invested ? `השקעות וחיסכון ארוך טווח: ${ils(nw.invested + nw.longTerm)}` : "אין עדיין חשבון השקעות" } : { ok: null, text: "הוסף חשבונות כדי לבדוק" };

  const feeAcc = d.accounts.filter((a) => a.feeBalance !== undefined || a.feeDeposit !== undefined);
  const high = feeAcc.filter((a) => (a.feeBalance ?? 0) > (a.type === "pension" ? 0.2 : 0.6) || (a.feeDeposit ?? 0) > 1.6);
  out.fees = feeAcc.length ? { ok: high.length === 0, text: high.length ? `דמי ניהול גבוהים ב: ${high.map((a) => a.name).join(", ")}` : "דמי הניהול שהזנת סבירים" } : { ok: null, text: "הזן דמי ניהול בחשבונות" };

  const hasHish = d.accounts.some((a) => a.type === "hishtalmut");
  const slip = Object.values(d.months).map((m) => m.payslip).filter(Boolean).pop();
  out.hishtalmut = d.accounts.length || slip ? { ok: hasHish || !!slip?.hishtalmutEmployer, text: hasHish || slip?.hishtalmutEmployer ? "יש קרן השתלמות" : "לא נמצאה קרן השתלמות" } : none;

  out.tax = slip?.creditPoints !== undefined ? { ok: null, text: `בתלוש: ${slip.creditPoints} נקודות זיכוי — בדוק שזה כל מה שמגיע לך` } : { ok: null, text: "העלה תלוש כדי לבדוק" };

  const sr = income > 0 && has ? (b.income - b.spend) / Math.max(b.income, 1) : NaN;
  out.rate = Number.isFinite(sr) ? { ok: sr >= (d.profile?.savingsTarget ?? 15) / 100, text: `שיעור החיסכון שלך: ${Math.round(sr * 100)}%` } : none;
  out["rule-503020"] = has
    ? (() => {
        const s = monthSummary(d, b.months[0]);
        const tot = s.byNecessity.need + s.byNecessity.want + s.byNecessity.save;
        return tot ? { ok: s.byNecessity.save / tot >= 0.15, text: `צרכים ${Math.round((s.byNecessity.need / tot) * 100)}% · רצונות ${Math.round((s.byNecessity.want / tot) * 100)}% · חיסכון ${Math.round((s.byNecessity.save / tot) * 100)}%` } : none;
      })()
    : none;
  return out;
}
