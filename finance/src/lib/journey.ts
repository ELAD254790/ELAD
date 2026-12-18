/* The road to a portfolio goal ("להגיע לתיק השקעות של 100 אלף"): where you are, when you arrive at the
   pace you actually keep, and which change moves the date most. */
import type { AppData, Goal, Txn } from "./types";
import { allTxns, futureValue, monthSummary, monthsWithData, netWorth } from "./analytics";
import { critique } from "./critique";
import { addMonths, currentMonth, todayStr } from "./format";
import { catLabel } from "./categories";

export const DEFAULT_RATE = 0.06; // a broad stock index over the long run, before tax; not a promise

/** "להגיע לתיק השקעות של 100 אלף" → 100000. Reads the person's own words; null when there is no amount. */
export function goalFromWords(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.replace(/,/g, "");
  const k = t.match(/(\d+(?:\.\d+)?)\s*(?:אלף|אלפים|k|K|א׳|אל״ש)/);
  if (k) return Math.round(Number(k[1]) * 1000);
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:מיליון|מליון)/);
  if (m) return Math.round(Number(m[1]) * 1_000_000);
  const n = t.match(/\d{5,8}/);
  return n ? Number(n[0]) : null;
}

/** Does the person's text speak about investing (so the goal is a portfolio, not a purchase)? */
export function wantsPortfolio(text: string | undefined): boolean {
  return !!text && /השקע|תיק|מניות|קרן|מדד|פורטפוליו|invest|portfolio/i.test(text);
}

export function portfolioGoal(d: AppData): Goal | null {
  return d.goals.find((g) => g.kind === "portfolio") ?? null;
}

const invested = (t: Txn) => t.kind === "investment";

/** What is in the portfolio now: the amount last set by hand, plus everything invested since; or the investment accounts. */
export function currentValue(d: AppData, g: Goal): { value: number; since: number; from: "goal" | "accounts" } {
  const nw = netWorth(d.accounts);
  if (!g.saved && nw.invested > 0) return { value: nw.invested, since: 0, from: "accounts" };
  const since = allTxns(d)
    .filter((t) => invested(t) && (!g.savedAt || t.date > g.savedAt))
    .reduce((a, t) => a + t.amount, 0);
  return { value: g.saved + since, since, from: "goal" };
}

/** The pace the person actually keeps: average invested per month over the last complete months (or this month, if that is all there is). */
export function investPace(d: AppData): { monthly: number; months: number } {
  const cur = currentMonth();
  const done = monthsWithData(d).filter((m) => m < cur).slice(-3);
  if (done.length) {
    const total = done.reduce((a, m) => a + monthSummary(d, m).invest, 0);
    return { monthly: total / done.length, months: done.length };
  }
  return { monthly: monthSummary(d, cur).invest, months: monthSummary(d, cur).invest > 0 ? 1 : 0 };
}

/** Months until `start` growing with `monthly` deposits reaches `target` (null if never within 60 years). */
export function monthsTo(target: number, start: number, monthly: number, rate: number): number | null {
  if (start >= target) return 0;
  if (monthly <= 0 && rate <= 0) return null;
  for (let n = 1; n <= 720; n++) if (futureValue(start, monthly, rate, n / 12) >= target) return n;
  return null;
}

export interface Lever {
  label: string;
  monthly: number;
  monthsSooner: number;
  category?: string;
}

export interface Journey {
  goal: Goal;
  target: number;
  current: number;
  since: number;
  from: "goal" | "accounts";
  monthly: number;
  monthlyFrom: "plan" | "history" | "none";
  paceMonths: number; // how many months the pace is based on
  rate: number;
  share: number;
  monthsLeft: number | null;
  eta: string | null; // YYYY-MM
  ageAt: number | null;
  milestones: { value: number; reached: boolean; eta: string | null }[];
  levers: Lever[];
  path: { label: string; value: number }[]; // projected value by year, for the chart
}

