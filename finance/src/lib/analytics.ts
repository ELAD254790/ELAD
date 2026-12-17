/* Deterministic money maths: everything here is instant and needs no AI. */
import type { Account, AppData, Commitment, FixedExpense, Txn } from "./types";
import { CAT, normalizeMerchant } from "./categories";
import { addMonths, daysInMonth, monthDiff, monthOf, pad, parseDate, sum, todayStr, currentMonth } from "./format";

// --------------------------------------------------------------------------- basics

export function allTxns(d: AppData): Txn[] {
  const out: Txn[] = [];
  for (const m of Object.values(d.months)) out.push(...m.txns);
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  return out;
}

export function monthTxns(d: AppData, month: string): Txn[] {
  return d.months[month]?.txns ?? [];
}

export function monthsWithData(d: AppData): string[] {
  return Object.values(d.months)
    .filter((m) => m.txns.length > 0 || m.payslip)
    .map((m) => m.month)
    .sort();
}

/** Signed spend contribution: expenses add, refunds subtract. */
export function spendValue(t: Txn): number {
  const mine = t.share !== undefined && t.share >= 0 && t.share <= 1 ? t.share : 1;
  if (t.kind === "expense") return t.amount * mine;
  if (t.kind === "refund") return -t.amount * mine;
  return 0;
}

export interface Summary {
  income: number;
  spend: number; // expenses minus refunds
  invest: number;
  net: number; // what is left: income - spend - invest
  savingsRate: number; // (income - spend) / income; investing counts as saving
  byCategory: Record<string, number>;
  byNecessity: { need: number; want: number; save: number };
  fixed: number; // spend linked to fixed expenses
  variable: number;
  count: number;
  daily: number[]; // index = day-1
  topMerchants: { name: string; total: number; count: number; category: string }[];
  incomeBy: Record<string, number>;
}

export function summarize(txns: Txn[], month?: string, fixed: FixedExpense[] = []): Summary {
  const byCategory: Record<string, number> = {};
  const incomeBy: Record<string, number> = {};
  const byNecessity = { need: 0, want: 0, save: 0 };
  const merchants = new Map<string, { name: string; total: number; count: number; category: string }>();
  const days = month ? daysInMonth(month) : 31;
  const daily = new Array(days).fill(0);
  const fixedIds = new Set(fixed.map((f) => f.id));
  let income = 0,
    spend = 0,
    invest = 0,
    fixedSpend = 0,
    count = 0;
  for (const t of txns) {
    if (t.kind === "transfer") continue;
    count++;
    if (t.kind === "income") {
      income += t.amount;
      incomeBy[t.category] = (incomeBy[t.category] ?? 0) + t.amount;
      continue;
    }
    if (t.kind === "investment") {
      invest += t.amount;
      byNecessity.save += t.amount;
      continue;
    }
    const v = spendValue(t);
    spend += v;
    byCategory[t.category] = (byCategory[t.category] ?? 0) + v;
    const nec = t.necessity ?? CAT[t.category]?.necessity ?? "want";
    if (nec === "save") byNecessity.save += v;
    else byNecessity[nec] += v;
    if (t.fixedId && (fixedIds.size === 0 || fixedIds.has(t.fixedId))) fixedSpend += v;
    const day = parseDate(t.date).getDate();
    if (day >= 1 && day <= days) daily[day - 1] += v;
    const key = normalizeMerchant(t.merchant) || t.merchant;
    const m = merchants.get(key) ?? { name: t.merchant, total: 0, count: 0, category: t.category };
    m.total += v;
    m.count++;
    merchants.set(key, m);
  }
  const topMerchants = [...merchants.values()].filter((m) => m.total > 0).sort((a, b) => b.total - a.total);
  return {
    income,
    spend,
    invest,
    net: income - spend - invest,
    savingsRate: income > 0 ? (income - spend) / income : 0,
    byCategory,
    byNecessity,
    fixed: fixedSpend,
    variable: spend - fixedSpend,
    count,
    daily,
    topMerchants,
    incomeBy,
  };
}

export function monthSummary(d: AppData, month: string): Summary {
  return summarize(monthTxns(d, month), month, d.fixed);
}

/** Average summary numbers over up to `n` previous months that have data. */
export function baseline(d: AppData, month: string, n = 3) {
  const have = new Set(monthsWithData(d));
  const months: string[] = [];
  for (let i = 1; i <= 12 && months.length < n; i++) {
    const m = addMonths(month, -i);
    if (have.has(m)) months.push(m);
  }
  const sums = months.map((m) => monthSummary(d, m));
  const avg = (f: (s: Summary) => number) => (sums.length ? sum(sums, f) / sums.length : 0);
  const cats: Record<string, number> = {};
  for (const s of sums) for (const [c, v] of Object.entries(s.byCategory)) cats[c] = (cats[c] ?? 0) + v / sums.length;
  return {
    months,
    income: avg((s) => s.income),
    spend: avg((s) => s.spend),
    invest: avg((s) => s.invest),
    savingsRate: avg((s) => s.savingsRate),
    byCategory: cats,
  };
}

