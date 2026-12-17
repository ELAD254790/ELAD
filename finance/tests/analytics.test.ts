import { describe, expect, it } from "vitest";
import {
  baseline,
  detectRecurring,
  findDuplicate,
  futureValue,
  healthScore,
  installmentLoad,
  installmentPlans,
  leaks,
  matchesFixed,
  monthSummary,
  priceChanges,
  safeToSpend,
  summarize,
  yearsToFreedom,
  anomalies,
  budgetLines,
  similar,
  forecastMonth,
  netWorth,
} from "../src/lib/analytics";
import { emptyData } from "../src/lib/store";
import type { AppData, FixedExpense, Txn } from "../src/lib/types";
import { addMonths, daysInMonth, monthDiff } from "../src/lib/format";
import { guessCategory, normalizeMerchant } from "../src/lib/categories";
import { parseJsonLoose } from "../src/lib/platform";

let n = 0;
const tx = (p: Partial<Txn>): Txn => ({
  id: `t${n++}`,
  date: "2026-11-10",
  amount: 100,
  kind: "expense",
  merchant: "שופרסל",
  category: "groceries",
  source: "manual",
  createdAt: n,
  ...p,
});

function withTxns(txns: Txn[], patch: Partial<AppData> = {}): AppData {
  const d = { ...emptyData(), ...patch };
  for (const t of txns) {
    const m = t.date.slice(0, 7);
    d.months[m] ??= { id: `m-${m}`, month: m, txns: [], updatedAt: 0 };
    d.months[m].txns.push(t);
  }
  return d;
}

describe("format helpers", () => {
  it("adds months across years", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-05", -17)).toBe("2024-12");
    expect(monthDiff("2026-10", "2027-02")).toBe(4);
    expect(daysInMonth("2028-02")).toBe(29);
  });
});

describe("categories", () => {
  it("guesses common Israeli merchants", () => {
    expect(guessCategory("שופרסל דיל רמת גן")).toBe("groceries");
    expect(guessCategory("WOLT TEL AVIV")).toBe("delivery");
    expect(guessCategory("פז חברת נפט 4521")).toBe("transport");
    expect(guessCategory("NETFLIX.COM")).toBe("subscriptions");
    expect(guessCategory("קפה קפה דיזנגוף")).toBe("dining");
    expect(guessCategory("משהו לא מוכר")).toBeNull();
  });
  it("normalizes merchant text", () => {
    expect(normalizeMerchant("  WOLT*  Tel-Aviv 123456 ")).toBe("wolt tel aviv");
  });
});

describe("summarize", () => {
  it("separates income, spend, refunds, investments and transfers", () => {
    const s = summarize(
      [
        tx({ kind: "income", amount: 12000, category: "salary", merchant: "משכורת" }),
        tx({ amount: 500 }),
        tx({ amount: 80, kind: "refund" }),
        tx({ amount: 1000, kind: "investment", category: "invest" }),
        tx({ amount: 3000, kind: "transfer", category: "internal" }),
        tx({ amount: 200, category: "dining", merchant: "ארומה" }),
      ],
      "2026-11",
    );
    expect(s.income).toBe(12000);
    expect(s.spend).toBe(620);
    expect(s.invest).toBe(1000);
    expect(s.net).toBe(12000 - 620 - 1000);
    expect(s.byCategory.groceries).toBe(420);
    expect(s.byNecessity.want).toBe(200);
    expect(s.byNecessity.save).toBe(1000);
    expect(s.daily[9]).toBe(620);
    expect(s.savingsRate).toBeCloseTo((12000 - 620) / 12000);
  });
});

describe("shared expenses", () => {
  it("counts only the person's share", () => {
    const s = summarize([tx({ amount: 300, category: "dining", share: 0.5 }), tx({ amount: 100, category: "dining" })], "2026-11");
    expect(s.spend).toBe(250);
    expect(s.byCategory.dining).toBe(250);
  });
});

