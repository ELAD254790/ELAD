const nf0 = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let hidden = false;
export function setHideAmounts(v: boolean) {
  hidden = v;
}

/** ₪1,234 (rounded) — the default money format. */
export function ils(n: number, opts: { cents?: boolean; sign?: boolean } = {}): string {
  if (hidden) return "₪•••";
  const v = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(v);
  const body = opts.cents && abs < 1000 && abs % 1 !== 0 ? nf2.format(abs) : nf0.format(Math.round(abs));
  const sign = v < 0 ? "−" : opts.sign && v > 0 ? "+" : "";
  return `${sign}₪${body}`;
}

/** Compact: ₪12.4K / ₪1.2M */
export function ilsShort(n: number): string {
  if (hidden) return "₪•••";
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}₪${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 10_000) return `${sign}₪${Math.round(abs / 1000)}K`;
  if (abs >= 1000) return `${sign}₪${(abs / 1000).toFixed(1)}K`;
  return `${sign}₪${Math.round(abs)}`;
}

export function pct(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

export function num(n: number): string {
  return nf0.format(Math.round(n));
}

// ---------- dates (always local, never toISOString) ----------

export function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function currentMonth(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

export function monthDiff(a: string, b: string): number {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

/** Parse YYYY-MM-DD as a local date. */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

const HE_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const HE_MONTHS_SHORT = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
export const HE_DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const HE_DAYS_SHORT = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

export function monthName(month: string, withYear = true): string {
  const [y, m] = month.split("-").map(Number);
  return withYear ? `${HE_MONTHS[m - 1]} ${y}` : HE_MONTHS[m - 1];
}

export function monthShort(month: string): string {
  const [, m] = month.split("-").map(Number);
  return HE_MONTHS_SHORT[m - 1];
}

export function dayLabel(date: string): string {
  const d = parseDate(date);
  const t = todayStr();
  if (date === t) return "היום";
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (date === todayStr(y)) return "אתמול";
  return `יום ${HE_DAYS[d.getDay()]}, ${d.getDate()} ב${HE_MONTHS[d.getMonth()]}`;
}

export function shortDate(date: string): string {
  const d = parseDate(date);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

export function uid(prefix = ""): string {
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}${Date.now().toString(36)}${r}`;
}

export function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

export function sum<T>(arr: T[], f: (x: T) => number): number {
  let s = 0;
  for (const x of arr) s += f(x);
  return s;
}

export function round(n: number, step = 1) {
  return Math.round(n / step) * step;
}