// --------------------------------------------------------------------------- fixed expenses

export function monthlyEquivalent(f: Pick<FixedExpense, "amount" | "frequency">): number {
  switch (f.frequency) {
    case "bimonthly":
      return f.amount / 2;
    case "quarterly":
      return f.amount / 3;
    case "yearly":
      return f.amount / 12;
    default:
      return f.amount;
  }
}

export function fixedMonthlyTotal(fixed: FixedExpense[], month?: string): number {
  return sum(
    fixed.filter((f) => f.active && (!f.endDate || !month || f.endDate >= month)),
    monthlyEquivalent,
  );
}

/** Is a fixed expense due in a given month (bi-monthly/quarterly/yearly bills are not every month)? */
export function isDueIn(f: FixedExpense, month: string, anchorMonth?: string): boolean {
  if (!f.active) return false;
  if (f.endDate && f.endDate < month) return false;
  if (f.frequency === "monthly") return true;
  const step = f.frequency === "bimonthly" ? 2 : f.frequency === "quarterly" ? 3 : 12;
  if (!anchorMonth) return true;
  const [ya, ma] = anchorMonth.split("-").map(Number);
  const [y, m] = month.split("-").map(Number);
  const diff = (y - ya) * 12 + (m - ma);
  return ((diff % step) + step) % step === 0;
}

/** Same merchant? Whole-word containment ("שופרסל" ~ "שופרסל דיל") but not prefixes ("ביט" ≠ "ביטוח"). */
export function similar(a: string, b: string): boolean {
  const x = normalizeMerchant(a);
  const y = normalizeMerchant(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const st = short.split(" ").filter((w) => w.length >= 2);
  const lt = new Set(long.split(" "));
  if (st.length && st.every((w) => lt.has(w)) && short.length >= 3) return true;
  // long distinctive names may appear glued to other text ("NETFLIXCOM", "שופרסלדיל")
  return short.length >= 6 && long.includes(short);
}

/** Does this transaction look like this fixed expense? */
export function matchesFixed(t: Txn, f: FixedExpense): boolean {
  if (t.fixedId) return t.fixedId === f.id;
  if (t.kind !== "expense" && t.kind !== "investment") return false;
  const names = [f.name, f.provider ?? "", ...(f.matchHints ?? [])].filter(Boolean);
  const nameHit = names.some((n) => similar(t.merchant, n) || (t.raw ? similar(t.raw, n) : false));
  if (!nameHit) return false;
  return Math.abs(t.amount - f.amount) <= Math.max(15, f.amount * 0.35);
}

export interface FixedStatus {
  fixed: FixedExpense;
  due: boolean;
  paid: number; // amount matched this month
  txns: Txn[];
  state: "paid" | "pending" | "not_due";
}

export function fixedStatus(d: AppData, month: string): FixedStatus[] {
  const txns = monthTxns(d, month);
  const anchors = fixedAnchors(d);
  return d.fixed
    .filter((f) => f.active)
    .map((f) => {
      const matched = txns.filter((t) => matchesFixed(t, f));
      const paid = sum(matched, (t) => t.amount);
      const due = isDueIn(f, month, anchors[f.id]);
      return { fixed: f, due, paid, txns: matched, state: paid > 0 ? "paid" : due ? "pending" : "not_due" } as FixedStatus;
    });
}

/** First month a non-monthly fixed expense was seen, to place its cycle. */
function fixedAnchors(d: AppData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of allTxns(d)) {
    if (!t.fixedId) continue;
    const m = monthOf(t.date);
    if (!out[t.fixedId] || m < out[t.fixedId]) out[t.fixedId] = m;
  }
  return out;
}

// --------------------------------------------------------------------------- safe to spend

export interface SafeToSpend {
  month: string;
  income: number;
  incomeIsExpected: boolean;
  savingsGoal: number;
  savedSoFar: number;
  fixedRemaining: number;
  spent: number;
  left: number; // money that can still be spent this month without breaking the plan
  daysLeft: number;
  perDay: number;
  pace: number; // spent vs plan at this point of the month; >1 = ahead of plan (bad)
  planVariable: number; // money planned for variable spending this month
}