/** Everything the journey card needs, in one pure calculation. `extra` adds known future money (a discharge grant). */
export function journey(d: AppData, g: Goal, extra: { amount: number; month: string; label: string }[] = []): Journey {
  const rate = g.rate ?? DEFAULT_RATE;
  const { value: current, since, from } = currentValue(d, g);
  const pace = investPace(d);
  const monthly = g.monthly ?? pace.monthly;
  const monthlyFrom = g.monthly !== undefined ? "plan" : pace.months ? "history" : "none";
  const now = currentMonth();
  const months = (start: number, m: number, target = g.target) => {
    // future lump sums: simulate month by month so a grant in 14 months counts from then
    if (!extra.length) return monthsTo(target, start, m, rate);
    let v = start;
    for (let n = 0; n <= 720; n++) {
      if (v >= target) return n;
      const month = addMonths(now, n);
      for (const e of extra) if (e.month === month) v += e.amount;
      v = v * (1 + rate / 12) + m;
    }
    return null;
  };
  const monthsLeft = months(current, monthly);
  const eta = monthsLeft === null ? null : addMonths(now, monthsLeft);
  const age = d.profile?.age;
  const ageAt = age && monthsLeft !== null ? Math.floor(age + monthsLeft / 12) : null;
  const marks = [10_000, 25_000, 50_000, 75_000, 100_000, 250_000, 500_000, 1_000_000].filter((v) => v < g.target);
  const milestones = [...marks.slice(-4), g.target].map((v) => {
    const n = months(current, monthly, v);
    return { value: v, reached: current >= v, eta: n === null ? null : addMonths(now, n) };
  });
  // what moves the date: the critique's savings, each turned into months sooner
  const levers: Lever[] = [];
  if (monthsLeft !== null || monthly <= 0) {
    const c = critique(d);
    for (const it of c.items.filter((x) => x.saving >= 20 && x.tier !== "protect").slice(0, 6)) {
      const n = months(current, monthly + it.saving);
      const sooner = monthsLeft !== null && n !== null ? monthsLeft - n : n !== null ? Infinity : 0;
      if (sooner > 0) levers.push({ label: `${it.tier === "must" ? "לעצור" : "לצמצם"} ${catLabel(it.category)}`, monthly: it.saving, monthsSooner: sooner, category: it.category });
    }
    const plus = Math.max(250, Math.round(((d.profile?.expectedNetIncome ?? 0) * 0.05) / 50) * 50);
    const n = months(current, monthly + plus);
    if (n !== null && (monthsLeft === null || monthsLeft - n > 0)) levers.push({ label: `להשקיע ${plus.toLocaleString("he-IL")} ₪ יותר בחודש`, monthly: plus, monthsSooner: monthsLeft === null ? Infinity : monthsLeft - n });
  }
  levers.sort((a, b) => b.monthsSooner - a.monthsSooner);
  const years = Math.min(40, Math.max(3, Math.ceil(((monthsLeft ?? 120) + 12) / 12)));
  const path = Array.from({ length: years + 1 }, (_, y) => {
    let v = current;
    for (let n = 0; n < y * 12; n++) {
      const month = addMonths(now, n);
      for (const e of extra) if (e.month === month) v += e.amount;
      v = v * (1 + rate / 12) + monthly;
    }
    return { label: String(Number(now.slice(0, 4)) + y), value: Math.round(v) };
  });
  return {
    goal: g,
    target: g.target,
    current,
    since,
    from,
    monthly,
    monthlyFrom,
    paceMonths: pace.months,
    rate,
    share: Math.min(1, current / Math.max(1, g.target)),
    monthsLeft,
    eta,
    ageAt,
    milestones,
    levers: levers.slice(0, 4),
    path,
  };
}

export function newPortfolioGoal(target: number, saved: number): Goal {
  return {
    id: `g${Date.now().toString(36)}`,
    name: `תיק השקעות של ${target.toLocaleString("he-IL")} ₪`,
    target,
    saved,
    savedAt: todayStr(),
    priority: 1,
    kind: "portfolio",
    createdAt: Date.now(),
  };
}

/** Money moved to the person's own investments but saved as a plain transfer ("העברה לחשבון אחר — השקעות"). */
const INVEST_WORDS = /השקע|תיק|מסחר|ברוקר|גמל להשקעה|קרן כספית|מניות|מדד|s&p|etf|ibi|אקסלנס|מיטב|פסגות|אלטשולר|אינטראקטיב|interactive|דיסקונט טרייד|ספארק|blink|בלינק|פפר אינווסט|invest/i;
export function looksLikeInvesting(t: Txn): boolean {
  if (t.kind !== "transfer" && !(t.kind === "expense" && ["other", "transfers"].includes(t.category))) return false;
  return INVEST_WORDS.test(`${t.merchant} ${t.raw ?? ""} ${t.note ?? ""}`);
}
