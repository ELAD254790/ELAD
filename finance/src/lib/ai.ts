/* Everything the app asks Claude: prompts, context packing and result clean-up. */
import type { AI, AITool, AskOptions } from "./platform";
import type {
  Account,
  AppData,
  Draft,
  FixedExpense,
  MonthReport,
  Necessity,
  Payslip,
  Tone,
  Txn,
  TxnKind,
  YearReport,
} from "./types";
import { CATEGORIES, CAT, catLabel, catsForKind, defaultCategoryFor, guessCategory, normalizeMerchant } from "./categories";
import {
  allTxns,
  anomalies,
  baseline,
  budgetLines,
  checkCommitment,
  detectRecurring,
  fixedMonthlyTotal,
  fixedStatus,
  healthScore,
  hourlyRate,
  installmentPlans,
  leaks,
  matchesFixed,
  monthSummary,
  monthTxns,
  monthsWithData,
  netWorth,
  priceChanges,
  safeToSpend,
  yearsToFreedom,
  futureValue,
  yearStats,
} from "./analytics";
import { addMonths, currentMonth, monthName, todayStr, uid } from "./format";
import { findRule } from "./memory";
import { cardMirror, matchExisting, scanDuplicates } from "./dupes";
import { journey, portfolioGoal } from "./journey";
import { dischargeExtras, soldierContext } from "./soldier";
import { ISRAEL_FACTS, principlesForPrompt } from "./knowledge";

const r0 = (n: number) => Math.round(n);

// =====================================================================================
// 1. Reading screenshots and free text into transactions
// =====================================================================================

export interface ExtractResult {
  docType: string;
  summary: string;
  drafts: Draft[];
  payslip: Payslip | null;
  balances: { name: string; type: string; balance: number; provider?: string }[];
  statementTotal: number | null;
  warnings: string[];
}

interface RawTxn {
  date?: string;
  merchant?: string;
  raw?: string;
  amount?: number | string;
  kind?: string;
  category?: string;
  necessity?: string;
  installment?: { index?: number; total?: number } | null;
  original_amount?: number | null;
  original_currency?: string | null;
  payment?: string | null;
  note?: string | null;
  confidence?: number;
  fixed_id?: string | null;
  question?: string | null;
  share?: number | null;
  tags?: string[] | null;
}

interface RawExtract {
  doc_type?: string;
  summary?: string;
  transactions?: RawTxn[];
  payslip?: Record<string, unknown> | null;
  balances?: { name?: string; type?: string; balance?: number; provider?: string }[] | null;
  statement_total?: number | null;
  warnings?: string[];
}

function rulesForPrompt(d: AppData, limit = 150): string {
  const entries = Object.entries(d.rules)
    .sort((a, b) => b[1].hits - a[1].hits || b[1].updatedAt - a[1].updatedAt)
    .slice(0, limit);
  if (!entries.length) return "(none yet)";
  return entries.map(([k, r]) => `${k} → ${r.category}${r.necessity ? ` (${r.necessity})` : ""}${r.about ? ` — ${r.about}` : ""}`).join("\n");
}

function fixedForPrompt(fixed: FixedExpense[]): string {
  const act = fixed.filter((f) => f.active);
  if (!act.length) return "(none)";
  return act.map((f) => `${f.id} | ${f.name}${f.provider ? ` (${f.provider})` : ""} | ₪${f.amount} | ${f.category}`).join("\n");
}

