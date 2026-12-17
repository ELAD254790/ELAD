import { describe, expect, it } from "vitest";
import { emptyData } from "../src/lib/store";
import type { AppData, Draft, Txn } from "../src/lib/types";
import { cardMirror, isCardSettlement, matchExisting, mergeInto, scanDuplicates } from "../src/lib/dupes";
import { flagDuplicates } from "../src/lib/ai";

let n = 0;
const tx = (p: Partial<Txn>): Txn => ({ id: `t${n++}`, date: "2026-12-10", amount: 100, kind: "expense", merchant: "שופרסל", category: "groceries", source: "screenshot", createdAt: n, ...p });
function data(txns: Txn[]): AppData {
  const d = emptyData();
  for (const t of txns) {
    const m = t.date.slice(0, 7);
    d.months[m] ??= { id: `m-${m}`, month: m, txns: [], updatedAt: 0 };
    d.months[m].txns.push(t);
  }
  return d;
}
const statement = (batch: string, at: number) => [
  tx({ batchId: batch, createdAt: at, date: "2026-12-01", amount: 14, merchant: "קפיטריה", category: "dining" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-02", amount: 14, merchant: "קפיטריה", category: "dining" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-10", amount: 600, merchant: "מאמן כושר", category: "health" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-10", amount: 220, merchant: "חנות בגדים", category: "shopping" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-10", amount: 70, merchant: "חומוסייה", category: "dining" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-10", amount: 12, merchant: "קפיטריה", category: "dining" }),
  tx({ batchId: batch, createdAt: at, date: "2026-12-10", amount: 49.9, merchant: "CapCut", category: "subscriptions" }),
];

describe("duplicates", () => {
  it("finds a statement saved twice, one copy per row, and keeps the person's own input", () => {
    const a = statement("A", 1);
    const b = statement("B", 2);
    b[2].worth = "worth"; // the person rated the second copy
    const d = data([...a, ...b]);
    const g = scanDuplicates(d);
    expect(g.filter((x) => x.type === "same")).toHaveLength(7);
    expect(g.every((x) => x.sure)).toBe(true);
    // the 14 on 1.12 pairs with the 14 on 1.12, not with the 14 on 2.12
    const first = g.find((x) => x.keep?.date === "2026-12-01")!;
    expect(first.remove[0].date).toBe("2026-12-01");
    // the rated copy is the one kept
    expect(g.find((x) => x.keep?.amount === 600)!.keep!.worth).toBe("worth");
  });

  it("does not call two identical coffees in the same statement a duplicate", () => {
    const d = data([tx({ batchId: "A", merchant: "ארומה", amount: 14, category: "dining" }), tx({ batchId: "A", merchant: "ארומה", amount: 14, category: "dining" })]);
    expect(scanDuplicates(d)).toHaveLength(0);
  });

  it("re-reading a statement with two coffees: both are already saved; a third would be new", () => {
    const saved = [tx({ batchId: "A", merchant: "ארומה", amount: 14 }), tx({ batchId: "A", merchant: "ארומה", amount: 14 })];
    const rows = [0, 1, 2].map(() => ({ date: "2026-12-10", amount: 14, merchant: "ARoma", kind: "expense" as const }));
    rows.forEach((r) => (r.merchant = "ארומה"));
    const m = matchExisting(rows, saved);
    expect(m.size).toBe(2);
  });

  it("accepts a date shift between sources only for a merchant that does not repeat that amount", () => {
    const d1 = data([tx({ batchId: "card", date: "2026-12-10", amount: 349, merchant: "KSP" }), tx({ batchId: "bank", date: "2026-12-12", amount: 349, merchant: "KSP מחשבים" })]);
    const g1 = scanDuplicates(d1);
    expect(g1).toHaveLength(1);
    expect(g1[0].type).toBe("near");
    expect(g1[0].sure).toBe(false);
    // a daily 14 coffee: a 1-day shift is a different coffee
    const d2 = data([
      tx({ batchId: "A", date: "2026-12-01", amount: 14, merchant: "קפיטריה" }),
      tx({ batchId: "A", date: "2026-12-02", amount: 14, merchant: "קפיטריה" }),
      tx({ batchId: "B", date: "2026-12-03", amount: 14, merchant: "קפיטריה" }),
    ]);
    expect(scanDuplicates(d2)).toHaveLength(0);
  });

  it("recognises a card's lump sum in the bank statement and the purchases it pays for", () => {
    expect(isCardSettlement({ merchant: "מסטרקארד-דיירקט (מיידי)", kind: "expense", category: "other" })).toBe(true);
    expect(isCardSettlement({ merchant: "ישראכרט", raw: "ישראכרט 05/12", kind: "expense", category: "other" })).toBe(true);
    expect(isCardSettlement({ merchant: "מקס סטוק", kind: "expense", category: "home" })).toBe(false);
    expect(isCardSettlement({ merchant: "מאמן כושר", kind: "expense", category: "health" })).toBe(false);
    const card = statement("A", 1);
    const lump = tx({ batchId: "A", date: "2026-12-13", amount: 902, merchant: "מסטרקארד-דירקט (מיידי)", category: "other" });
    const m = cardMirror(lump, card)!;
    expect(m.sure).toBe(true);
    expect(m.parts.map((t) => t.amount).sort((a, b) => a - b)).toEqual([12, 70, 220, 600]);
    expect(m.reason).toContain("10.12");
    const g = scanDuplicates(data([...card, lump]));
    expect(g).toHaveLength(1);
    expect(g[0].type).toBe("card");
    // with no itemized purchases around it, the lump sum is the only record: keep it
    expect(cardMirror(lump, [])).toBeNull();
  });

  it("flags rows of a re-uploaded statement while reading, and keeps what is new", () => {
    const d = data(statement("A", 1));
    const drafts = [
      ...statement("X", 3).map((t, i) => ({ ...t, key: `k${i}`, include: true }) as unknown as Draft),
      { key: "new", include: true, date: "2026-12-14", amount: 53.55, merchant: "המבורגר", kind: "expense", category: "dining" } as Draft,
      { key: "lump", include: true, date: "2026-12-13", amount: 902, merchant: "מסטרקארד-דירקט (מיידי)", kind: "expense", category: "other" } as Draft,
    ];
    flagDuplicates(drafts, Object.values(d.months).flatMap((m) => m.txns), d);
    expect(drafts.filter((x) => x.duplicateOf && x.key.startsWith("k"))).toHaveLength(7);
    expect(drafts.find((x) => x.key === "new")!.include).toBe(true);
    const lump = drafts.find((x) => x.key === "lump")!;
    expect(lump.duplicateOf).toBe("card");
    expect(lump.include).toBe(false);
  });

  it("moves a note or tag from the removed copy to the kept one", () => {
    const keep = tx({ id: "k" });
    const merged = mergeInto(keep, [tx({ note: "מתנה לאמא", tags: ["חנוכה"], worth: "regret" })]);
    expect(merged.note).toBe("מתנה לאמא");
    expect(merged.tags).toEqual(["חנוכה"]);
    expect(merged.worth).toBe("regret");
  });

  it("respects a pair the person said is not a duplicate", () => {
    const d = data([...statement("A", 1).slice(0, 1), ...statement("B", 2).slice(0, 1)]);
    const g = scanDuplicates(d);
    expect(g).toHaveLength(1);
    d.settings.dupIgnore = [g[0].key];
    expect(scanDuplicates(d)).toHaveLength(0);
  });
});

describe("hand-typed entries", () => {
  it("two falafels typed by hand are two falafels, but a typed one is matched by the statement that has it", () => {
    const f1 = tx({ source: "manual", merchant: "פלאפל", amount: 45, category: "dining", createdAt: 1 });
    const f2 = tx({ source: "manual", merchant: "פלאפל", amount: 45, category: "dining", createdAt: 2 });
    expect(scanDuplicates(data([f1, f2]))).toHaveLength(0);
    const fromCard = tx({ batchId: "card", merchant: "פלאפל", amount: 45, category: "dining", createdAt: 3 });
    const g = scanDuplicates(data([f1, fromCard]));
    expect(g).toHaveLength(1);
    expect(g[0].sure).toBe(true);
  });
});

describe("a card lump sum saved twice", () => {
  it("is one card entry that removes both copies", () => {
    const lumpA = tx({ batchId: "A", createdAt: 1, date: "2026-12-13", amount: 902, merchant: "מסטרקארד-דירקט (מיידי)", category: "other" });
    const lumpB = tx({ batchId: "B", createdAt: 2, date: "2026-12-13", amount: 902, merchant: "מסטרקארד-דירקט (מיידי)", category: "other" });
    const g = scanDuplicates(data([...statement("A", 1), ...statement("B", 2), lumpA, lumpB]));
    const card = g.filter((x) => x.type === "card");
    expect(card).toHaveLength(1);
    expect(card[0].remove.map((t) => t.id).sort()).toEqual([lumpA.id, lumpB.id].sort());
    expect(g.filter((x) => x.type === "same")).toHaveLength(7);
    expect(g.some((x) => x.keep?.id === lumpA.id || x.keep?.id === lumpB.id)).toBe(false);
  });
});

import { buildInsights } from "../src/lib/insights";
describe("double charge vs habit", () => {
  it("does not call two snack-bar purchases at the gym a double charge", () => {
    const d = data([
      tx({ batchId: "A", date: "2026-12-04", amount: 12, merchant: "קפיטריה", category: "fitness" }),
      tx({ batchId: "A", date: "2026-12-06", amount: 12, merchant: "קפיטריה", category: "fitness" }),
      tx({ batchId: "A", date: "2026-12-08", amount: 14, merchant: "קפיטריה", category: "fitness" }),
    ]);
    expect(buildInsights(d, "2026-12").some((i) => i.id.startsWith("double-"))).toBe(false);
  });
  it("still flags a subscription charged twice", () => {
    const d = data([tx({ batchId: "A", date: "2026-12-03", amount: 55, merchant: "NETFLIX.COM", category: "subscriptions" }), tx({ batchId: "A", date: "2026-12-04", amount: 55, merchant: "NETFLIX.COM", category: "subscriptions" })]);
    expect(buildInsights(d, "2026-12").some((i) => i.id.startsWith("double-"))).toBe(true);
  });
});

import { critique } from "../src/lib/critique";
describe("critique does not punish a habit as a double charge", () => {
  it("gym snack-bar purchases are not 'must give up'", () => {
    const d = data([
      tx({ batchId: "A", date: "2026-12-01", kind: "income", amount: 1470, merchant: "משכורת", category: "salary" }),
      tx({ batchId: "A", date: "2026-12-04", amount: 12, merchant: "קפיטריה", category: "fitness" }),
      tx({ batchId: "A", date: "2026-12-06", amount: 12, merchant: "קפיטריה", category: "fitness" }),
      tx({ batchId: "A", date: "2026-12-08", amount: 14, merchant: "קפיטריה", category: "fitness" }),
    ]);
    const c = critique(d);
    const fit = c.items.find((i) => i.category === "fitness");
    expect(fit?.tier).not.toBe("must");
    expect((fit?.reasons ?? []).join(" ")).not.toContain("חיוב כפול");
  });
});