export function safeToSpend(d: AppData, month = currentMonth(), today = todayStr()): SafeToSpend {
  const s = monthSummary(d, month);
  const expected = d.profile?.expectedNetIncome ?? 0;
  const incomeIsExpected = s.income < expected * 0.9;
  const income = Math.max(s.income, expected);
  const target = (d.profile?.savingsTarget ?? 15) / 100;
  const savingsGoal = income * target;
  const status = fixedStatus(d, month);
  const fixedRemaining = sum(
    status.filter((x) => x.state === "pending"),
    (x) => x.fixed.amount,
  );
  const fixedPlanned = sum(
    status.filter((x) => x.due),
    (x) => x.fixed.amount,
  );
  const days = daysInMonth(month);
  const isCurrent = monthOf(today) === month;
  const dayNum = isCurrent ? parseDate(today).getDate() : month < monthOf(today) ? days : 0;
  const daysLeft = Math.max(1, days - dayNum + 1);
  const savingsStill = Math.max(0, savingsGoal - s.invest);
  const left = income - s.spend - s.invest - savingsStill - fixedRemaining;
  const planVariable = Math.max(0, income - savingsGoal - fixedPlanned);
  const variableSpent = s.spend - sum(
    status.filter((x) => x.state === "paid"),
    (x) => x.paid,
  );
  const expectedByNow = planVariable * (dayNum / days);
  return {
    month,
    income,
    incomeIsExpected,
    savingsGoal,
    savedSoFar: s.invest,
    fixedRemaining,
    spent: s.spend,
    left,
    daysLeft,
    perDay: left / daysLeft,
    pace: expectedByNow > 0 ? variableSpent / expectedByNow : 0,
    planVariable,
  };
}

// --------------------------------------------------------------------------- patterns

export interface RecurringCandidate {
  key: string;
  merchant: string;
  category: string;
  avg: number; // per charge
  months: number;
  last: string;
  every: 1 | 2; // months between charges
}

/** Merchants charged in several recent months with a steady amount, not yet tracked as fixed. */
export function detectRecurring(d: AppData, upTo = currentMonth(), window = 4): RecurringCandidate[] {
  const groups = new Map<string, { merchant: string; category: string; byMonth: Map<string, number>; count: number; last: string }>();
  const first = addMonths(upTo, -(window - 1));
  for (const t of allTxns(d)) {
    const m = monthOf(t.date);
    if (m < first || m > upTo) continue;
    if (t.kind !== "expense") continue;
    if (t.fixedId) continue;
    if (t.installment && t.installment.total > 1) continue;
    if (d.fixed.some((f) => matchesFixed({ ...t, fixedId: undefined }, f))) continue;
    const key = normalizeMerchant(t.merchant);
    if (!key) continue;
    const g = groups.get(key) ?? { merchant: t.merchant, category: t.category, byMonth: new Map(), count: 0, last: t.date };
    g.byMonth.set(m, (g.byMonth.get(m) ?? 0) + t.amount);
    g.count++;
    if (t.date > g.last) g.last = t.date;
    groups.set(key, g);
  }
  const out: RecurringCandidate[] = [];
  for (const [key, g] of groups) {
    const vals = [...g.byMonth.values()];
    if (vals.length < 2) continue;
    // a bill or subscription is charged about once per cycle; many purchases a month are habits, not bills
    if (g.count / vals.length > 1.5) continue;
    const avg = sum(vals, (v) => v) / vals.length;
    const spread = Math.max(...vals) - Math.min(...vals);
    const steady = spread <= Math.max(10, avg * 0.2);
    const typical = ["subscriptions", "telecom", "insurance", "fitness", "utilities", "housing", "education", "debt"].includes(g.category);
    if (steady || typical) {
      const ms = [...g.byMonth.keys()].sort();
      const gaps = ms.slice(1).map((m2, i) => {
        const [y1, m1] = ms[i].split("-").map(Number);
        const [y2, mm2] = m2.split("-").map(Number);
        return (y2 - y1) * 12 + (mm2 - m1);
      });
      const every = gaps.length && gaps.every((x) => x === 2) ? 2 : 1;
      out.push({ key, merchant: g.merchant, category: g.category, avg, months: vals.length, last: g.last, every });
    }
  }
  return out.sort((a, b) => b.avg - a.avg);
}

export interface PriceChange {
  name: string;
  from: number;
  to: number;
  month: string;
  fixedId?: string;
}

/** Fixed bills that got more expensive compared with their previous charge or the stored price. */
export function priceChanges(d: AppData, month = currentMonth()): PriceChange[] {
  const out: PriceChange[] = [];
  const txns = allTxns(d);
  for (const f of d.fixed.filter((x) => x.active)) {
    const hits = txns.filter((t) => matchesFixed(t, f)).sort((a, b) => (a.date < b.date ? 1 : -1));
    if (!hits.length) continue;
    const latest = hits[0];
    if (monthOf(latest.date) < addMonths(month, -1)) continue;
    const prev = hits.find((t) => monthOf(t.date) < monthOf(latest.date));
    const base = prev ? prev.amount : f.amount;
    if (latest.amount > base * 1.05 && latest.amount - base >= 3) {
      out.push({ name: f.name, from: base, to: latest.amount, month: monthOf(latest.date), fixedId: f.id });
    }
  }
  return out;
}

export interface Anomaly {
  category: string;
  now: number;
  usual: number;
  ratio: number;
}