export function extractPrompt(d: AppData, note: string, imageCount: number, docText?: string): string {
  const today = todayStr();
  const cats = CATEGORIES.map((c) => `${c.id} = ${c.label} [${c.kind}] — ${c.hint}`).join("\n");
  const what = imageCount
    ? `You are given ${imageCount} image(s): screenshots from bank / credit-card / payment apps, pages of a statement, receipts or payslips (most likely in Hebrew).`
    : docText
      ? "You are given the contents of a statement file the user exported from their bank or credit-card website."
      : "You are given free text the user typed or dictated.";
  const fileBlock = docText
    ? `
STATEMENT FILE CONTENTS (${imageCount ? "text machine-extracted from the same PDF pages — Hebrew word order inside a line may be scrambled, so trust the images for which number belongs to which row and this text for exact digits" : "exported spreadsheet as CSV — every data row is one transaction; header rows name the columns"}):
\`\`\`
${docText}
\`\`\`
- Spreadsheets: typical columns are תאריך עסקה, שם בית העסק, סכום עסקה, סכום חיוב, סוג עסקה, פירוט נוסף. Use the charge column (סכום חיוב / סכום לחיוב) as amount when both exist; "תשלום X מתוך Y" in any column means an installment. Bank sheets have separate חובה/זכות columns or one signed amount. Skip header, total (סה"כ) and balance rows.
`
    : "";
  return `You are the data-entry engine of a personal finance app for an Israeli user. ${what} Extract every money movement with complete accuracy. The user will review your output, so precision matters more than speed.
${fileBlock}

TODAY: ${today}

THE USER'S EXPLANATION (authoritative — use it for categories, notes and to resolve ambiguity; it overrides your guesses):
"""
${note.trim() || "(no explanation given)"}
"""

CATEGORY IDS (use exactly these ids):
${cats}

LEARNED RULES — this user's own past corrections, merchant → category. Follow them unless the explanation says otherwise:
${rulesForPrompt(d)}

THE USER'S FIXED EXPENSES (id | name | amount | category). When a row is clearly one of these (same provider, similar amount), set fixed_id:
${fixedForPrompt(d.fixed)}

READING RULES
- One entry per row. Read every visible row, top to bottom, across all screenshots. Never invent rows. Skip running balances (יתרה), subtotals and "סה\"כ" lines, but report a statement total if one is printed.
- If the same transaction appears in two screenshots (overlapping scroll), include it once. Two identical rows that are really listed twice in the statement (two coffees the same day) are two transactions — keep both.
- The same money is often shown twice in different places: a bank statement (עו"ש) line for a card charge — "מסטרקארד-דיירקט (מיידי)", "ויזה", "ישראכרט", "מקס", "כאל", "לאומי קארד", "אמריקן אקספרס", "חיוב כרטיס" — is the card paying for purchases that the card statement itemizes. When those purchases are itemized anywhere you were given (or the line is only a card's lump sum), output that bank line as kind "transfer", category "internal", note "חיוב כרטיס — הפירוט נספר בנפרד". Only when there is no itemization at all, keep it as an expense with category "other" and a question asking for the card statement.
- Dates: Israeli format DD/MM or DD/MM/YY or DD.MM. Output YYYY-MM-DD. If the year is not shown, choose the year that puts the date closest to TODAY without being in the future (a statement can include purchases from last month). If only "היום"/"אתמול" appear, resolve relative to TODAY. For text input, resolve words like "אתמול", "ביום שלישי", "בתחילת החודש" relative to TODAY; default to TODAY if no date is given.
- amount: a positive number in ILS. For credit-card installment rows (e.g. "תשלום 3 מתוך 12"), amount is THIS month's charge (סכום חיוב), and set installment {"index":3,"total":12}. For foreign-currency rows use the ILS charge amount if shown; otherwise convert approximately, put the foreign value in original_amount/original_currency and lower confidence.
- kind:
  • expense — money spent.
  • refund — a credit/return (זיכוי, ביטול עסקה, negative amount on a card statement).
  • income — salary (משכורת), transfers received, benefits, freelance payments.
  • investment — money moved to the user's own savings/investments: a deposit or transfer to a brokerage / trading account, קופת גמל (להשקעה), פיקדון, קרן כספית, or any transfer the user's explanation or the row's note calls השקעה/השקעות/תיק (category "invest").
  • transfer — moving money between the user's own accounts, or the bank line that pays off the credit card in one lump sum (e.g. "ישראכרט", "מקס", "כאל", "לאומי קארד" monthly charge on a bank statement). These must not count as spending.
- Bank statements: חובה = money out, זכות = money in. Credit-card statements: positive = expense, negative/זיכוי = refund.
- Bit / PayBox / העברה with no explanation → category "transfers". If the explanation says what it was for, use that category and put the explanation in note.
- category must match the kind (income ids for income, "invest" for investment, "internal" for transfer, expense ids for expense and refund).
- merchant: a clean, short, human name in the original language (e.g. "שופרסל דיל", "Wolt", "Netflix"). raw: the text exactly as printed.
- necessity: need (essential: rent, groceries, bills, health, commuting), want (choice), save (investment).
- note: a short Hebrew note only when the explanation or the screenshot adds meaning (e.g. "מתנה לאמא", "חצי החזר לחבר").
- tags: when the explanation ties purchases to a trip, event or project (e.g. "הטיול ליוון", "החתונה של דנה", "שיפוץ"), give them the same short Hebrew tag (e.g. ["יוון 2026"]); otherwise null.
- share: when the explanation says an expense was shared and only part was really the user's (e.g. "חצי שלי", "חילקנו ב-3", "שילמתי על כולם והם יחזירו לי"), set share to the user's fraction (0.5, 0.33…); otherwise null. If friends already paid the user back, record that payback as a refund instead.
- confidence 0..1 — lower it for anything cut off, blurry, guessed or ambiguous. If you are unsure about something the user can answer, put a short Hebrew question in question.
- If an image is a payslip (תלוש שכר), fill payslip with the numbers you can read (monthly ₪) and in payslip.notes add short Hebrew observations a sharp accountant would make (missing tax credit points, no keren hishtalmut, pension below the legal minimum, etc.). Also add one income transaction for the net salary if the pay date is visible.
- If an image shows account balances (bank, investment, pension, keren hishtalmut), list them in balances.

OUTPUT: only one JSON object, no prose, exactly this shape:
{"doc_type":"credit_card|bank|payslip|investment|receipt|text|mixed|other","summary":"one Hebrew sentence on what you read","transactions":[{"date":"YYYY-MM-DD","merchant":"","raw":"","amount":0,"kind":"expense","category":"groceries","necessity":"need","installment":null,"original_amount":null,"original_currency":null,"payment":null,"note":null,"tags":null,"share":null,"confidence":0.95,"fixed_id":null,"question":null}],"payslip":null,"balances":[],"statement_total":null,"warnings":["Hebrew notes about anything unreadable or suspicious"]}`;
}

const KINDS: TxnKind[] = ["expense", "income", "refund", "transfer", "investment"];