describe("fixed expenses and safe to spend", () => {
  const rent: FixedExpense = { id: "f1", name: "שכירות", amount: 4000, category: "housing", kind: "rent", frequency: "monthly", essential: true, active: true };
  const phone: FixedExpense = { id: "f2", name: "פרטנר", amount: 50, category: "telecom", kind: "bill", frequency: "monthly", essential: true, active: true };

  it("matches a charge to a fixed expense by name and amount", () => {
    expect(matchesFixed(tx({ merchant: "פרטנר תקשורת", amount: 55, category: "telecom" }), phone)).toBe(true);
    expect(matchesFixed(tx({ merchant: "פרטנר תקשורת", amount: 400, category: "telecom" }), phone)).toBe(false);
  });

  it("computes money left and per-day allowance", () => {
    const d = withTxns(
      [
        tx({ date: "2026-11-01", kind: "income", amount: 15000, category: "salary", merchant: "משכורת" }),
        tx({ date: "2026-11-02", amount: 4000, merchant: "שכירות", category: "housing", fixedId: "f1" }),
        tx({ date: "2026-11-05", amount: 1000 }),
      ],
      {
        fixed: [rent, phone],
        profile: { name: "", household: 1, savingsTarget: 20, tone: "honest", values: "", employment: "employee", onboarded: true, createdAt: 0, expectedNetIncome: 15000 },
      },
    );
    const s = safeToSpend(d, "2026-11", "2026-11-11");
    expect(s.income).toBe(15000);
    expect(s.fixedRemaining).toBe(50);
    expect(s.savingsGoal).toBe(3000);
    // 15000 - 5000 spent - 0 invested - 3000 still to save - 50 fixed still due
    expect(s.left).toBe(6950);
    expect(s.daysLeft).toBe(20);
    expect(s.perDay).toBeCloseTo(347.5);
  });
});