export function anomalies(d: AppData, month: string): Anomaly[] {
  const b = baseline(d, month, 3);
  if (!b.months.length) return [];
  const s = monthSummary(d, month);
  const out: Anomaly[] = [];
  for (const [c, v] of Object.entries(s.byCategory)) {
    const usual = b.byCategory[c] ?? 0;
    if (v - usual >= 150 && (usual === 0 ? v >= 400 : v / usual >= 1.35)) out.push({ category: c, now: v, usual, ratio: usual ? v / usual : Infinity });
  }
  return out.sort((a, b) => b.now - b.usual - (a.now - a.usual));
}

export interface Leak {
  category: string;
  count: number;
  total: number;
  avg: number;
  yearly: number;
  in10y: number; // if invested instead, at 5% real
}

const LEAK_CATS = ["dining", "delivery", "transfers", "shopping", "entertainment", "personal_care", "cash", "subscriptions", "clothing"];

/** Frequent small purchases that add up. */
export function leaks(d: AppData, month: string): Leak[] {
  const txns = monthTxns(d, month).filter((t) => t.kind === "expense" && LEAK_CATS.includes(t.category) && t.amount <= 120);
  const by = new Map<string, Txn[]>();
  for (const t of txns) by.set(t.category, [...(by.get(t.category) ?? []), t]);
  const out: Leak[] = [];
  for (const [category, list] of by) {
    if (list.length < 4) continue;
    const total = sum(list, spendValue);
    if (total < 150) continue;
    const yearly = total * 12;
    out.push({ category, count: list.length, total, avg: total / list.length, yearly, in10y: futureValue(0, total, 0.05, 10) });
  }
  return out.sort((a, b) => b.total - a.total);
}

export interface InstallmentPlan {
  merchant: string;
  amount: number; // per payment
  index: number;
  total: number;
  remaining: number; // payments left after the latest seen
  remainingAmount: number;
  endMonth: string;
  lastMonth: string;
}

/** Open installment plans (תשלומים) — money already committed for future months. */
export function installmentPlans(d: AppData, asOf = currentMonth()): InstallmentPlan[] {
  const plans = new Map<string, InstallmentPlan>();
  for (const t of allTxns(d)) {
    const i = t.installment;
    if (!i || i.total < 2 || t.kind !== "expense") continue;
    const key = `${normalizeMerchant(t.merchant)}|${i.total}|${Math.round(t.amount)}`;
    const m = monthOf(t.date);
    const cur = plans.get(key);
    // project from the latest seen payment
    if (!cur || i.index > cur.index) {
      const remaining = Math.max(0, i.total - i.index);
      plans.set(key, {
        merchant: t.merchant,
        amount: t.amount,
        index: i.index,
        total: i.total,
        remaining,
        remainingAmount: remaining * t.amount,
        endMonth: addMonths(m, remaining),
        lastMonth: m,
      });
    }
  }
  return [...plans.values()].filter((p) => p.remaining > 0 && p.endMonth >= asOf).sort((a, b) => b.remainingAmount - a.remainingAmount);
}

/** Money already promised to installment plans, per future month. */
export function installmentLoad(plans: InstallmentPlan[], from: string, months = 12): { month: string; amount: number }[] {
  const out: { month: string; amount: number }[] = [];
  for (let i = 0; i < months; i++) {
    const m = addMonths(from, i);
    const amount = sum(
      plans.filter((p) => m > p.lastMonth && m <= p.endMonth),
      (p) => p.amount,
    );
    out.push({ month: m, amount });
  }
  return out;
}

export function weekdaySpend(txns: Txn[]): number[] {
  const out = new Array(7).fill(0);
  for (const t of txns) {
    if (t.kind !== "expense") continue;
    if (t.fixedId) continue;
    out[parseDate(t.date).getDay()] += spendValue(t);
  }
  return out;
}

// --------------------------------------------------------------------------- wealth

const LIABILITY: Account["type"][] = ["loan", "mortgage", "other_debt"];
export const isLiability = (a: Account) => LIABILITY.includes(a.type);

export function netWorth(accounts: Account[]) {
  const overdraft = sum(accounts.filter((a) => !isLiability(a) && a.balance < 0), (a) => -a.balance);
  const assets = sum(accounts.filter((a) => !isLiability(a) && a.balance > 0), (a) => a.balance);
  const debts = sum(accounts.filter(isLiability), (a) => a.balance) + overdraft;
  const liquid = sum(accounts.filter((a) => !isLiability(a) && a.liquid && a.balance > 0), (a) => a.balance);
  const longTerm = sum(accounts.filter((a) => ["pension", "hishtalmut", "gemel"].includes(a.type)), (a) => a.balance);
  const invested = sum(accounts.filter((a) => ["brokerage", "crypto", "money_market"].includes(a.type)), (a) => a.balance);
  return { assets, debts, net: assets - debts, liquid, longTerm, invested, overdraft };
}

