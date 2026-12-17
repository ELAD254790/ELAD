/* Instant, offline parsing of one simple expense typed in a line: "45 פלאפל", "דלק 230 אתמול". */
import type { AppData, Txn } from "./types";
import { CAT, guessCategory } from "./categories";
import { findRule } from "./memory";
import { todayStr, uid } from "./format";

export type QuickResult = { kind: "txn"; txn: Txn } | { kind: "ai" } | { kind: "none" };

export function parseQuick(text: string, d: AppData, now = new Date()): QuickResult {
  const t = text.trim();
  if (!t) return { kind: "none" };
  const nums = t.match(/\d+(?:[.,]\d+)?/g) ?? [];
  // more than one amount, or a long story: that is Claude's job
  if (nums.length !== 1 || t.length > 60) return nums.length ? { kind: "ai" } : { kind: "none" };
  const amount = Number(nums[0].replace(",", "."));
  if (!(amount > 0)) return { kind: "none" };
  let date = todayStr(now);
  let rest = t.replace(nums[0], " ");
  if (/אתמול/.test(rest)) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    date = todayStr(y);
    rest = rest.replace(/אתמול/g, " ");
  }
  if (/שלשום/.test(rest)) {
    const y = new Date(now);
    y.setDate(y.getDate() - 2);
    date = todayStr(y);
    rest = rest.replace(/שלשום/g, " ");
  }
  const merchant = rest
    .replace(/₪|ש"ח|ש״ח|שח|שקל(ים)?/g, " ")
    .replace(/^\s*(על|ב|ל)\s+/, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(על|ב-?|ל-?)\s*/, "");
  if (!merchant) return { kind: "none" };
  const rule = findRule(d, merchant)?.rule;
  const category = rule?.category ?? guessCategory(merchant) ?? "other";
  const isIncome = CAT[category]?.kind === "income";
  return {
    kind: "txn",
    txn: {
      id: uid("t"),
      date,
      amount,
      kind: isIncome ? "income" : "expense",
      merchant,
      category,
      necessity: rule?.necessity ?? CAT[category]?.necessity,
      source: "manual",
      createdAt: Date.now(),
    },
  };
}