describe("patterns", () => {
  it("detects steady recurring merchants not yet tracked", () => {
    const d = withTxns([
      tx({ date: "2026-09-03", merchant: "NETFLIX.COM", amount: 55, category: "subscriptions" }),
      tx({ date: "2026-10-03", merchant: "NETFLIX.COM", amount: 55, category: "subscriptions" }),
      tx({ date: "2026-11-03", merchant: "NETFLIX.COM", amount: 59, category: "subscriptions" }),
      tx({ date: "2026-11-04", merchant: "חנות חד פעמית", amount: 300, category: "shopping" }),
    ]);
    const r = detectRecurring(d, "2026-11");
    expect(r.map((x) => x.merchant)).toEqual(["NETFLIX.COM"]);
    expect(r[0].months).toBe(3);
  });

  it("does not treat frequent habits as bills, and spots bimonthly bills", () => {
    const wolt = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [5, 9, 14, 20].map((dd) => tx({ date: `${m}-${dd}`, merchant: "Wolt", amount: 100, category: "delivery" })));
    const elec = ["2026-07", "2026-09", "2026-11"].map((m) => tx({ date: `${m}-15`, merchant: "חברת החשמל", amount: 420, category: "utilities" }));
    const r = detectRecurring(withTxns([...wolt, ...elec]), "2026-11", 6);
    expect(r.map((x) => x.merchant)).toEqual(["חברת החשמל"]);
    expect(r[0].every).toBe(2);
  });

  it("matches merchants by whole words, not prefixes", () => {
    expect(similar("ביט", "ביטוח בריאות")).toBe(false);
    expect(similar("שופרסל", "שופרסל דיל")).toBe(true);
    expect(similar("NETFLIX.COM", "Netflix")).toBe(true);
    expect(similar("פרטנר תקשורת בע\"מ", "פרטנר")).toBe(true);
  });

  it("flags fixed bills that went up", () => {
    const phone: FixedExpense = { id: "f2", name: "פרטנר", amount: 50, category: "telecom", kind: "bill", frequency: "monthly", essential: true, active: true };
    const d = withTxns(
      [
        tx({ date: "2026-10-09", merchant: "פרטנר", amount: 50, category: "telecom", fixedId: "f2" }),
        tx({ date: "2026-11-09", merchant: "פרטנר", amount: 65, category: "telecom", fixedId: "f2" }),
      ],
      { fixed: [phone] },
    );
    const p = priceChanges(d, "2026-11");
    expect(p).toHaveLength(1);
    expect(p[0].from).toBe(50);
    expect(p[0].to).toBe(65);
  });

  it("tracks open installment plans and future load", () => {
    const d = withTxns([
      tx({ date: "2026-10-15", merchant: "KSP", amount: 250, category: "shopping", installment: { index: 2, total: 6 } }),
      tx({ date: "2026-11-15", merchant: "KSP", amount: 250, category: "shopping", installment: { index: 3, total: 6 } }),
    ]);
    const plans = installmentPlans(d, "2026-11");
    expect(plans).toHaveLength(1);
    expect(plans[0].remaining).toBe(3);
    expect(plans[0].remainingAmount).toBe(750);
    expect(plans[0].endMonth).toBe("2027-02");
    const load = installmentLoad(plans, "2026-12", 4);
    expect(load.map((x) => x.amount)).toEqual([250, 250, 250, 0]);
  });

  it("finds category spikes against the recent baseline", () => {
    const base = ["2026-08", "2026-09", "2026-10"].map((m) => tx({ date: `${m}-10`, amount: 400, category: "delivery", merchant: "וולט" }));
    const d = withTxns([...base, tx({ date: "2026-11-10", amount: 1200, category: "delivery", merchant: "וולט" })]);
    expect(baseline(d, "2026-11").byCategory.delivery).toBe(400);
    const a = anomalies(d, "2026-11");
    expect(a[0].category).toBe("delivery");
    expect(a[0].ratio).toBe(3);
  });

  it("spots small frequent leaks", () => {
    const list = Array.from({ length: 12 }, (_, i) => tx({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, amount: 18, category: "dining", merchant: "ארומה" }));
    const l = leaks(withTxns(list), "2026-11");
    expect(l[0].category).toBe("dining");
    expect(l[0].count).toBe(12);
    expect(l[0].total).toBe(216);
  });

  it("detects duplicates across overlapping screenshots", () => {
    const pool = [tx({ date: "2026-11-10", amount: 89.9, merchant: "שופרסל דיל" })];
    expect(findDuplicate({ date: "2026-11-11", amount: 89.9, merchant: "שופרסל" }, pool)).not.toBeNull();
    expect(findDuplicate({ date: "2026-11-11", amount: 89, merchant: "שופרסל" }, pool)).toBeNull();
  });
});

describe("budgets", () => {
  it("projects month-end spend and states", () => {
    const d = withTxns([tx({ date: "2026-11-05", amount: 600, category: "dining", merchant: "מסעדה" })], { budgets: { dining: 800 } });
    const lines = budgetLines(d, "2026-11", "2026-11-10");
    expect(lines[0].spent).toBe(600);
    expect(lines[0].state).toBe("watch");
  });
});

describe("money maths", () => {
  it("future value matches the closed form", () => {
    expect(futureValue(0, 100, 0, 1)).toBe(1200);
    expect(futureValue(1000, 0, 0.12, 1)).toBeCloseTo(1000 * 1.01 ** 12, 6);
    expect(futureValue(0, 1000, 0.06, 10)).toBeCloseTo(163879.35, 0);
  });
  it("years to financial freedom", () => {
    expect(yearsToFreedom(3_000_000, 0, 10000)).toBe(0);
    const y = yearsToFreedom(0, 5000, 10000, 0.05);
    expect(y).not.toBeNull();
    expect(y!).toBeGreaterThan(25);
    expect(y!).toBeLessThan(35);
    expect(yearsToFreedom(0, 0, 10000)).toBeNull();
  });
  it("health score stays in range with no data", () => {
    const h = healthScore(emptyData(), "2026-11");
    expect(h.score).toBeGreaterThanOrEqual(0);
    expect(h.score).toBeLessThanOrEqual(100);
    expect(h.parts).toHaveLength(6);
  });
  it("month summary of an empty month is zero", () => {
    expect(monthSummary(emptyData(), "2026-11").spend).toBe(0);
  });
});