/** Net worth at the end of each month, from balance histories (last known value carried forward). */
export function netWorthHistory(accounts: Account[], months: number, to = currentMonth()) {
  const out: { month: string; net: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(to, -i);
    const end = `${m}-31`;
    let net = 0;
    let any = false;
    for (const a of accounts) {
      const pts = [...(a.history ?? [])].filter((p) => p.date <= end).sort((x, y) => (x.date < y.date ? 1 : -1));
      const v = pts[0]?.balance;
      if (v === undefined) continue;
      any = true;
      net += isLiability(a) ? -v : v;
    }
    out.push({ month: m, net: any ? net : NaN });
  }
  return out;
}

/** Future value of a lump sum plus monthly deposits, monthly compounding. */
export function futureValue(start: number, monthly: number, annualRate: number, years: number): number {
  const r = annualRate / 12;
  const n = Math.round(years * 12);
  if (r === 0) return start + monthly * n;
  const g = (1 + r) ** n;
  return start * g + monthly * ((g - 1) / r);
}

export function projectionSeries(start: number, monthly: number, annualRate: number, years: number) {
  const out: { year: number; value: number; contributed: number }[] = [];
  for (let y = 0; y <= years; y++) out.push({ year: y, value: futureValue(start, monthly, annualRate, y), contributed: start + monthly * 12 * y });
  return out;
}

/** Years until invested money covers yearly spending at a 4% withdrawal rate. */
export function yearsToFreedom(current: number, monthlySaving: number, monthlySpend: number, realReturn = 0.05): number | null {
  const target = monthlySpend * 12 * 25;
  if (current >= target) return 0;
  if (monthlySaving <= 0) return null;
  for (let m = 1; m <= 12 * 70; m++) {
    if (futureValue(current, monthlySaving, realReturn, m / 12) >= target) return m / 12;
  }
  return null;
}

/** Yearly fee cost and its 20-year drag for a long-term account. */
export function feeDrag(a: Account, years = 20) {
  const fb = (a.feeBalance ?? 0) / 100;
  const fd = (a.feeDeposit ?? 0) / 100;
  const monthly = a.monthlyContribution ?? 0;
  const gross = 0.05;
  const withFees = futureValue(a.balance, monthly * (1 - fd), gross - fb, years);
  const noFees = futureValue(a.balance, monthly, gross, years);
  return { yearly: a.balance * fb + monthly * 12 * fd, lost: noFees - withFees };
}

// --------------------------------------------------------------------------- budgets

export interface BudgetLine {
  category: string;
  limit: number;
  spent: number;
  projected: number;
  ratio: number;
  state: "ok" | "watch" | "over";
}

