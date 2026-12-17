/* The merchant memory: once the person (or Claude) has said what a business is, it is recognised from then on. */
import type { AppData, MerchantRule } from "./types";
import { brandForms, normalizeMerchant } from "./categories";

/** Words that describe a branch, not the business: dropped when matching. */
const NOISE = new Set(["בעמ", "בע", "מ", "סניף", "ltd", "inc", "com", "co", "il", "www", "the", "תל", "אביב", "ירושלים", "חיפה", "רמת", "גן", "סטור", "store"]);

function tokens(s: string): string[] {
  return normalizeMerchant(s)
    .split(" ")
    .filter((w) => w.length >= 2 && !NOISE.has(w));
}

/**
 * Find what the person taught about this merchant.
 * 1. the exact name; 2. a remembered name whose words all appear in this one ("שופרסל" ⊂ "שופרסל דיל רמת גן");
 * 3. this name's words all inside a remembered one. The longest, most specific match wins.
 */
export function findRule(d: AppData, merchant: string): { key: string; rule: MerchantRule } | null {
  const key = normalizeMerchant(merchant);
  if (!key) return null;
  const exact = d.rules[key];
  if (exact) return { key, rule: exact };
  // the same business spelled in the other language ("WOLT" taught as "וולט")
  for (const f of brandForms(merchant)) if (f !== key && d.rules[f]) return { key: f, rule: d.rules[f] };
  const mine = tokens(merchant);
  if (!mine.length) return null;
  const mineSet = new Set(mine);
  let best: { key: string; rule: MerchantRule; score: number } | null = null;
  for (const [k, rule] of Object.entries(d.rules)) {
    const theirs = tokens(k);
    if (!theirs.length) continue;
    const alias = (rule.aliases ?? []).some((a) => normalizeMerchant(a) === key);
    let score = 0;
    if (alias) score = 1000;
    else if (theirs.every((w) => mineSet.has(w))) score = theirs.join(" ").length * 2 + theirs.length;
    else if (mine.length >= 1 && mine.every((w) => theirs.includes(w)) && mine.join(" ").length >= 4) score = mine.join(" ").length;
    if (score > 0 && (!best || score > best.score)) best = { key: k, rule, score };
  }
  return best ? { key: best.key, rule: best.rule } : null;
}

export function isKnown(d: AppData, merchant: string): boolean {
  return !!findRule(d, merchant);
}

/** Every business the person has used or taught, grouped by category — lets a search for "וולט" find its category. */
export function merchantIndex(d: AppData, txns: { merchant: string; category: string }[]): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  const add = (cat: string, name: string) => {
    if (!cat || !name) return;
    (out[cat] ??= new Set()).add(name);
  };
  for (const [k, r] of Object.entries(d.rules)) {
    add(r.category, r.name || k);
    for (const a of r.aliases ?? []) add(r.category, a);
  }
  for (const t of txns) add(t.category, t.merchant);
  return Object.fromEntries(Object.entries(out).map(([c, s]) => [c, [...s]]));
}

/** The first business in this category whose name contains the query, if any. */
export function merchantHit(q: string, names: string[] | undefined): string | null {
  const n = normalizeMerchant(q);
  if (!n || n.length < 2 || !names) return null;
  const forms = brandForms(q);
  return names.find((m) => {
    const mm = normalizeMerchant(m);
    return forms.some((f) => mm.includes(f));
  }) ?? null;
}
