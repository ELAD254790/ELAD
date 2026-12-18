import { describe, expect, it } from "vitest";
import { emptyData } from "../src/lib/store";
import type { AppData, Txn } from "../src/lib/types";
import { goalFromWords, journey, looksLikeInvesting, monthsTo, newPortfolioGoal, wantsPortfolio } from "../src/lib/journey";
import { dischargeMoney, entitlements, isServicePay, looksLikeSoldier } from "../src/lib/soldier";
import { buildInsights } from "../src/lib/insights";
import { addMonths, currentMonth } from "../src/lib/format";

let n = 0;
const tx = (p: Partial<Txn>): Txn => ({ id: `t${n++}`, date: `${currentMonth()}-05`, amount: 100, kind: "expense", merchant: "x", category: "other", source: "screenshot", createdAt: n, ...p });
function data(txns: Txn[], patch: Partial<AppData> = {}): AppData {
  const d = { ...emptyData(), ...patch };
  for (const t of txns) {
    const m = t.date.slice(0, 7);
    d.months[m] ??= { id: `m-${m}`, month: m, txns: [], updatedAt: 0 };
    d.months[m].txns.push(t);
  }
  return d;
}
const profile = (p: Partial<NonNullable<AppData["profile"]>> = {}) => ({ name: "", household: 1, savingsTarget: 20, tone: "honest" as const, values: "", employment: "employee" as const, onboarded: true, createdAt: 0, ...p });

describe("goal from the person's own words", () => {
  it("reads amounts written in Hebrew", () => {
    expect(goalFromWords("להגיע לתיק השקעות של 100 אלף")).toBe(100_000);
    expect(goalFromWords("חצי מיליון עד גיל 30")).toBeNull();
    expect(goalFromWords("1.5 מיליון")).toBe(1_500_000);
    expect(goalFromWords("250K בתיק")).toBe(250_000);
    expect(goalFromWords("לחסוך 50,000 לדירה")).toBe(50_000);
    expect(wantsPortfolio("להגיע לתיק השקעות של 100 אלף")).toBe(true);
    expect(wantsPortfolio("לחסוך לטיסה")).toBe(false);
  });
});

describe("the journey", () => {
  it("counts months with compound growth", () => {
    expect(monthsTo(100_000, 100_000, 0, 0.06)).toBe(0);
    expect(monthsTo(12_000, 0, 1000, 0)).toBe(12);
    expect(monthsTo(100_000, 0, 0, 0)).toBeNull();
    const n = monthsTo(100_000, 10_000, 2000, 0.06)!;
    expect(n).toBeGreaterThan(36);
    expect(n).toBeLessThan(45);
  });

  it("starts from what is in the portfolio, adds investing since, and finds what brings the date closer", () => {
    const prev = addMonths(currentMonth(), -1);
    const d = data(
      [
        tx({ date: `${prev}-01`, kind: "income", amount: 8000, merchant: "משכורת", category: "salary" }),
        tx({ date: `${prev}-10`, kind: "investment", amount: 2000, merchant: "קופת גמל להשקעה", category: "invest" }),
        ...Array.from({ length: 12 }, (_, i) => tx({ date: `${prev}-${String(i + 2).padStart(2, "0")}`, amount: 120, merchant: "Wolt", category: "delivery" })),
        tx({ date: `${currentMonth()}-03`, kind: "investment", amount: 1500, merchant: "קופת גמל להשקעה", category: "invest" }),
      ],
      { profile: profile({ age: 20, expectedNetIncome: 8000 }) },
    );
    const g = { ...newPortfolioGoal(100_000, 10_000), savedAt: `${currentMonth()}-01` };
    d.goals = [g];
    const j = journey(d, g);
    expect(j.current).toBe(11_500); // 10,000 by hand + 1,500 invested after
    expect(j.monthly).toBe(2000); // the pace of the last complete month
    expect(j.monthsLeft).toBeGreaterThan(30);
    expect(j.ageAt).toBeGreaterThanOrEqual(23);
    expect(j.levers.length).toBeGreaterThan(0);
    expect(j.levers[0].monthsSooner).toBeGreaterThan(0);
    expect(j.milestones[j.milestones.length - 1].value).toBe(100_000);
  });

  it("a known grant later brings the date closer", () => {
    const d = data([], { profile: profile() });
    const g = { ...newPortfolioGoal(100_000, 20_000), monthly: 1000 };
    const without = journey(d, g).monthsLeft!;
    const withGrant = journey(d, g, [{ amount: 20_000, month: addMonths(currentMonth(), 12), label: "מענק" }]).monthsLeft!;
    expect(withGrant).toBeLessThan(without);
  });
});

describe("investing saved as a transfer", () => {
  it("is recognised from the note, and offered as a one-click fix", () => {
    const t = tx({ kind: "transfer", category: "internal", amount: 2000, merchant: "העברה לחשבון אחר", raw: "העברה", note: "השקעות" });
    expect(looksLikeInvesting(t)).toBe(true);
    expect(looksLikeInvesting(tx({ kind: "transfer", category: "internal", merchant: "העברה לחשבון אחר" }))).toBe(false);
    expect(looksLikeInvesting(tx({ kind: "expense", category: "groceries", merchant: "מדד הסופר" }))).toBe(false);
    const ins = buildInsights(data([t], { profile: profile() }), currentMonth());
    const card = ins.find((i) => i.id.startsWith("invest-"))!;
    expect(card.actions?.[0]).toMatchObject({ kind: "mark-invest", ids: [t.id] });
  });
});

describe("mandatory service", () => {
  it("recognises service pay and offers to tailor the advice", () => {
    const pay = tx({ kind: "income", amount: 1200, merchant: "דמי קיום לחייל חובה", category: "salary" });
    expect(isServicePay(pay)).toBe(true);
    expect(isServicePay(tx({ kind: "income", merchant: "משכורת", category: "salary" }))).toBe(false);
    const d = data([pay], { profile: profile() });
    expect(looksLikeSoldier(d)).toBe(true);
    expect(buildInsights(d, currentMonth()).some((i) => i.id === "soldier")).toBe(true);
    d.profile = profile({ employment: "soldier" });
    expect(looksLikeSoldier(d)).toBe(false);
  });

  it("estimates the grant and deposit from the service dates and track", () => {
    const m = dischargeMoney(profile({ employment: "soldier", service: { start: "2025-03", end: "2027-11", track: "combat" } }))!;
    expect(m.months).toBe(32);
    expect(m.grant).toBe(Math.round(32 * 687.61));
    expect(m.deposit).toBe(Math.round(32 * 994.41));
    expect(m.grant + m.deposit).toBeGreaterThan(52_000);
    expect(m.grantBy).toBe("2028-01");
    expect(m.depositFreeFrom).toBe("2032-11");
    expect(dischargeMoney(profile())).toBeNull();
  });

  it("warns a 20-year-old not to touch חיסכון לכל ילד before 21", () => {
    const d = data([], { profile: profile({ employment: "soldier", age: 20 }) });
    const e = entitlements(d);
    expect(e[0].id).toBe("child-savings");
    expect(e.map((x) => x.id)).toEqual(expect.arrayContaining(["grant", "deposit", "tax-points", "gemel-invest"]));
    expect(e.every((x) => x.source.url.startsWith("https://"))).toBe(true);
  });
});