export function budgetLines(d: AppData, month: string, today = todayStr()): BudgetLine[] {
  const s = monthSummary(d, month);
  const days = daysInMonth(month);
  const isCurrent = monthOf(today) === month;
  const frac = isCurrent ? parseDate(today).getDate() / days : 1;
  return Object.entries(d.budgets)
    .filter(([, limit]) => limit > 0)
    .map(([category, limit]) => {
      const spent = s.byCategory[category] ?? 0;
      const projected = frac > 0 ? (isCurrent && frac < 1 ? spent + (spent / Math.max(frac, 0.15)) * (1 - frac) * 0.9 : spent) : spent;
      const ratio = spent / limit;
      const state: BudgetLine["state"] = spent > limit ? "over" : projected > limit * 1.02 ? "watch" : "ok";
      return { category, limit, spent, projected, ratio, state };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

/** Suggest a budget per category from recent months (rounded up to a sensible step). */
export function suggestBudgets(d: AppData, month = currentMonth()): Record<string, number> {
  const b = baseline(d, month, 3);
  const out: Record<string, number> = {};
  for (const [c, v] of Object.entries(b.byCategory)) {
    if (v < 50) continue;
    const step = v > 2000 ? 100 : 50;
    out[c] = Math.ceil((v * 0.95) / step) * step;
  }
  return out;
}

// --------------------------------------------------------------------------- commitments

export function checkCommitment(c: Commitment, d: AppData): { spent?: number; kept?: boolean } {
  if (!c.category || !c.targetAmount) return {};
  const s = monthSummary(d, c.month);
  const spent = s.byCategory[c.category] ?? 0;
  return { spent, kept: spent <= c.targetAmount };
}

// --------------------------------------------------------------------------- health score

export interface HealthPart {
  key: string;
  label: string;
  score: number; // 0-100
  weight: number;
  value: string;
  tip: string;
}

const lerp = (x: number, x0: number, x1: number, y0: number, y1: number) => {
  if (x <= x0) return y0;
  if (x >= x1) return y1;
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
};

export function healthScore(d: AppData, month = currentMonth()): { score: number; parts: HealthPart[] } {
  const have = monthsWithData(d).filter((m) => m <= month);
  const recent = have.slice(-3);
  const sums = recent.map((m) => monthSummary(d, m));
  const avgIncome = sums.length ? sum(sums, (s) => s.income) / sums.length : d.profile?.expectedNetIncome ?? 0;
  const avgSpend = sums.length ? sum(sums, (s) => s.spend) / sums.length : 0;
  const avgInvest = sums.length ? sum(sums, (s) => s.invest) / sums.length : 0;
  const income = Math.max(avgIncome, 1);
  const sr = sums.length ? (avgIncome - avgSpend) / income : 0;
  const nw = netWorth(d.accounts);
  const efMonths = avgSpend > 0 ? nw.liquid / avgSpend : 0;
  const fixedRatio = fixedMonthlyTotal(d.fixed, month) / income;
  const consumerDebt = sum(d.accounts.filter((a) => a.type === "loan" || a.type === "other_debt"), (a) => a.balance) + nw.overdraft;
  const feesPaid = sum(sums, (s) => s.byCategory.fees ?? 0) / Math.max(1, sums.length);
  const investRate = avgInvest / income;
  const hasLongTerm = d.accounts.some((a) => ["pension", "hishtalmut", "gemel", "brokerage"].includes(a.type));

  const parts: HealthPart[] = [
    {
      key: "savings",
      label: "שיעור חיסכון",
      weight: 25,
      score: Math.round(lerp(sr, 0, 0.25, 0, 100)),
      value: sums.length ? `${Math.round(sr * 100)}%` : "אין נתונים",
      tip: sr >= 0.2 ? "מצוין. היעד הבא: להפנות את העודף להשקעה אוטומטית." : "היעד: לפחות 15–20% מההכנסה נשארים בצד כל חודש.",
    },
    {
      key: "emergency",
      label: "כרית ביטחון",
      weight: 20,
      score: Math.round(efMonths >= 6 ? 100 : lerp(efMonths, 0, 3, 0, 70) + (efMonths > 3 ? lerp(efMonths, 3, 6, 0, 30) : 0)),
      value: avgSpend > 0 ? `${efMonths.toFixed(1)} חודשים` : "אין נתונים",
      tip: efMonths >= 3 ? "יש כרית. ודא שהיא בקרן כספית/פיקדון נזיל ולא בעו\"ש." : "בנה 3–6 חודשי הוצאות בכסף נזיל לפני השקעות מסוכנות.",
    },
    {
      key: "fixed",
      label: "עומס הוצאות קבועות",
      weight: 15,
      score: Math.round(lerp(fixedRatio, 0.35, 0.7, 100, 0)),
      value: d.fixed.length ? `${Math.round(fixedRatio * 100)}% מההכנסה` : "לא הוגדרו",
      tip: fixedRatio > 0.5 ? "הקבועות חונקות את הגמישות. שם נמצא החיסכון הכי גדול: טלפון אחד יכול לחסוך כל חודש." : "מבנה הוצאות גמיש. בדוק פעם בשנה מחירים מול מתחרים.",
    },
    {
      key: "debt",
      label: "חובות ועמלות",
      weight: 15,
      score: Math.round(Math.max(0, lerp(consumerDebt / Math.max(income * 12, 1), 0, 0.5, 100, 20) - lerp(feesPaid, 0, 150, 0, 40))),
      value: consumerDebt > 0 ? `${Math.round(consumerDebt).toLocaleString("he-IL")} ₪ חוב` : feesPaid > 0 ? `${Math.round(feesPaid)} ₪ עמלות בחודש` : "נקי",
      tip: consumerDebt > 0 ? "חוב צרכני יקר קודם לכל השקעה. החזר קודם את זה עם הריבית הגבוהה." : "בלי חוב צרכני. שמור על זה, ואל תיכנס למינוס.",
    },
    {
      key: "investing",
      label: "השקעה לטווח ארוך",
      weight: 15,
      score: Math.round(Math.min(100, lerp(investRate, 0, 0.12, 0, 80) + (hasLongTerm ? 20 : 0))),
      value: `${Math.round(investRate * 100)}% מההכנסה`,
      tip: investRate >= 0.1 ? "הכסף עובד בשבילך. שמור על דמי ניהול נמוכים ומסלול מנייתי לטווח ארוך." : "הפקדה חודשית קבועה, גם קטנה, לקרן מחקה מדד היא הצעד עם התשואה הכי גבוהה לזמן שלך.",
    },
    {
      key: "tracking",
      label: "מעקב ושליטה",
      weight: 10,
      score: Math.round(lerp(recent.length, 0, 3, 0, 70) + (Object.keys(d.budgets).length ? 15 : 0) + (d.goals.length ? 15 : 0)),
      value: `${recent.length} חודשים מתועדים`,
      tip: "מה שנמדד משתפר. סגירת חודש קבועה + תקציב + יעד אחד ברור.",
    },
  ];
  const score = Math.round(sum(parts, (p) => p.score * p.weight) / sum(parts, (p) => p.weight));
  return { score, parts };
}

export function gradeFor(score: number): string {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 60) return "C";
  if (score >= 45) return "D";
  return "F";
}

/** Net income per hour of work: the price of things in hours of life. */
export function hourlyRate(d: AppData): number {
  const hours = d.profile?.hoursPerMonth || 182;
  const recent = monthsWithData(d).slice(-3).map((m) => monthSummary(d, m).income);
  const inc = recent.length ? sum(recent, (x) => x) / recent.length : d.profile?.expectedNetIncome ?? 0;
  return inc > 0 ? inc / hours : 0;
}

// --------------------------------------------------------------------------- duplicates

export function findDuplicate(t: Pick<Txn, "date" | "amount" | "merchant">, pool: Txn[]): Txn | null {
  const day = parseDate(t.date).getTime();
  for (const p of pool) {
    if (Math.abs(p.amount - t.amount) > 0.01) continue;
    if (Math.abs(parseDate(p.date).getTime() - day) > 3 * 86400000) continue;
    if (similar(p.merchant, t.merchant) || (p.raw && similar(p.raw, t.merchant))) return p;
  }
  return null;
}

// --------------------------------------------------------------------------- next month

export interface Forecast {
  month: string;
  income: number;
  fixed: number;
  installments: number;
  variable: number; // typical variable spending
  savingsGoal: number;
  left: number; // income - everything planned
  fixedItems: { name: string; amount: number }[];
}

/** What next month looks like before it starts: income, what is already committed, and what is typical. */
export function forecastMonth(d: AppData, month: string): Forecast {
  const b = baseline(d, month, 3);
  const income = Math.max(b.income, d.profile?.expectedNetIncome ?? 0);
  const anchors = fixedAnchors(d);
  const due = d.fixed.filter((f) => isDueIn(f, month, anchors[f.id]));
  const fixed = sum(due, (f) => f.amount);
  const plans = installmentPlans(d, month);
  const installments = installmentLoad(plans, month, 1)[0]?.amount ?? 0;
  // typical variable spend: the baseline minus what was fixed or installments then
  const fixedAvg = fixedMonthlyTotal(d.fixed, month);
  const variable = Math.max(0, b.spend - fixedAvg - installments);
  const savingsGoal = income * ((d.profile?.savingsTarget ?? 15) / 100);
  return {
    month,
    income,
    fixed,
    installments,
    variable,
    savingsGoal,
    left: income - fixed - installments - variable - savingsGoal,
    fixedItems: due.map((f) => ({ name: f.name, amount: f.amount })).sort((a, b2) => b2.amount - a.amount),
  };
}

// --------------------------------------------------------------------------- the year

export interface YearStats {
  year: string;
  months: string[];
  income: number;
  spend: number;
  invest: number;
  savingsRate: number;
  byCategory: [string, number][];
  topMerchants: { name: string; total: number; count: number; category: string }[];
  mostVisited: { name: string; count: number; total: number } | null;
  biggest: Txn | null;
  bestMonth: { month: string; rate: number } | null;
  worstMonth: { month: string; rate: number } | null;
  txCount: number;
  regret: number;
  loved: number;
  smallCoffees: number; // dining purchases under ₪40
  deliveryCount: number;
}

export function yearStats(d: AppData, year: string): YearStats {
  const months = monthsWithData(d).filter((m) => m.startsWith(year));
  const txns = months.flatMap((m) => monthTxns(d, m));
  const s = summarize(txns);
  // a month still in progress cannot be the best or worst one
  const sums = months.map((m) => ({ month: m, s: monthSummary(d, m) })).filter((x) => x.s.income > 0 && x.month !== currentMonth());
  const byRate = [...sums].sort((a, b) => b.s.savingsRate - a.s.savingsRate);
  const visits = [...s.topMerchants].sort((a, b) => b.count - a.count)[0] ?? null;
  const expenses = txns.filter((t) => t.kind === "expense" && !t.fixedId);
  return {
    year,
    months,
    income: s.income,
    spend: s.spend,
    invest: s.invest,
    savingsRate: s.income > 0 ? (s.income - s.spend) / s.income : 0,
    byCategory: Object.entries(s.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]),
    topMerchants: s.topMerchants.slice(0, 10),
    mostVisited: visits ? { name: visits.name, count: visits.count, total: visits.total } : null,
    biggest: expenses.sort((a, b) => b.amount - a.amount)[0] ?? null,
    bestMonth: byRate[0] ? { month: byRate[0].month, rate: byRate[0].s.savingsRate } : null,
    worstMonth: byRate.length > 1 ? { month: byRate[byRate.length - 1].month, rate: byRate[byRate.length - 1].s.savingsRate } : null,
    txCount: txns.length,
    regret: sum(txns.filter((t) => t.worth === "regret"), spendValue),
    loved: sum(txns.filter((t) => t.worth === "worth"), spendValue),
    smallCoffees: txns.filter((t) => t.kind === "expense" && t.category === "dining" && t.amount < 40).length,
    deliveryCount: txns.filter((t) => t.kind === "expense" && t.category === "delivery").length,
  };
}

// --------------------------------------------------------------------------- status over time

export interface OverUnderPoint {
  ratio: number; // + = over plan, − = under plan
  amount: number; // ₪ over (+) or under (−)
  allowed: number; // what the plan allowed for spending
  partial: boolean; // month still running: judged by pace
}

/** How far a month's spending is from the plan (income minus the savings goal). */
export function overUnder(d: AppData, month: string, today = todayStr()): OverUnderPoint | null {
  const s = monthSummary(d, month);
  if (!s.count) return null;
  const income = Math.max(s.income, d.profile?.expectedNetIncome ?? 0);
  if (income <= 0) return null;
  const target = (d.profile?.savingsTarget ?? 15) / 100;
  const allowed = income * (1 - target);
  if (monthOf(today) === month) {
    const st = safeToSpend(d, month, today);
    if (st.pace <= 0) return { ratio: 0, amount: 0, allowed, partial: true };
    const dayFrac = parseDate(today).getDate() / daysInMonth(month);
    return { ratio: st.pace - 1, amount: (st.pace - 1) * st.planVariable * dayFrac, allowed, partial: true };
  }
  return { ratio: (s.spend - allowed) / allowed, amount: s.spend - allowed, allowed, partial: false };
}

export type StatusLevel = "ok" | "edge" | "over";
export function statusOf(ratio: number): StatusLevel {
  return ratio <= -0.03 ? "ok" : ratio <= 0.08 ? "edge" : "over";
}

/** The health score month by month (each month judged on the three months up to it). */
export function indexSeries(d: AppData, months: string[]): { month: string; score: number | null }[] {
  const have = new Set(monthsWithData(d));
  return months.map((m) => ({ month: m, score: have.has(m) ? healthScore(d, m).score : null }));
}

// --------------------------------------------------------------------------- upcoming bills

export interface UpcomingItem {
  date: string; // YYYY-MM-DD
  name: string;
  amount: number;
  kind: "fixed" | "installment" | "income";
  category: string;
  note?: string;
}

/** What is about to be charged (and paid in) in the next `days` days: fixed bills, installments, payday. */
export function upcomingBills(d: AppData, today = todayStr(), days = 30): UpcomingItem[] {
  const end = (() => {
    const x = parseDate(today);
    x.setDate(x.getDate() + days);
    return todayStr(x);
  })();
  const cur = monthOf(today);
  const months = [cur, addMonths(cur, 1)];
  const anchors = fixedAnchors(d);
  const at = (m: string, day: number) => `${m}-${pad(Math.min(day, daysInMonth(m)))}`;
  const out: UpcomingItem[] = [];
  const paidNow = new Map(fixedStatus(d, cur).map((s) => [s.fixed.id, s.paid > 0]));
  for (const f of d.fixed) {
    if (!f.active) continue;
    // the charge day: as set, else as last seen on a statement
    let day = f.day;
    if (!day) {
      const seen = allTxns(d).filter((t) => matchesFixed(t, f)).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (seen) day = parseDate(seen.date).getDate();
    }
    if (!day) continue;
    for (const m of months) {
      if (!isDueIn(f, m, anchors[f.id])) continue;
      if (m === cur && paidNow.get(f.id)) continue;
      const date = at(m, day);
      if (date < today || date > end) continue;
      out.push({ date, name: f.name, amount: f.amount, kind: "fixed", category: f.category, note: f.frequency !== "monthly" ? "לא כל חודש" : undefined });
    }
  }
  for (const p of installmentPlans(d)) {
    if (p.remaining <= 0) continue;
    const last = allTxns(d).find((t) => t.installment && normalizeMerchant(t.merchant) === normalizeMerchant(p.merchant) && monthOf(t.date) === p.lastMonth);
    const day = last ? parseDate(last.date).getDate() : 2;
    for (const m of months) {
      if (m <= p.lastMonth || m > p.endMonth) continue;
      const date = at(m, day);
      if (date < today || date > end) continue;
      const n = p.index + (monthDiff(p.lastMonth, m));
      out.push({ date, name: p.merchant, amount: p.amount, kind: "installment", category: last?.category ?? "shopping", note: `תשלום ${n} מתוך ${p.total}` });
    }
  }
  const payday = d.profile?.payday;
  const income = d.profile?.expectedNetIncome;
  if (payday && income) {
    for (const m of months) {
      const date = at(m, payday);
      if (date >= today && date <= end && !monthTxns(d, m).some((t) => t.kind === "income" && t.category === "salary")) {
        out.push({ date, name: "משכורת", amount: income, kind: "income", category: "salary" });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}