function cleanDate(s: unknown, fallback: string): string {
  if (typeof s !== "string") return fallback;
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return fallback;
  const [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return fallback;
  return `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[₪,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Validate and normalise what the model returned; apply the person's rules; flag duplicates. */
export function toDrafts(raw: RawExtract, d: AppData, batchKey: string): ExtractResult {
  const today = todayStr();
  const pool = allTxns(d);
  const seen: Draft[] = [];
  const drafts: Draft[] = [];
  for (const [i, r] of (raw.transactions ?? []).entries()) {
    const amt = num(r.amount);
    if (amt === null || amt === 0) continue;
    let kind = (KINDS.includes(r.kind as TxnKind) ? r.kind : "expense") as TxnKind;
    let amount = Math.abs(amt);
    if (kind === "expense" && amt < 0) kind = "refund";
    amount = Math.round(amount * 100) / 100;
    const merchant = String(r.merchant || r.raw || "לא ידוע").trim().slice(0, 80);
    const date = cleanDate(r.date, today);
    // category: learned rule > model > local guess > default
    const rule = findRule(d, merchant)?.rule;
    let category = typeof r.category === "string" && CAT[r.category] ? r.category : "";
    let learned = false;
    // the person's rule wins, unless this row carries its own explanation (then the model already weighed both)
    if (rule && !r.note && (kind === "expense" || kind === "refund") && CAT[rule.category]?.kind === "expense") {
      learned = rule.category !== category;
      category = rule.category;
    }
    const valid = catsForKind(kind).some((c) => c.id === category);
    if (!valid) {
      const g = guessCategory(merchant);
      category = g && catsForKind(kind).some((c) => c.id === g) ? g : defaultCategoryFor(kind);
    }
    const necessity = (["need", "want", "save"].includes(r.necessity ?? "") ? r.necessity : rule?.necessity ?? CAT[category]?.necessity) as Necessity;
    const inst = r.installment && num(r.installment.total) && num(r.installment.index) ? { index: num(r.installment.index)!, total: num(r.installment.total)! } : null;
    const fixedMatch =
      (r.fixed_id && d.fixed.some((f) => f.id === r.fixed_id) ? r.fixed_id : null) ??
      d.fixed.find((f) => f.active && matchesFixed({ id: "", date, amount, kind, merchant, raw: r.raw, category, source: "screenshot", createdAt: 0 }, f))?.id ??
      null;
    const draft: Draft = {
      key: `${batchKey}-${i}`,
      include: true,
      date,
      amount,
      kind,
      merchant,
      raw: r.raw ? String(r.raw).slice(0, 120) : undefined,
      category,
      necessity,
      note: r.note ? String(r.note).slice(0, 200) : undefined,
      installment: inst,
      originalAmount: num(r.original_amount) ?? undefined,
      originalCurrency: r.original_currency ?? undefined,
      payment: r.payment ?? undefined,
      // a business the person already taught is not a doubt anymore (unless the reader asked something specific)
      confidence: Math.max(typeof r.confidence === "number" ? Math.max(0, Math.min(1, r.confidence)) : 0.8, rule && rule.category === category && !r.question ? 0.9 : 0),
      share: typeof r.share === "number" && r.share > 0 && r.share < 1 ? Math.round(r.share * 100) / 100 : undefined,
      tags: Array.isArray(r.tags) && r.tags.length ? r.tags.map((x) => String(x).trim().slice(0, 30)).filter(Boolean).slice(0, 3) : undefined,
      question: r.question ?? null,
      fixedMatch,
      fixedId: fixedMatch ?? undefined,
      learned,
    };
    const dupBatch = seen.find((s) => !s.duplicateOf && s.date === draft.date && Math.abs(s.amount - draft.amount) < 0.01 && normalizeMerchant(s.merchant) === normalizeMerchant(draft.merchant));
    if (dupBatch) {
      draft.duplicateOf = dupBatch.key;
      draft.dupReason = "מופיעה פעמיים באותה קריאה. אם באמת היו שתי עסקאות זהות — סמן אותה.";
      draft.dupSure = false;
      draft.include = false;
    }
    seen.push(draft);
    drafts.push(draft);
  }
  flagDuplicates(drafts, pool, d);
  const p = raw.payslip;
  const payslip: Payslip | null = p
    ? {
        gross: num(p.gross) ?? undefined,
        net: num(p.net) ?? undefined,
        incomeTax: num(p.incomeTax) ?? undefined,
        nationalInsurance: num(p.nationalInsurance) ?? undefined,
        pensionEmployee: num(p.pensionEmployee) ?? undefined,
        pensionEmployer: num(p.pensionEmployer) ?? undefined,
        severance: num(p.severance) ?? undefined,
        hishtalmutEmployee: num(p.hishtalmutEmployee) ?? undefined,
        hishtalmutEmployer: num(p.hishtalmutEmployer) ?? undefined,
        creditPoints: num(p.creditPoints) ?? undefined,
        hours: num(p.hours) ?? undefined,
        notes: Array.isArray(p.notes) ? (p.notes as unknown[]).map(String).slice(0, 8) : [],
      }
    : null;
  return {
    docType: raw.doc_type ?? "other",
    summary: raw.summary ?? "",
    drafts,
    payslip,
    balances: (raw.balances ?? [])
      .filter((b) => b && typeof b.balance === "number")
      .map((b) => ({ name: String(b.name ?? "חשבון"), type: String(b.type ?? "other"), balance: b.balance as number, provider: b.provider })),
    statementTotal: num(raw.statement_total),
    warnings: (raw.warnings ?? []).map(String).slice(0, 8),
  };
}

export interface ExtractJob {
  images: Blob[];
  text?: string;
}

/** Plan the calls: images in groups the platform accepts, long files in slices, PDF text kept with its pages. */
export function planJobs(sources: { images: Blob[]; text?: string; kind: string }[], maxImages: number, chunk: (t: string) => string[]): ExtractJob[] {
  const max = Math.max(1, maxImages || 1);
  const jobs: ExtractJob[] = [];
  const loose: Blob[] = [];
  for (const src of sources) {
    if (src.kind === "image") loose.push(...src.images);
    else if (src.kind === "pdf") {
      const pages = src.text ? src.text.split(/(?=--- עמוד \d+ ---)/) : [];
      for (let i = 0; i < src.images.length; i += max) {
        const txt = pages.filter((p) => {
          const m = p.match(/--- עמוד (\d+) ---/);
          const n = m ? Number(m[1]) : 0;
          return n > i && n <= i + max;
        });
        jobs.push({ images: src.images.slice(i, i + max), text: txt.join("\n") || undefined });
      }
    } else if (src.text) for (const t of chunk(src.text)) jobs.push({ images: [], text: t });
  }
  for (let i = 0; i < loose.length; i += max) jobs.unshift({ images: loose.slice(i, i + max) });
  return jobs.length ? jobs : [{ images: [] }];
}

/** Take out what is already in the books: saved twins (one-to-one) and card lump sums whose purchases are itemized. */
export function flagDuplicates(drafts: Draft[], pool: Txn[], d: AppData): void {
  const open = drafts.filter((x) => !x.duplicateOf);
  for (const [i, hit] of matchExisting(open, pool, d)) {
    const x = open[i];
    x.duplicateOf = hit.of.id;
    x.dupReason = hit.reason;
    x.dupSure = hit.sure;
    x.include = false;
  }
  const live = drafts.filter((x) => !x.duplicateOf) as unknown as Txn[];
  for (const x of drafts) {
    if (x.duplicateOf) continue;
    const m = cardMirror(x, [...pool, ...live.filter((y) => (y as unknown) !== x)]);
    if (!m) continue;
    x.duplicateOf = "card";
    x.dupReason = m.reason;
    x.dupSure = m.sure;
    x.include = false;
  }
}

export async function extract(
  ai: AI,
  d: AppData,
  jobs: ExtractJob[],
  note: string,
  opts: AskOptions & { onJob?: (i: number, n: number) => void } = {},
): Promise<ExtractResult> {
  const batchKey = uid("b");
  const { onJob, ...askOpts } = opts;
  const results: ExtractResult[] = [];
  for (const [i, job] of jobs.entries()) {
    onJob?.(i + 1, jobs.length);
    const raw = await ai.json<RawExtract>(extractPrompt(d, note, job.images.length, job.text), {
      ...askOpts,
      ...(job.images.length ? { images: job.images } : {}),
      tier: askOpts.tier ?? "complex",
    });
    results.push(toDrafts(raw, d, `${batchKey}${i}`));
  }
  if (results.length === 1) return results[0];
  // overlapping screenshots that landed in different reads: one-to-one, so a real second coffee survives
  const drafts: Draft[] = [];
  const claimed = new Set<string>();
  for (const r of results) {
    const earlier = drafts.filter((x) => !x.duplicateOf);
    for (const dr of r.drafts) {
      if (!dr.duplicateOf) {
        const twin = earlier.find((x) => !claimed.has(x.key) && x.date === dr.date && Math.abs(x.amount - dr.amount) < 0.01 && normalizeMerchant(x.merchant) === normalizeMerchant(dr.merchant));
        if (twin) {
          claimed.add(twin.key);
          dr.duplicateOf = twin.key;
          dr.dupReason = "הופיעה גם בצילום אחר באותה העלאה";
          dr.dupSure = true;
          dr.include = false;
        }
      }
      drafts.push(dr);
    }
  }
  flagDuplicates(drafts, allTxns(d), d);
  return {
    docType: "mixed",
    summary: results.map((r) => r.summary).filter(Boolean).join(" "),
    drafts,
    payslip: results.find((r) => r.payslip)?.payslip ?? null,
    balances: results.flatMap((r) => r.balances),
    statementTotal: null,
    warnings: [...new Set(results.flatMap((r) => r.warnings))],
  };
}

export function draftToTxn(dr: Draft, source: Txn["source"], batchId: string): Txn {
  const { key: _k, include: _i, duplicateOf: _d, question: _q, fixedMatch: _f, learned: _l, ...rest } = dr;
  void _k;
  void _i;
  void _d;
  void _q;
  void _f;
  void _l;
  const t: Txn = { ...rest, id: uid("t"), source, batchId, createdAt: Date.now() };
  // drop empty optional fields to keep documents small
  for (const k of Object.keys(t) as (keyof Txn)[]) {
    const v = t[k];
    if (v === undefined || v === null || v === "") delete t[k];
  }
  return t;
}

// =====================================================================================
// 1b. Second opinion on transactions left as "other" / unexplained transfers

export interface CatSuggestion {
  id: string;
  category: string;
  necessity?: Necessity;
  why?: string;
}

export async function suggestCategories(ai: AI, d: AppData, txns: Txn[]): Promise<CatSuggestion[]> {
  const cats = EXPENSE_CATS_FOR_PROMPT();
  const list = txns.slice(0, 120).map((t) => ({ id: t.id, date: t.date, merchant: t.merchant, raw: t.raw, amount: t.amount, note: t.note }));
  const raw = await ai.json<{ items?: CatSuggestion[] }>(
    `Categorise these Israeli card/bank transactions for a personal finance app. Many are merchant names in Hebrew or transliterated; use your knowledge of Israeli businesses and chains. If a transaction is truly unknowable (a bare Bit/PayBox transfer with no note), keep "transfers" or "other".
Categories (id = label — what goes there):
${cats}
The user's own past rules (merchant → category): 
${rulesForPrompt(d, 80)}
Transactions:
${JSON.stringify(list)}
Reply with only JSON: {"items":[{"id":"","category":"","necessity":"need|want","why":"up to 6 Hebrew words"}]}`,
    { tier: "default", cache: false },
  );
  const ids = new Set(list.map((x) => x.id));
  return (raw.items ?? []).filter((x) => x && ids.has(x.id) && CAT[x.category]?.kind === "expense");
}

const EXPENSE_CATS_FOR_PROMPT = () =>
  CATEGORIES.filter((c) => c.kind === "expense")
    .map((c) => `${c.id} = ${c.label} — ${c.hint}`)
    .join("\n");

// =====================================================================================
// 2. Fixed expenses from a description
// =====================================================================================

export async function parseFixed(ai: AI, text: string): Promise<FixedExpense[]> {
  const cats = CATEGORIES.filter((c) => c.kind !== "income").map((c) => `${c.id} = ${c.label}`).join(", ");
  const raw = await ai.json<{ items?: Partial<FixedExpense>[] }>(
    `The user (Israel) describes their recurring expenses. Turn it into a list. Text:
"""
${text}
"""
Categories: ${cats}
kind is one of: rent, bill, subscription, insurance, loan, savings, education, other.
frequency is monthly | bimonthly | quarterly | yearly (Israeli water/arnona bills are often bimonthly; amounts are per charge).
essential: true for things needed to live (rent, utilities, basic phone, health insurance), false for optional (streaming, gym...).
Reply with only JSON: {"items":[{"name":"","amount":0,"category":"","kind":"bill","frequency":"monthly","day":null,"essential":true,"provider":null,"endDate":null,"note":null}]}
endDate as YYYY-MM only for things that end (loans). Names in Hebrew as the user wrote them.`,
    { tier: "default" },
  );
  return (raw.items ?? [])
    .filter((x) => x && x.name && num(x.amount))
    .map((x) => ({
      id: uid("f"),
      name: String(x.name),
      amount: Math.abs(num(x.amount)!),
      category: x.category && CAT[x.category] ? x.category : "other",
      kind: (x.kind as FixedExpense["kind"]) ?? "bill",
      frequency: (["monthly", "bimonthly", "quarterly", "yearly"].includes(String(x.frequency)) ? x.frequency : "monthly") as FixedExpense["frequency"],
      day: num(x.day) ?? undefined,
      essential: x.essential ?? true,
      provider: x.provider ?? undefined,
      endDate: x.endDate ?? undefined,
      note: x.note ?? undefined,
      active: true,
    }));
}

// =====================================================================================
// 3. The monthly report: honest critique
// =====================================================================================

/** Hebrew is gendered: address the person the way they chose. */
export function addressing(d: AppData): string {
  return d.profile?.address === "f" ? "addressing the user in the feminine second person singular (את)" : "addressing the user in the masculine second person singular (אתה)";
}

const TONES: Record<Tone, string> = {
  gentle: "Tone: a warm, encouraging coach. Truthful about problems, but leads with what is working and frames fixes as next steps.",
  honest:
    "Tone: a sharp friend who happens to be a CFO. Direct and specific, no sugar-coating, no lecturing, no filler. Says clearly what is a mistake and what is fine.",
  brutal:
    "Tone: roast mode. Unsparing, witty, a little savage about the numbers and habits (never about the person's worth, body, family or identity). Every jab must be backed by a number from the data, and the advice must still be genuinely useful.",
};

/** A compact, numbers-only picture of the person's finances for the AI. */
export function financeContext(d: AppData, month: string, opts: { maxTxns?: number } = {}) {
  const s = monthSummary(d, month);
  const b = baseline(d, month, 3);
  const txns = monthTxns(d, month);
  const maxTxns = opts.maxTxns ?? 260;
  const listed = [...txns]
    .filter((t) => t.kind !== "transfer")
    .sort((a, b2) => b2.amount - a.amount)
    .slice(0, maxTxns)
    .sort((a, b2) => (a.date < b2.date ? -1 : 1));
  const months = monthsWithData(d).filter((m) => m <= month).slice(-6);
  const nw = netWorth(d.accounts);
  const hs = healthScore(d, month);
  const plans = installmentPlans(d, month);
  const prevCommitments = d.commitments.filter((c) => c.month === month);
  const dupes = scanDuplicates(d).filter((g) => g.remove.some((t) => t.date.startsWith(month)));
  return {
    month,
    monthName: monthName(month),
    lifeStage: soldierContext(d),
    portfolioGoal: (() => {
      const g = portfolioGoal(d);
      if (!g) return null;
      const j = journey(d, g, dischargeExtras(d));
      return { target: g.target, now: Math.round(j.current), monthlyPace: Math.round(j.monthly), assumedReturn: j.rate, eta: j.eta, ageAtEta: j.ageAt, bestLevers: j.levers.map((l) => ({ what: l.label, perMonth: Math.round(l.monthly), monthsSooner: l.monthsSooner === Infinity ? "makes it reachable" : l.monthsSooner })) };
    })(),
    // rows the app believes are counted twice and the person has not cleaned yet: totals are inflated by this much
    ...(dupes.length ? { suspectedDuplicates: { rows: dupes.reduce((a, g) => a + g.remove.length, 0), inflatesSpendingBy: Math.round(dupes.reduce((a, g) => a + g.amount, 0)), note: "Say so once and judge the month as if they were gone; suggest the 'כפילויות' cleaner." } } : {}),
    profile: d.profile
      ? {
          age: d.profile.age,
          household: d.profile.household,
          city: d.profile.city,
          employment: d.profile.employment,
          expectedNetIncome: d.profile.expectedNetIncome,
          savingsTargetPct: d.profile.savingsTarget,
          whatMoneyIsFor: d.profile.values,
          wantsToFix: d.profile.painPoints,
        }
      : null,
    totals: {
      income: r0(s.income),
      spend: r0(s.spend),
      invested: r0(s.invest),
      leftOver: r0(s.net),
      savingsRatePct: Math.round(s.savingsRate * 100),
      need: r0(s.byNecessity.need),
      want: r0(s.byNecessity.want),
      fixedLinked: r0(s.fixed),
      transactions: s.count,
    },
    baseline3m: b.months.length
      ? { months: b.months, income: r0(b.income), spend: r0(b.spend), invested: r0(b.invest), savingsRatePct: Math.round(b.savingsRate * 100) }
      : null,
    categories: Object.entries(s.byCategory)
      .filter(([, v]) => Math.abs(v) >= 1)
      .sort((a, b2) => b2[1] - a[1])
      .map(([c, v]) => ({ id: c, name: catLabel(c), spend: r0(v), usual: b.byCategory[c] !== undefined ? r0(b.byCategory[c]) : null, budget: d.budgets[c] ?? null })),
    history: months.map((m) => {
      const x = monthSummary(d, m);
      return { month: m, income: r0(x.income), spend: r0(x.spend), invested: r0(x.invest) };
    }),
    topMerchants: s.topMerchants.slice(0, 15).map((m) => ({ name: m.name, total: r0(m.total), count: m.count, category: m.category })),
    transactions: listed.map((t) => {
      const parts = [t.date.slice(5), t.kind === "expense" ? "" : t.kind, t.merchant, r0(t.amount), t.category];
      if (t.note) parts.push(`note:${t.note}`);
      if (t.installment) parts.push(`installment ${t.installment.index}/${t.installment.total}`);
      if (t.worth) parts.push(`user-rated:${t.worth}`);
      if (t.share !== undefined && t.share < 1) parts.push(`user's share ${Math.round(t.share * 100)}%`);
      if (t.tags?.length) parts.push(`tags:${t.tags.join("/")}`);
      if (t.fixedId) parts.push("fixed");
      return parts.filter((x) => x !== "").join(" | ");
    }),
    transactionsOmitted: Math.max(0, txns.length - listed.length),
    fixed: d.fixed
      .filter((f) => f.active)
      .map((f) => ({ name: f.name, amount: f.amount, frequency: f.frequency, category: catLabel(f.category), essential: f.essential, provider: f.provider, lastReviewed: f.lastReviewed })),
    fixedMonthlyTotal: r0(fixedMonthlyTotal(d.fixed, month)),
    fixedThisMonth: fixedStatus(d, month).map((x) => ({ name: x.fixed.name, state: x.state, paid: r0(x.paid) })),
    untrackedRecurring: detectRecurring(d, month).slice(0, 10).map((r) => ({ merchant: r.merchant, avg: r0(r.avg), months: r.months })),
    priceIncreases: priceChanges(d, month),
    spikes: anomalies(d, month).map((a) => ({ category: catLabel(a.category), now: r0(a.now), usual: r0(a.usual) })),
    smallFrequentLeaks: leaks(d, month).map((l) => ({ category: catLabel(l.category), count: l.count, total: r0(l.total), yearly: r0(l.yearly) })),
    regretted: txns.filter((t) => t.worth === "regret").map((t) => `${t.merchant} ₪${r0(t.amount)}`),
    lovedOnes: txns.filter((t) => t.worth === "worth").map((t) => `${t.merchant} ₪${r0(t.amount)}`),
    openInstallments: plans.map((p) => ({ merchant: p.merchant, perMonth: r0(p.amount), left: p.remaining, endMonth: p.endMonth })),
    budgets: budgetLines(d, month).map((l) => ({ category: catLabel(l.category), limit: l.limit, spent: r0(l.spent), state: l.state })),
    accounts: d.accounts.map((a: Account) => ({
      name: a.name,
      type: a.type,
      balance: r0(a.balance),
      monthlyContribution: a.monthlyContribution,
      feeDepositPct: a.feeDeposit,
      feeBalancePct: a.feeBalance,
      track: a.track,
      interestRatePct: a.interestRate,
    })),
    netWorth: { net: r0(nw.net), liquid: r0(nw.liquid), longTerm: r0(nw.longTerm), invested: r0(nw.invested), debts: r0(nw.debts) },
    goals: d.goals.map((g) => ({ name: g.name, target: g.target, saved: g.saved, deadline: g.deadline })),
    healthScore: { score: hs.score, parts: hs.parts.map((p) => ({ label: p.label, score: p.score, value: p.value })) },
    payslip: d.months[month]?.payslip ?? null,
    journal: d.months[month]?.journal ?? null,
    commitmentsForThisMonth: prevCommitments.map((c) => ({ text: c.text, ...checkCommitment(c, d) })),
    hourlyNetWage: r0(hourlyRate(d)),
    yearsToFreedom: (() => {
      const y = yearsToFreedom(nw.invested + nw.longTerm, Math.max(0, s.income - s.spend), Math.max(1, b.spend || s.spend));
      return y === null ? null : Math.round(y);
    })(),
  };
}