describe("json parsing", () => {
  it("accepts fenced and wrapped JSON", () => {
    expect(parseJsonLoose<{ a: number }>('```json\n{"a":1}\n```').a).toBe(1);
    expect(parseJsonLoose<number[]>("here you go: [1,2,3] thanks")).toEqual([1, 2, 3]);
  });
});

describe("forecast and net worth", () => {
  it("builds next month from income, fixed, installments and typical spending", () => {
    const rent: FixedExpense = { id: "f1", name: "שכירות", amount: 4000, category: "housing", kind: "rent", frequency: "monthly", essential: true, active: true };
    const months = ["2026-09", "2026-10", "2026-11"];
    const txns = months.flatMap((m) => [
      tx({ date: `${m}-01`, amount: 4000, category: "housing", merchant: "שכירות", fixedId: "f1" }),
      tx({ date: `${m}-10`, amount: 2000, category: "groceries" }),
      tx({ date: `${m}-10`, kind: "income", amount: 12000, category: "salary", merchant: "משכורת" }),
    ]);
    txns.push(tx({ date: "2026-11-15", amount: 300, merchant: "KSP", category: "shopping", installment: { index: 2, total: 5 } }));
    const d = withTxns(txns, {
      fixed: [rent],
      profile: { name: "", household: 1, savingsTarget: 10, tone: "honest", values: "", employment: "employee", onboarded: true, createdAt: 0 },
    });
    const f = forecastMonth(d, "2026-12");
    expect(f.income).toBe(12000);
    expect(f.fixed).toBe(4000);
    expect(f.installments).toBe(300);
    expect(f.savingsGoal).toBe(1200);
    // baseline spend = (6000*2 + 6300)/3 = 6100; minus fixed 4000 and installments 300
    expect(f.variable).toBeCloseTo(1800);
    expect(f.left).toBeCloseTo(12000 - 4000 - 300 - 1800 - 1200);
  });

  it("treats an overdrawn checking account as debt", () => {
    const nw = netWorth([
      { id: "a", name: "עו\"ש", type: "checking", balance: -2500, liquid: true, history: [] },
      { id: "b", name: "פיקדון", type: "savings", balance: 10000, liquid: true, history: [] },
    ]);
    expect(nw.liquid).toBe(10000);
    expect(nw.debts).toBe(2500);
    expect(nw.net).toBe(7500);
  });
});

import { toDrafts } from "../src/lib/ai";
describe("reading results", () => {
  it("applies learned rules, flags duplicates and normalises rows", () => {
    const d = withTxns([tx({ id: "old", date: "2026-12-02", merchant: "פרטנר", amount: 69, category: "telecom" })], {
      rules: { "קפה גורמה": { category: "dining", hits: 3, updatedAt: 1 } },
    });
    const r = toDrafts(
      {
        transactions: [
          { date: "2026-12-14", merchant: "קפה גורמה", amount: "42.50", kind: "expense", category: "shopping" },
          { date: "2026-12-14", merchant: "קפה גורמה", amount: 80, kind: "expense", category: "gifts", note: "מתנה לאמא" },
          { date: "2026-12-02", merchant: "פרטנר תקשורת", amount: 69, kind: "expense", category: "telecom" },
          { date: "2026-12-09", merchant: "ZARA", amount: -129, kind: "expense", category: "clothing" },
          { date: "bad", merchant: "X", amount: 0 },
        ],
      },
      d,
      "k",
    );
    expect(r.drafts).toHaveLength(4);
    expect(r.drafts[0].category).toBe("dining");
    expect(r.drafts[0].learned).toBe(true);
    expect(r.drafts[0].amount).toBe(42.5);
    expect(r.drafts[1].category).toBe("gifts");
    expect(r.drafts[2].duplicateOf).toBe("old");
    expect(r.drafts[2].include).toBe(false);
    expect(r.drafts[3].kind).toBe("refund");
    expect(r.drafts[3].amount).toBe(129);
  });
});

