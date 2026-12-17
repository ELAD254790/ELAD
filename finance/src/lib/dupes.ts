/* Duplicates, with judgement.
 *
 * The same money gets into the books twice in three ways:
 *  1. the same statement read twice (uploaded again, two windows, overlapping screenshots);
 *  2. the same purchase from two sources a day or two apart (card app vs. bank posting date);
 *  3. a bank line that is the card paying for purchases already itemized ("מסטרקארד-דיירקט (מיידי) 710" = 450+180+60+20).
 * And it is NOT a duplicate when the statement itself lists two identical coffees on the same day.
 *
 * Rules that follow from that:
 *  - matching is one-to-one: each saved transaction can be the twin of one new row at most, exact dates first;
 *  - rows from the same import are never twins of each other (the reader already merged overlaps);
 *  - a near date (1–3 days) counts only for a merchant that does not repeat that same amount, where it would be a guess;
 *  - a card lump sum is a mirror only when itemized card spending exists around it. */
import type { AppData, Txn } from "./types";
import { brandForms, normalizeMerchant } from "./categories";
import { allTxns, similar, spendValue } from "./analytics";
import { findRule } from "./memory";
import { parseDate } from "./format";

const DAY = 86400000;
const dayDiff = (a: string, b: string) => Math.round(Math.abs(parseDate(a).getTime() - parseDate(b).getTime()) / DAY);
const sameAmount = (a: number, b: number) => Math.abs(a - b) < 0.011;

/** Same business, however it was spelled: exact, contained words, the other language, the raw statement text, or one taught rule. */
export function sameMerchant(a: Pick<Txn, "merchant" | "raw">, b: Pick<Txn, "merchant" | "raw">, d?: AppData): boolean {
  const na = normalizeMerchant(a.merchant);
  const nb = normalizeMerchant(b.merchant);
  if (na && na === nb) return true;
  if (similar(a.merchant, b.merchant)) return true;
  if (a.raw && b.raw && normalizeMerchant(a.raw) === normalizeMerchant(b.raw)) return true;
  if ((a.raw && similar(a.raw, b.merchant)) || (b.raw && similar(b.raw, a.merchant))) return true;
  const fa = brandForms(a.merchant);
  if (brandForms(b.merchant).some((f) => fa.includes(f))) return true;
  if (d) {
    const ra = findRule(d, a.merchant)?.key;
    if (ra && ra === findRule(d, b.merchant)?.key) return true;
  }
  return false;
}

/** Money-direction classes: an expense is never the twin of an income. */
const side = (t: Pick<Txn, "kind">) => (t.kind === "income" || t.kind === "refund" ? "in" : t.kind === "transfer" ? "move" : "out");

// ------------------------------------------------------------------ card lump sums

const CARD_WORDS = [
  "מסטרקארד", "מאסטרקארד", "mastercard", "דיירקט", "דירקט", "direct", "ויזה", "visa", "ישראכרט", "isracard", "כאל", "cal",
  "לאומי קארד", "max", "מקס", "אמריקן אקספרס", "אמריקן", "אקספרס", "amex", "american express", "דיינרס", "diners", "כרטיס", "כרטיסי", "אשראי",
];
const FILLER = ["מיידי", "חיוב", "חיובים", "עסקאות", "עסקה", "תשלום", "בע", "מ", "ב", "ל", "debit", "charge", "card", "payment", "it"];

/** A bank line that is a card company collecting money (no shop in it): "מסטרקארד-דיירקט (מיידי)", "ישראכרט 05/12", "חיוב כרטיס ויזה". */
export function isCardSettlement(t: Pick<Txn, "merchant" | "raw" | "kind" | "category">): boolean {
  if (t.kind !== "expense" && t.kind !== "transfer") return false;
  for (const text of [t.merchant, t.raw ?? ""]) {
    const n = normalizeMerchant(text).replace(/\d+/g, " ");
    const words = n.split(" ").filter(Boolean);
    if (!words.length) continue;
    if (words.some((w) => w === "סטוק" || w === "stock")) continue; // מקס סטוק is a shop
    const cardish = words.filter((w) => CARD_WORDS.some((c) => c.split(" ").includes(w)));
    const rest = words.filter((w) => !cardish.includes(w) && !FILLER.includes(w));
    if (cardish.length && rest.length === 0) return true;
  }
  return false;
}