export function reportPrompt(d: AppData, month: string, tone: Tone): string {
  const ctx = financeContext(d, month);
  const partial = month === currentMonth() ? `NOTE: ${monthName(month)} is still in progress (today ${todayStr()}); judge pace, not totals, and say so.` : "";
  return `You are the user's personal CFO and the most honest financial advisor they have ever had. They are Israeli, they use this app to manage money smarter, and they explicitly asked for real, honest criticism — what to cut, what NOT to cut, and how they are actually doing. Write in natural, fluent Hebrew, ${addressing(d)}. ${TONES[tone]}

Judge by these principles (Israeli context):
${principlesForPrompt()}

Current Israeli facts:
${ISRAEL_FACTS.map((f) => `- ${f}`).join("\n")}

THE DATA for ${monthName(month)} (₪, all amounts monthly unless stated). Use ONLY these numbers — never invent figures; when you compute something, it must follow from them. "user-rated:regret" means the user said the purchase was not worth it; "worth" means they loved it.
${partial}
\`\`\`json
${JSON.stringify(ctx)}
\`\`\`

WHAT TO WRITE
- Be specific: name merchants, categories and shekel amounts. No generic advice that could apply to anyone ("make a budget") unless tied to their numbers.
- cuts: concrete line items. verdict "cut" (stop), "reduce" (do less/cheaper), "keep" (fine as is), "protect" (aligned with what they value — explicitly tell them NOT to cut it), "reconsider" (needs a decision). Include at least one keep/protect item when the data supports it. monthlySaving is a realistic ₪ estimate.
- actions: the 3–5 highest-impact moves for next month, ordered by ₪ impact ÷ effort. Fixed-cost reductions and debt first. amount = estimated monthly ₪ impact.
- problems: real issues with their ₪ cost. wins: real good things (can be empty if there are none — do not flatter).
- patterns: behavioural observations (timing, frequency, emotional/impulse spending, lifestyle creep) — only if the data shows them.
- investing: one paragraph on savings, investments, fees and the long term, with Israeli specifics (keren hishtalmut, pension fees, index funds), or "" if no relevant data.
- israel: 0–3 Israel-specific opportunities that fit THIS user (tax credit points, keren hishtalmut, electricity supplier, cellular plan, insurance double-coverage, bank fees).
- commitmentsReview: judge each of last month's commitments if any were given (status kept|broken|partial|open + short comment).
- suggestedCommitments: 1–3 measurable commitments for next month; when it is a spending ceiling, give category id and targetAmount.
- score 0–100 and grade (A+, A, B, C, D, F) for how well this month was managed relative to their income and goals; headline is one punchy Hebrew sentence (the verdict); verdict is 2–4 sentences.
- potentialMonthly: total realistic monthly ₪ they could free up.

Reply with only this JSON:
{"score":0,"grade":"B","headline":"","verdict":"","wins":[{"title":"","detail":"","amount":0}],"problems":[{"title":"","detail":"","amount":0,"category":""}],"cuts":[{"what":"","verdict":"reduce","why":"","monthlySaving":0}],"actions":[{"title":"","detail":"","amount":0}],"patterns":[""],"investing":"","israel":[""],"commitmentsReview":[{"text":"","status":"kept","comment":""}],"suggestedCommitments":[{"text":"","category":null,"targetAmount":null}],"potentialMonthly":0}`;
}

