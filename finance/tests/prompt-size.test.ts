import { describe, expect, it } from "vitest";
import { reportPrompt, chatRules, extractPrompt } from "../src/lib/ai";
import { emptyData } from "../src/lib/store";
import type { Txn } from "../src/lib/types";

/** A heavy year: 12 months x 350 transactions, 1,500 learned rules. */
function heavy() {
  const d = emptyData();
  d.profile = { name: "x", household: 2, savingsTarget: 20, tone: "honest", values: "טיולים", employment: "employee", onboarded: true, createdAt: 0, expectedNetIncome: 20000 };
  for (let m = 1; m <= 12; m++) {
    const month = `2026-${String(m).padStart(2, "0")}`;
    const txns: Txn[] = [];
    for (let i = 0; i < 350; i++)
      txns.push({ id: `${m}-${i}`, date: `${month}-${String((i % 28) + 1).padStart(2, "0")}`, amount: 20 + (i % 90) * 7, kind: "expense", merchant: `בית עסק ארוך שם ${i % 120}`, category: "dining", note: i % 10 ? undefined : "הערה קצרה על ההוצאה", source: "screenshot", createdAt: i });
    d.months[month] = { id: `m-${month}`, month, txns, updatedAt: 0 };
  }
  for (let i = 0; i < 1500; i++) d.rules[`בית עסק ${i}`] = { category: "groceries", hits: i % 7, updatedAt: i };
  return d;
}

describe("prompt sizes stay far under the 256 KiB limit", () => {
  const d = heavy();
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  it("report", () => {
    const n = bytes(reportPrompt(d, "2026-12", "honest"));
    expect(n).toBeLessThan(120 * 1024);
  });
  it("chat rules", () => {
    expect(bytes(chatRules(d))).toBeLessThan(60 * 1024);
  });
  it("extraction", () => {
    expect(bytes(extractPrompt(d, "הסבר", 3))).toBeLessThan(40 * 1024);
  });
});