import { parseQuick } from "../src/lib/quick";
describe("quick add", () => {
  const now = new Date(2026, 11, 16, 12);
  it("parses amount, place and yesterday", () => {
    const r = parseQuick("45 פלאפל", emptyData(), now);
    expect(r.kind).toBe("txn");
    if (r.kind === "txn") {
      expect(r.txn.amount).toBe(45);
      expect(r.txn.merchant).toBe("פלאפל");
      expect(r.txn.category).toBe("dining");
      expect(r.txn.date).toBe("2026-12-16");
    }
    const y = parseQuick("דלק 230 ₪ אתמול", emptyData(), now);
    expect(y.kind === "txn" && y.txn.date).toBe("2026-12-15");
    expect(y.kind === "txn" && y.txn.category).toBe("transport");
    expect(y.kind === "txn" && y.txn.merchant).toBe("דלק");
  });
  it("hands longer stories to Claude and ignores empty input", () => {
    expect(parseQuick("45 פלאפל ו-120 דלק", emptyData(), now).kind).toBe("ai");
    expect(parseQuick("פלאפל", emptyData(), now).kind).toBe("none");
  });
  it("uses learned rules first", () => {
    const d = emptyData();
    d.rules["הקיוסק של משה"] = { category: "groceries", hits: 2, updatedAt: 1 };
    const r = parseQuick("12.5 הקיוסק של משה", d, now);
    expect(r.kind === "txn" && r.txn.category).toBe("groceries");
    expect(r.kind === "txn" && r.txn.amount).toBe(12.5);
  });
});

import { closeStreak, noSpendDays, achievements } from "../src/lib/fun";
describe("small wins", () => {
  it("counts no-spend days ignoring fixed bills", () => {
    const d = withTxns([
      tx({ date: "2026-12-02", amount: 50 }),
      tx({ date: "2026-12-03", amount: 4000, fixedId: "f1", merchant: "שכירות", category: "housing" }),
      tx({ date: "2026-12-05", amount: 20 }),
    ]);
    expect(noSpendDays(d, "2026-12", "2026-12-06")).toEqual({ days: 4, of: 6 });
  });
  it("achievements and streak start empty", () => {
    const d = emptyData();
    expect(closeStreak(d)).toBe(0);
    expect(achievements(d).every((a) => !a.earned)).toBe(true);
  });
});

import { buildInsights } from "../src/lib/insights";
describe("insights", () => {
  it("flags a bill charged twice in a month", () => {
    const d = withTxns([
      tx({ date: "2026-11-03", merchant: "NETFLIX.COM", amount: 55, category: "subscriptions" }),
      tx({ date: "2026-11-04", merchant: "NETFLIX.COM", amount: 55, category: "subscriptions" }),
    ]);
    const ins = buildInsights(d, "2026-11");
    expect(ins.some((i) => i.id.startsWith("double-"))).toBe(true);
  });
});

import { critique } from "../src/lib/critique";
import { findRule } from "../src/lib/memory";
describe("built-in critique", () => {
  it("puts fees in must, regret-heavy spending in must, valued spending in protect", () => {
    const months = ["2026-09", "2026-10", "2026-11"];
    const txns = months.flatMap((m) => [
      tx({ date: `${m}-01`, kind: "income", amount: 12000, category: "salary", merchant: "משכורת" }),
      tx({ date: `${m}-05`, amount: 40, category: "fees", merchant: "עמלה" }),
      ...Array.from({ length: 10 }, (_, i) => tx({ date: `${m}-${String(i + 3).padStart(2, "0")}`, amount: 110, category: "delivery", merchant: "Wolt", worth: i < 6 ? ("regret" as const) : undefined })),
      tx({ date: `${m}-20`, amount: 900, category: "travel", merchant: "Booking" }),
      tx({ date: `${m}-21`, amount: 2000, category: "groceries", merchant: "שופרסל" }),
    ]);
    const d = withTxns(txns, { profile: { name: "", household: 1, savingsTarget: 20, tone: "honest", values: "טיולים בחו״ל", employment: "employee", onboarded: true, createdAt: 0 } });
    const c = critique(d);
    const byCat = Object.fromEntries(c.items.map((i) => [i.category, i]));
    expect(byCat.fees.tier).toBe("must");
    expect(byCat.delivery.tier).toBe("must");
    expect(byCat.travel.tier).toBe("protect");
    expect(byCat.delivery.reasons.join(" ")).toContain("חבל על הכסף");
    expect(c.totals.must).toBeGreaterThan(0);
  });
});