export async function generateReport(ai: AI, d: AppData, month: string, tone: Tone, opts: AskOptions = {}): Promise<MonthReport> {
  const raw = await ai.json<Partial<MonthReport>>(reportPrompt(d, month, tone), { tier: "complex", cache: false, ...opts });
  const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  return {
    id: `r-${month}`,
    month,
    createdAt: Date.now(),
    tone,
    score: Math.max(0, Math.min(100, Number(raw.score) || 0)),
    grade: String(raw.grade ?? "—").slice(0, 3),
    headline: String(raw.headline ?? ""),
    verdict: String(raw.verdict ?? ""),
    wins: arr(raw.wins),
    problems: arr(raw.problems),
    cuts: arr(raw.cuts),
    actions: arr(raw.actions),
    patterns: arr<string>(raw.patterns).map(String),
    investing: raw.investing ? String(raw.investing) : "",
    israel: arr<string>(raw.israel).map(String).filter(Boolean),
    commitmentsReview: arr(raw.commitmentsReview),
    suggestedCommitments: arr(raw.suggestedCommitments),
    potentialMonthly: Number(raw.potentialMonthly) || 0,
  };
}

// =====================================================================================
// 3b. The year in review

export async function generateYear(ai: AI, d: AppData, year: string, tone: Tone, opts: AskOptions = {}): Promise<YearReport> {
  const y = yearStats(d, year);
  const ctx = {
    year,
    monthsTracked: y.months.length,
    income: r0(y.income),
    spend: r0(y.spend),
    invested: r0(y.invest),
    savingsRatePct: Math.round(y.savingsRate * 100),
    categories: y.byCategory.slice(0, 14).map(([c, v]) => ({ name: catLabel(c), total: r0(v), perMonth: r0(v / Math.max(1, y.months.length)) })),
    topMerchants: y.topMerchants.map((m) => ({ name: m.name, total: r0(m.total), visits: m.count })),
    biggestPurchase: y.biggest ? { merchant: y.biggest.merchant, amount: r0(y.biggest.amount), date: y.biggest.date } : null,
    bestMonth: y.bestMonth && { month: y.bestMonth.month, savingsRatePct: Math.round(y.bestMonth.rate * 100) },
    worstMonth: y.worstMonth && { month: y.worstMonth.month, savingsRatePct: Math.round(y.worstMonth.rate * 100) },
    regrettedTotal: r0(y.regret),
    lovedTotal: r0(y.loved),
    smallCafePurchases: y.smallCoffees,
    deliveryOrders: y.deliveryCount,
    monthlyReports: Object.values(d.reports)
      .filter((r) => r.month.startsWith(year))
      .map((r) => ({ month: r.month, score: r.score, headline: r.headline })),
    commitments: d.commitments.filter((c) => c.month.startsWith(year)).map((c) => ({ text: c.text, status: c.status })),
    netWorth: netWorth(d.accounts),
    goals: d.goals.map((g) => ({ name: g.name, target: g.target, saved: g.saved, deadline: g.deadline })),
    profile: d.profile ? { values: d.profile.values, wantsToFix: d.profile.painPoints, savingsTargetPct: d.profile.savingsTarget } : null,
  };
  const raw = await ai.json<Partial<YearReport>>(
    `You are the user's personal CFO writing their year-in-review for ${year}. They are Israeli and asked for honest, specific feedback. Write in fluent Hebrew, ${addressing(d)}. ${TONES[tone]}
Use ONLY these numbers (₪). Do not invent figures.
\`\`\`json
${JSON.stringify(ctx)}
\`\`\`
Principles to judge by:
${principlesForPrompt()}
Write:
- title: a short, punchy Hebrew title for their year (max 8 words).
- letter: 3–5 short paragraphs, separated by blank lines: what the year says about them with money, the biggest win, the biggest leak (with ₪ per year), what they did that matched their values, and where the next year's money really is.
- highlights: 3–5 short lines worth celebrating (numbers included).
- lowlights: 2–4 short honest lines (numbers included).
- resolutions: exactly 3 measurable money resolutions for next year; when one is a monthly spending ceiling, give the category id (one of: ${CATEGORIES.filter((c) => c.kind === "expense").map((c) => c.id).join(", ")}) and monthlyTarget.
- grade: A+, A, B, C, D or F for the year.
Reply with only JSON: {"title":"","letter":"","highlights":[""],"lowlights":[""],"resolutions":[{"text":"","category":null,"monthlyTarget":null}],"grade":"B"}`,
    { tier: "complex", cache: false, ...opts },
  );
  const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
  return {
    id: `y-${year}`,
    year,
    createdAt: Date.now(),
    tone,
    grade: String(raw.grade ?? "—").slice(0, 3),
    title: String(raw.title ?? ""),
    letter: String(raw.letter ?? ""),
    highlights: arr<string>(raw.highlights).map(String),
    lowlights: arr<string>(raw.lowlights).map(String),
    resolutions: arr<YearReport["resolutions"][number]>(raw.resolutions).slice(0, 5),
  };
}