/** Purchases that the card statement itemizes (and so are already counted). */
function itemized(rows: Txn[]): Txn[] {
  return rows.filter((t) => t.kind === "expense" && !isCardSettlement(t) && !t.fixedId);
}

/** The purchases a lump sum adds up to, if some set of them does exactly: "= 4 עסקאות מ-10.12". */
export function explainLumpSum(amount: number, date: string, rows: Txn[]): Txn[] | null {
  const target = Math.round(amount * 100);
  if (target <= 0 || target > 3_000_000) return null;
  const pool = itemized(rows)
    .filter((t) => t.date <= date && dayDiff(t.date, date) <= 10)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 40);
  // 1. whole days first: one day, or a run of consecutive days, is how banks batch debit-card charges
  const days = [...new Set(pool.map((t) => t.date))].sort().reverse();
  for (let i = 0; i < days.length; i++) {
    let sum = 0;
    const set: Txn[] = [];
    for (let j = i; j < days.length && j < i + 4; j++) {
      for (const t of pool.filter((x) => x.date === days[j])) {
        sum += Math.round(t.amount * 100);
        set.push(t);
      }
      if (sum === target) return [...set];
      if (sum > target) break;
    }
  }
  // 2. part of one day, then of two neighbouring days (a foreign charge or a late one often settles apart)
  for (const run of [1, 2]) {
    for (let i = 0; i + run <= days.length; i++) {
      const set = pool.filter((t) => days.slice(i, i + run).includes(t.date));
      if (set.length > 26) continue;
      const hit = subsetSum(set, target);
      if (hit) return hit;
    }
  }
  // 3. any subset, nearest days first (dynamic programming over cents) — bounded, so it stays instant
  for (const span of [3, 5, 10]) {
    const near = pool.filter((t) => dayDiff(t.date, date) <= span);
    if (near.length > 26 || target > 600_000) break;
    const hit = subsetSum(near, target);
    if (hit) return hit;
  }
  return null;
}

function subsetSum(pool: Txn[], target: number): Txn[] | null {
  const prev = new Map<number, [number, number]>([[0, [-1, -1]]]);
  pool.forEach((t, i) => {
    const c = Math.round(t.amount * 100);
    for (const s of [...prev.keys()]) {
      const n = s + c;
      if (n <= target && !prev.has(n)) prev.set(n, [s, i]);
    }
  });
  if (!prev.has(target)) return null;
  const out: Txn[] = [];
  let s = target;
  while (s > 0) {
    const [p, i] = prev.get(s)!;
    out.push(pool[i]);
    s = p;
  }
  return out;
}

// ------------------------------------------------------------------ matching new rows against saved ones

export interface DupMatch {
  of: Txn; // the saved transaction this row repeats
  sure: boolean;
  reason: string;
}

type Row = Pick<Txn, "date" | "amount" | "merchant" | "raw" | "kind" | "originalAmount">;

/** One-to-one: which new rows are already in the books. Exact dates claim first, so two coffees stay two coffees. */
export function matchExisting<T extends Row>(rows: T[], pool: Txn[], d?: AppData): Map<number, DupMatch> {
  const pairs: { i: number; p: Txn; days: number }[] = [];
  rows.forEach((r, i) => {
    for (const p of pool) {
      if (side(p) !== side(r)) continue;
      const amountHit = sameAmount(p.amount, r.amount) || (!!r.originalAmount && !!p.originalAmount && sameAmount(p.originalAmount, r.originalAmount));
      if (!amountHit) continue;
      const days = dayDiff(p.date, r.date);
      if (days > 3) continue;
      if (!sameMerchant(r, p, d)) continue;
      pairs.push({ i, p, days });
    }
  });
  pairs.sort((a, b) => a.days - b.days);
  const out = new Map<number, DupMatch>();
  const used = new Set<string>();
  for (const { i, p, days } of pairs) {
    if (out.has(i) || used.has(p.id)) continue;
    if (days > 0) {
      // a near date is only believable when this merchant does not repeat this amount nearby
      const repeats = pool.filter((x) => x.id !== p.id && sameAmount(x.amount, p.amount) && dayDiff(x.date, p.date) <= 7 && sameMerchant(x, p, d)).length;
      if (repeats) continue;
    }
    used.add(p.id);
    out.set(i, {
      of: p,
      sure: days === 0,
      reason: days === 0 ? `כבר שמור: ${p.merchant} ${fmt(p.amount)} ב-${dm(p.date)}` : `כנראה אותה עסקה: ${p.merchant} ${fmt(p.amount)} ב-${dm(p.date)} (הפרש של ${days} ${days === 1 ? "יום" : "ימים"})`,
    });
  }
  return out;
}

