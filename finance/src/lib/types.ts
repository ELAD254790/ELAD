// Core data model for Matzpen (מצפן). All money is stored in ILS (₪) as positive numbers;
// `kind` says which way it moves.

export type TxnKind = "expense" | "income" | "refund" | "transfer" | "investment";
export type Necessity = "need" | "want" | "save";
export type Worth = "worth" | "meh" | "regret";
export type Tone = "gentle" | "honest" | "brutal";

export interface Installment {
  index: number; // which payment this is (1-based)
  total: number; // number of payments
}

export interface Txn {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // ILS, positive
  kind: TxnKind;
  merchant: string;
  raw?: string; // text as it appeared on the statement
  category: string;
  necessity?: Necessity;
  note?: string;
  tags?: string[];
  installment?: Installment | null;
  originalAmount?: number;
  originalCurrency?: string;
  payment?: string; // card / bit / cash ...
  source: "screenshot" | "text" | "manual" | "fixed" | "import";
  fixedId?: string;
  batchId?: string;
  confidence?: number;
  worth?: Worth; // "was it worth it?" — drives value-based critique
  share?: number; // the person's own part of a shared expense (0..1); missing = all of it
  createdAt: number;
}

export interface Payslip {
  gross?: number;
  net?: number;
  incomeTax?: number;
  nationalInsurance?: number; // ביטוח לאומי + בריאות
  pensionEmployee?: number;
  pensionEmployer?: number;
  severance?: number;
  hishtalmutEmployee?: number;
  hishtalmutEmployer?: number;
  creditPoints?: number;
  hours?: number;
  notes?: string[];
}

export interface MonthDoc {
  id: string; // m-YYYY-MM
  month: string; // YYYY-MM
  txns: Txn[];
  payslip?: Payslip | null;
  journal?: string; // free text the user wrote about the month
  updatedAt: number;
}

export type FixedKind =
  | "rent"
  | "bill"
  | "subscription"
  | "insurance"
  | "loan"
  | "savings"
  | "education"
  | "other";

export interface FixedExpense {
  id: string;
  name: string;
  amount: number; // per occurrence
  category: string;
  kind: FixedKind;
  frequency: "monthly" | "bimonthly" | "quarterly" | "yearly";
  day?: number; // day of month it is charged
  essential: boolean;
  provider?: string;
  endDate?: string; // YYYY-MM for loans/commitments that end
  lastReviewed?: string; // YYYY-MM-DD when the price was last checked
  note?: string;
  active: boolean;
  matchHints?: string[]; // statement texts that identify this expense
}

export type AccountType =
  | "checking"
  | "savings"
  | "money_market"
  | "brokerage"
  | "pension"
  | "hishtalmut"
  | "gemel"
  | "crypto"
  | "real_estate"
  | "cash"
  | "loan"
  | "mortgage"
  | "other_asset"
  | "other_debt";

export interface BalancePoint {
  date: string; // YYYY-MM-DD
  balance: number;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  provider?: string;
  balance: number; // positive; liabilities are positive numbers too (type tells)
  monthlyContribution?: number;
  feeDeposit?: number; // % from deposits
  feeBalance?: number; // % per year from balance
  track?: string; // investment track, e.g. "S&P 500", "מניות"
  liquid: boolean;
  interestRate?: number; // for loans, % per year
  history: BalancePoint[];
  note?: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  deadline?: string; // YYYY-MM
  priority: 1 | 2 | 3;
  kind: "emergency" | "purchase" | "travel" | "home" | "freedom" | "portfolio" | "other";
  note?: string;
  savedAt?: string; // YYYY-MM-DD when `saved` was last set by hand; investing after it adds up on its own
  monthly?: number; // planned monthly contribution (else: what the person actually invests)
  rate?: number; // assumed yearly return for the projection, e.g. 0.06
  includeGrant?: boolean; // count the discharge grant as invested when it arrives
  createdAt: number;
}

export interface Service {
  start?: string; // YYYY-MM enlisted
  end?: string; // YYYY-MM expected discharge
  track?: "combat" | "support" | "rear"; // לוחם / תומך לחימה / עורפי — sets the grant and deposit rates
}