// =====================================================================================
// 4. The CFO chat, with tools that read the person's real numbers
// =====================================================================================

export function chatRules(d: AppData): string {
  const month = currentMonth();
  const ctx = financeContext(d, month, { maxTxns: 60 });
  const prev = addMonths(month, -1);
  const prevCtx = d.months[prev] ? financeContext(d, prev, { maxTxns: 0 }) : null;
  return `You are "המצפן", the user's personal CFO inside their finance app. Answer in Hebrew (${addressing(d)}), concisely (short paragraphs or tight bullet lists, no headings unless asked), honestly and specifically, using their real numbers. If you need numbers that are not in the snapshot, call the tools — never guess figures. When you give advice, ground it in these principles:
${principlesForPrompt()}
Israeli facts: ${ISRAEL_FACTS.join("; ")}.
Today is ${todayStr()}. Tone preference: ${d.profile?.tone ?? "honest"}. Never recommend specific stocks; index funds, fees, and structure are fine. Remind them only when needed that you are not a licensed advisor.

SNAPSHOT (this month so far):
${JSON.stringify(ctx)}
${prevCtx ? `\nLAST MONTH TOTALS: ${JSON.stringify({ totals: prevCtx.totals, categories: prevCtx.categories })}` : ""}`;
}

export function chatTools(d: AppData): AITool[] {
  return [
    {
      name: "query_transactions",
      description:
        "Search the user's transactions. Returns up to 80 rows (date, merchant, amount, kind, category, note) plus the total of all matches. Filter by month (YYYY-MM), from/to months, category id, merchant text, kind, min/max amount, or tag (trip/event label).",
      inputSchema: {
        type: "object",
        properties: {
          month: { type: "string" },
          fromMonth: { type: "string" },
          toMonth: { type: "string" },
          category: { type: "string" },
          merchant: { type: "string" },
          kind: { type: "string", enum: ["expense", "income", "refund", "transfer", "investment"] },
          min: { type: "number" },
          max: { type: "number" },
          tag: { type: "string" },
        },
      },
      execute(input) {
        const q = input as Record<string, string | number | undefined>;
        const m = q.merchant ? normalizeMerchant(String(q.merchant)) : "";
        const rows = allTxns(d).filter((t) => {
          const tm = t.date.slice(0, 7);
          if (q.month && tm !== q.month) return false;
          if (q.fromMonth && tm < String(q.fromMonth)) return false;
          if (q.toMonth && tm > String(q.toMonth)) return false;
          if (q.category && t.category !== q.category) return false;
          if (q.kind && t.kind !== q.kind) return false;
          if (q.min !== undefined && t.amount < Number(q.min)) return false;
          if (q.max !== undefined && t.amount > Number(q.max)) return false;
          if (q.tag && !(t.tags ?? []).includes(String(q.tag))) return false;
          if (m && !normalizeMerchant(t.merchant).includes(m) && !normalizeMerchant(t.note ?? "").includes(m)) return false;
          return true;
        });
        return {
          count: rows.length,
          total: r0(rows.reduce((a, t) => a + (t.kind === "refund" ? -t.amount : t.amount), 0)),
          rows: rows.slice(0, 80).map((t) => ({ date: t.date, merchant: t.merchant, amount: t.amount, kind: t.kind, category: t.category, note: t.note })),
        };
      },
    },
    {
      name: "month_summary",
      description: "Totals for one month (YYYY-MM): income, spend, invested, savings rate, spend per category, top merchants.",
      inputSchema: { type: "object", properties: { month: { type: "string" } }, required: ["month"] },
      execute(input) {
        const month = String(input.month || currentMonth());
        const s = monthSummary(d, month);
        return {
          month,
          income: r0(s.income),
          spend: r0(s.spend),
          invested: r0(s.invest),
          savingsRatePct: Math.round(s.savingsRate * 100),
          categories: Object.fromEntries(Object.entries(s.byCategory).map(([k, v]) => [k, r0(v)])),
          topMerchants: s.topMerchants.slice(0, 10).map((x) => ({ name: x.name, total: r0(x.total), count: x.count })),
        };
      },
    },
    {
      name: "plan_and_wealth",
      description: "The user's fixed expenses, accounts (balances, fees), goals, budgets, open installment plans and safe-to-spend for this month.",
      execute() {
        const sts = safeToSpend(d);
        return {
          fixed: d.fixed.filter((f) => f.active).map((f) => ({ name: f.name, amount: f.amount, frequency: f.frequency, essential: f.essential })),
          accounts: d.accounts.map((a) => ({ name: a.name, type: a.type, balance: a.balance, feeDeposit: a.feeDeposit, feeBalance: a.feeBalance, monthly: a.monthlyContribution })),
          goals: d.goals,
          budgets: d.budgets,
          installments: installmentPlans(d).map((p) => ({ merchant: p.merchant, perMonth: p.amount, left: p.remaining })),
          safeToSpend: { left: r0(sts.left), perDay: r0(sts.perDay), daysLeft: sts.daysLeft },
        };
      },
    },
    {
      name: "compound",
      description: "Future value calculator: lump sum + monthly deposit at an annual return for N years (monthly compounding). Use for 'what if I invested X' questions.",
      inputSchema: {
        type: "object",
        properties: { start: { type: "number" }, monthly: { type: "number" }, annualReturnPct: { type: "number" }, years: { type: "number" } },
        required: ["monthly", "years"],
      },
      execute(input) {
        const v = futureValue(Number(input.start ?? 0), Number(input.monthly ?? 0), Number(input.annualReturnPct ?? 5) / 100, Number(input.years ?? 10));
        return { futureValue: r0(v), contributed: r0(Number(input.start ?? 0) + Number(input.monthly ?? 0) * 12 * Number(input.years ?? 10)) };
      },
    },
  ];
}