describe("merchant memory", () => {
  it("recognises a branch of a remembered chain and aliases", () => {
    const d = emptyData();
    d.rules["שופרסל"] = { category: "groceries", hits: 3, updatedAt: 1 };
    d.rules["המספרה של אבי"] = { category: "personal_care", hits: 1, updatedAt: 1, aliases: ["avi hair"] };
    expect(findRule(d, "שופרסל דיל רמת גן 123")?.rule.category).toBe("groceries");
    expect(findRule(d, "AVI HAIR")?.rule.category).toBe("personal_care");
    expect(findRule(d, "ביט")).toBeNull();
  });
});

import { brandForms } from "../src/lib/categories";
import { searchCategories } from "../src/components/CategoryPicker";
describe("search across languages", () => {
  it("finds a business by its Hebrew or English spelling", () => {
    expect(brandForms("וולט")).toContain("wolt");
    expect(brandForms("WOLT TLV")).toContain("וולט tlv");
    const d = emptyData();
    d.rules["וולט"] = { category: "delivery", hits: 2, updatedAt: 1 };
    expect(findRule(d, "WOLT")?.rule.category).toBe("delivery");
  });
  it("category search ignores number-only keywords and finds by business", () => {
    const ids = searchCategories("וולט").map((c) => c.id);
    expect(ids[0]).toBe("delivery");
    expect(ids).not.toContain("telecom");
    expect(searchCategories("ארנונה").map((c) => c.id)).toContain("housing");
  });
});

import { evaluate, suggestChallenges } from "../src/lib/challenges";
import { upcomingBills } from "../src/lib/analytics";
describe("challenges", () => {
  it("tracks a no-delivery week from the transactions and breaks on a slip", () => {
    const d = withTxns([
      ...Array.from({ length: 12 }, (_, i) => tx({ date: `2026-11-${String(i * 2 + 1).padStart(2, "0")}`, amount: 90, category: "delivery", merchant: "Wolt" })),
    ]);
    d.challenges = [{ id: "c1", type: "no_delivery_week", start: "2026-12-01", end: "2026-12-07", baseline: 200, createdAt: 0 }];
    expect(evaluate(d, d.challenges[0], "2026-12-04").status).toBe("active");
    expect(evaluate(d, d.challenges[0], "2026-12-09").status).toBe("won");
    d.months["2026-12"] = { month: "2026-12", txns: [tx({ date: "2026-12-05", amount: 80, category: "delivery", merchant: "Wolt" })] } as never;
    const s = evaluate(d, d.challenges[0], "2026-12-06");
    expect(s.status).toBe("lost");
    expect(s.line).toContain("Wolt");
  });
  it("suggests the delivery week first for a heavy delivery habit", () => {
    const d = withTxns(Array.from({ length: 20 }, (_, i) => tx({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, amount: 100, category: "delivery", merchant: "Wolt" })));
    const s = suggestChallenges(d, "2026-12-01");
    expect(s.map((x) => x.def.type)).toContain("no_delivery_week");
    expect(s.find((x) => x.def.type === "no_delivery_week")!.saving).toBeGreaterThan(200);
  });
  it("lists upcoming fixed bills inside the window", () => {
    const d = withTxns([]);
    d.fixed = [{ id: "f1", name: "ועד בית", amount: 250, category: "housing", kind: "bill", frequency: "monthly", day: 10, essential: true, active: true }];
    const up = upcomingBills(d, "2026-12-05", 30);
    expect(up.map((u) => u.date)).toEqual(["2026-12-10", "2027-01-10"].filter((x) => x <= "2027-01-04"));
  });
});