const fmt = (n: number) => `₪${Math.round(n * 100) / 100}`;
const dm = (s: string) => {
  const x = parseDate(s);
  return `${x.getDate()}.${x.getMonth() + 1}`;
};

/** Is this bank line a card collecting for purchases that are already itemized (in this import or saved)? */
export function cardMirror(t: Row & { category?: string }, around: Txn[]): { sure: boolean; reason: string; parts: Txn[] } | null {
  if (!isCardSettlement({ ...t, category: t.category ?? "" })) return null;
  const near = itemized(around).filter((x) => dayDiff(x.date, t.date) <= 35);
  if (near.length < 2) return null;
  const parts = explainLumpSum(t.amount, t.date, around);
  if (parts) {
    const days = [...new Set(parts.map((p) => dm(p.date)))];
    return {
      sure: true,
      parts,
      reason: `חיוב הכרטיס בבנק = ${parts.length === 1 ? `העסקה מ-${days[0]} שכבר נספרה` : `${parts.length} עסקאות מ-${days.slice(0, 3).join(", ")} שכבר נספרו`} בפירוט`,
    };
  }
  return { sure: false, parts: [], reason: "חיוב כרטיס בבנק — העסקאות עצמן כבר מפורטות מהכרטיס, אז הסכום הזה נספר פעמיים" };
}

// ------------------------------------------------------------------ scanning what is already saved

export interface DupGroup {
  key: string;
  type: "same" | "near" | "card";
  sure: boolean;
  keep: Txn | null; // null for a card mirror: the lump sum itself goes
  remove: Txn[];
  amount: number; // spending counted twice (0 for a copied income or transfer: they never inflated spending)
  reason: string;
}

const groupKey = (ids: string[]) => ids.slice().sort().join("+");

/** Everything in the books that is counted twice, with which copy to keep and why. */
export function scanDuplicates(d: AppData): DupGroup[] {
  const ignore = new Set(d.settings.dupIgnore ?? []);
  const txns = allTxns(d)
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
  const groups: DupGroup[] = [];
  const gone = new Set<string>();

  // 1 + 2: the same purchase saved by two different imports (or by hand and by an import)
  const byBatch = new Map<string, Txn[]>();
  for (const t of txns) {
    const b = t.batchId ?? `solo-${t.id}`;
    if (!byBatch.has(b)) byBatch.set(b, []);
    byBatch.get(b)!.push(t);
  }
  const earlier: Txn[] = [];
  for (const [, batch] of [...byBatch.entries()].sort((a, b) => a[1][0].createdAt - b[1][0].createdAt)) {
    // two things typed by hand are two decisions (two falafels), never copies of each other
    const manual = batch.every((t) => t.source === "manual");
    const m = matchExisting(batch, earlier.filter((x) => !gone.has(x.id) && !(manual && x.source === "manual")), d);
    for (const [i, hit] of m) {
      const dup = batch[i];
      const key = groupKey([hit.of.id, dup.id]);
      if (ignore.has(key)) continue;
      const keep = richer(hit.of, dup);
      const remove = keep.id === hit.of.id ? dup : hit.of;
      gone.add(remove.id);
      groups.push({ key, type: hit.sure ? "same" : "near", sure: hit.sure, keep, remove: [remove], amount: remove.kind === "expense" ? spendValue(remove) : 0, reason: hit.reason });
    }
    earlier.push(...batch);
  }

  // 3: card lump sums whose purchases are itemized
  const alive = txns.filter((t) => !gone.has(t.id));
  for (const t of alive) {
    if (t.kind !== "expense") continue;
    const mirror = cardMirror(t, alive.filter((x) => x.id !== t.id));
    if (!mirror) continue;
    const key = groupKey([t.id, "card"]);
    if (ignore.has(key)) continue;
    // if this lump sum was also saved twice, its copy goes with it: one entry, not "keep it" here and "remove it" there
    const twin = groups.find((g) => g.type !== "card" && g.keep?.id === t.id);
    const copies = twin ? twin.remove : [];
    if (twin) groups.splice(groups.indexOf(twin), 1);
    groups.push({ key, type: "card", sure: mirror.sure, keep: null, remove: [t, ...copies], amount: t.amount * (1 + copies.length), reason: copies.length ? `${mirror.reason} (והשורה נשמרה פעמיים)` : mirror.reason });
  }
  return groups.sort((a, b) => Number(b.sure) - Number(a.sure) || b.amount - a.amount);
}