// =====================================================================================
// 5. Should I buy it?
// =====================================================================================

export interface PurchaseVerdict {
  verdict: "buy" | "wait" | "skip" | "cheaper";
  headline: string;
  reasons: string[];
  alternative?: string;
  waitDays?: number;
}

export async function judgePurchase(
  ai: AI,
  d: AppData,
  p: { item: string; price: number; why: string; wantedFor: string; installments: number },
  facts: Record<string, unknown>,
): Promise<PurchaseVerdict> {
  const ctx = financeContext(d, currentMonth(), { maxTxns: 0 });
  const raw = await ai.json<PurchaseVerdict>(
    `You are the user's honest personal CFO (Israel). They are thinking of buying something. Decide: buy, wait, skip, or cheaper (buy a cheaper alternative). Hebrew (${addressing(d)}), direct, specific to their numbers. Tone: ${d.profile?.tone ?? "honest"}.
Item: ${p.item}
Price: ₪${p.price}${p.installments > 1 ? ` in ${p.installments} installments` : ""}
Why they want it: ${p.why || "(not given)"}
How long they have wanted it: ${p.wantedFor || "(not given)"}
Pre-computed facts: ${JSON.stringify(facts)}
Their finances: ${JSON.stringify({ totals: ctx.totals, baseline3m: ctx.baseline3m, goals: ctx.goals, netWorth: ctx.netWorth, openInstallments: ctx.openInstallments, values: ctx.profile?.whatMoneyIsFor })}
Principles: waiting rule (72h over ₪300, 30 days over ₪1,500 for unplanned wants), installments are disguised debt, emergency fund first, experiences/time > things, spend freely on what they truly value.
Reply with only JSON: {"verdict":"wait","headline":"one sentence","reasons":["2-4 short reasons with numbers"],"alternative":"optional cheaper/smarter option or null","waitDays":null}`,
    { tier: "default", cache: false },
  );
  return {
    verdict: (["buy", "wait", "skip", "cheaper"].includes(raw.verdict) ? raw.verdict : "wait") as PurchaseVerdict["verdict"],
    headline: String(raw.headline ?? ""),
    reasons: Array.isArray(raw.reasons) ? raw.reasons.map(String).slice(0, 5) : [],
    alternative: raw.alternative ? String(raw.alternative) : undefined,
    waitDays: typeof raw.waitDays === "number" ? raw.waitDays : undefined,
  };
}