export interface Profile {
  name: string;
  age?: number;
  household: number;
  city?: string;
  expectedNetIncome?: number; // monthly
  hoursPerMonth?: number; // for "hours of life"
  savingsTarget: number; // % of income
  tone: Tone;
  values: string; // what money is for, what you love spending on
  painPoints?: string; // what you want to fix
  employment: "employee" | "self" | "both" | "student" | "soldier" | "other";
  service?: Service; // mandatory military / national service, for soldiers
  address?: "m" | "f"; // how the advisor addresses the person in Hebrew
  payday?: number;
  onboarded: boolean;
  createdAt: number;
}

export interface MerchantRule {
  category: string;
  necessity?: Necessity;
  name?: string; // nicer display name
  about?: string; // what this place is, in the person's words ("המספרה של אבי")
  aliases?: string[]; // other spellings seen on statements
  hits: number;
  updatedAt: number;
}

export interface Commitment {
  id: string;
  text: string;
  category?: string;
  targetAmount?: number; // monthly spend ceiling for the category, if numeric
  month: string; // month it applies to (YYYY-MM)
  status: "open" | "kept" | "broken" | "partial";
  createdAt: number;
}

export type ChallengeType = "no_delivery_week" | "no_spend_weekend" | "dining_cap_month" | "no_shopping_10" | "coffee_home_week" | "save_target_month" | "want_cap_week";

export interface Challenge {
  id: string;
  type: ChallengeType;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD, inclusive
  target?: number; // ceiling (cap) or amount to move (save)
  baseline?: number; // what this window usually costs — the win is measured against it
  quit?: boolean;
  createdAt: number;
}

export interface ReportItem {
  title: string;
  detail: string;
  amount?: number; // ₪ per month impact
  category?: string;
}

export interface CutItem {
  what: string;
  verdict: "cut" | "reduce" | "keep" | "protect" | "reconsider";
  why: string;
  monthlySaving?: number;
}

export interface MonthReport {
  id: string; // r-YYYY-MM
  month: string;
  createdAt: number;
  tone: Tone;
  score: number; // 0-100
  grade: string; // A+ .. F
  headline: string;
  verdict: string; // paragraph
  wins: ReportItem[];
  problems: ReportItem[];
  cuts: CutItem[];
  actions: ReportItem[];
  patterns: string[];
  investing?: string;
  israel?: string[]; // local-specific tips
  commitmentsReview?: { text: string; status: Commitment["status"]; comment: string }[];
  suggestedCommitments?: { text: string; category?: string; targetAmount?: number }[];
  potentialMonthly?: number;
}

export interface YearReport {
  id: string; // y-YYYY
  year: string;
  createdAt: number;
  tone: Tone;
  grade: string;
  title: string;
  letter: string;
  highlights: string[];
  lowlights: string[];
  resolutions: { text: string; category?: string; monthlyTarget?: number }[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  at: number;
}

export interface Settings {
  accuracy: "complex" | "default" | "quick";
  showCents: boolean;
  hideAmounts: boolean; // privacy blur
  apiKey?: string; // only for standalone (non-Claude) hosting
  apiModel?: string;
  dupIgnore?: string[]; // pairs the person said are NOT duplicates
}

export interface AppData {
  profile: Profile | null;
  months: Record<string, MonthDoc>; // keyed by YYYY-MM
  fixed: FixedExpense[];
  accounts: Account[];
  goals: Goal[];
  budgets: Record<string, number>; // category -> monthly limit
  rules: Record<string, MerchantRule>; // normalized merchant -> rule
  commitments: Commitment[];
  challenges: Challenge[];
  reports: Record<string, MonthReport>; // YYYY-MM -> report
  years: Record<string, YearReport>; // YYYY -> yearly review
  chat: ChatMessage[];
  settings: Settings;
}

// Candidate transaction coming back from the AI reader, before the person approves it.
export interface Draft extends Omit<Txn, "id" | "createdAt" | "source"> {
  key: string;
  include: boolean;
  duplicateOf?: string | null; // a saved txn id, another draft's key, or "card" for a card lump sum
  dupReason?: string; // why it was taken out, in Hebrew
  dupSure?: boolean;
  question?: string | null;
  fixedMatch?: string | null;
  learned?: boolean; // category came from a learned rule
}