/** Of two copies, keep the one that carries the person's own input; otherwise the first one saved. */
function richer(a: Txn, b: Txn): Txn {
  const score = (t: Txn) => (t.worth ? 2 : 0) + (t.note ? 1 : 0) + (t.tags?.length ? 2 : 0) + (t.share ? 2 : 0) + (t.source === "manual" ? 1 : 0) + (t.fixedId ? 1 : 0);
  const sa = score(a);
  const sb = score(b);
  if (sa !== sb) return sa > sb ? a : b;
  return a.createdAt <= b.createdAt ? a : b;
}

/** What the kept copy should carry over from the ones that go (a "was it worth it", a tag, a note). */
export function mergeInto(keep: Txn, removed: Txn[]): Txn {
  const out = { ...keep };
  for (const r of removed) {
    out.worth ??= r.worth;
    out.share ??= r.share;
    out.note ??= r.note;
    if (r.tags?.length) out.tags = [...new Set([...(out.tags ?? []), ...r.tags])];
  }
  return out;
}

// ------------------------------------------------------------------ a merchant charging twice (a real-world error, not a bookkeeping one)

export interface DoubleCharge {
  merchant: string;
  amount: number;
  count: number;
  category: string;
  txns: Txn[];
}

const BILL_CATS = new Set(["subscriptions", "telecom", "insurance", "utilities", "fitness", "education"]);

/**
 * A bill or subscription that went through more than once in a month. Not: copies of the same import
 * (that is the cleaner's job), installments, or a place the person buys at again and again (the gym's snack bar).
 */
export function doubleCharges(d: AppData, month: string): DoubleCharge[] {
  const copies = new Set(
    scanDuplicates(d)
      .filter((g) => g.sure)
      .flatMap((g) => g.remove.map((t) => t.id)),
  );
  const txns = (d.months[month]?.txns ?? []).filter((t) => t.kind === "expense" && !copies.has(t.id));
  const visits = new Map<string, number>();
  for (const t of txns) visits.set(normalizeMerchant(t.merchant), (visits.get(normalizeMerchant(t.merchant)) ?? 0) + 1);
  const seen = new Map<string, Txn[]>();
  for (const t of txns) {
    if (!(BILL_CATS.has(t.category) || t.fixedId)) continue;
    if (t.installment && t.installment.total > 1) continue;
    const k = `${normalizeMerchant(t.merchant)}|${Math.round(t.amount)}`;
    seen.set(k, [...(seen.get(k) ?? []), t]);
  }
  const out: DoubleCharge[] = [];
  for (const [k, list] of seen) {
    if (list.length < 2) continue;
    if ((visits.get(k.split("|")[0]) ?? 0) > list.length) continue; // a habit, not a bill
    out.push({ merchant: list[0].merchant, amount: list[0].amount, count: list.length, category: list[0].category, txns: list });
  }
  return out;
}