// =====================================================================================
// 6. Market check for a fixed bill (web search, no personal data)
// =====================================================================================

export async function marketCheck(ai: AI, f: FixedExpense, onText?: (t: string) => void) {
  return ai.ask(
    `בישראל, היום ${todayStr()}. אני משלם ₪${f.amount} ${f.frequency === "monthly" ? "לחודש" : "לחיוב"} על: ${catLabel(f.category)} — ${f.name}.
חפש מחירים עדכניים בשוק הישראלי לשירות מהסוג הזה ותגיד בקצרה ובעברית: האם אני משלם יותר מדי, מה החלופות הזולות כרגע (עם מחירים), ומה בדיוק לעשות (למשל מה להגיד בשיחה לשימור לקוחות). עד 8 שורות.`,
    { webSearch: true, tier: "default", onText },
  );
}

// =====================================================================================
// 7. One-line insight for the home screen (cheap, cached per day)
// =====================================================================================

export async function dailyNudge(ai: AI, d: AppData): Promise<string> {
  const month = currentMonth();
  const s = monthSummary(d, month);
  const sts = safeToSpend(d, month);
  const top = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1])[0];
  const r = await ai.ask(
    `כתוב משפט אחד בעברית (עד 22 מילים), חד ואישי, כתזכורת יומית למשתמש באפליקציית כספים. בלי אימוג'י, בלי מירכאות. נתונים: נשאר להוציא החודש ₪${r0(sts.left)}, ₪${r0(sts.perDay)} ליום, ${sts.daysLeft} ימים. הוצאה הכי גדולה: ${top ? `${catLabel(top[0])} ₪${r0(top[1])}` : "אין"}. טון: ${d.profile?.tone ?? "honest"}.`,
    { tier: "quick", cache: { gcTime: 6 * 3600 * 1000 } },
  );
  return r.text.trim();
}

export { CATEGORIES };
