/* The built-in critique: for every category, a verdict with the full reasoning, from the person's own numbers.
 * No AI needed — it is always there, and the AI report goes deeper on top of it. */
import type { AppData, Txn } from "./types";
import { CAT, catLabel, normalizeMerchant } from "./categories";
import { addMonths, currentMonth, daysInMonth, ils, monthOf, parseDate, pct, todayStr } from "./format";
import { futureValue, monthSummary, monthsWithData, spendValue } from "./analytics";

export type Tier = "must" | "should" | "can" | "keep" | "protect";

export const TIER_INFO: Record<Tier, { label: string; title: string; blurb: string }> = {
  must: { label: "חייב לוותר", title: "חייב לוותר או לתקן", blurb: "כסף שיוצא בלי לתת לך כלום, או מעבר למה שאתה יכול להרשות לעצמך. כאן אין דילמה." },
  should: { label: "כדאי לצמצם", title: "כדאי לצמצם", blurb: "הוצאות שגדלו מעבר לסביר או שאתה עצמך לא מרוצה מהן. לא לבטל — להוריד." },
  can: { label: "אפשר לוותר", title: "אפשר לוותר אם צריך", blurb: "בסדר כמו שהן, אבל זה המקום הראשון לחפש כסף כשרוצים לחסוך יותר." },
  keep: { label: "בסדר", title: "בסדר — תשאיר", blurb: "הוצאות הכרחיות בגבולות הסביר. אפשר לייעל, אין צורך לוותר." },
  protect: { label: "אל תוותר", title: "אל תוותר על זה", blurb: "דברים שחשובים לך ושווים לך את הכסף. קיצוץ כאן יעלה לך באושר יותר ממה שיחסוך." },
};

/** Rough share-of-net-income ceilings for a single earner in Israel. Guidelines, not rules. */
const CEILING: Record<string, number> = {
  housing: 0.33,
  utilities: 0.05,
  telecom: 0.025,
  groceries: 0.13,
  dining: 0.05,
  delivery: 0.03,
  transport: 0.12,
  health: 0.05,
  insurance: 0.05,
  subscriptions: 0.02,
  fitness: 0.03,
  shopping: 0.05,
  clothing: 0.04,
  home: 0.04,
  entertainment: 0.05,
  travel: 0.08,
  education: 0.1,
  personal_care: 0.025,
  gifts: 0.04,
  kids: 0.15,
  pets: 0.03,
  fees: 0,
  cash: 0.05,
  transfers: 0.05,
  other: 0.04,
};

/** Practical, Israel-specific moves per category. */
export const TIPS: Record<string, string[]> = {
  delivery: ["ערב משלוח אחד קבוע בשבוע — את השאר מבשלים", "בישול כפול פעמיים בשבוע והקפאת מנות לימים עמוסים", "להוציא את אפליקציית המשלוחים מהמסך הראשי: חיכוך קטן מוריד הזמנות"],
  dining: ["קפה מהבית או בתרמוס בימי עבודה", "סכום קבוע לבילויים בתחילת החודש — כשנגמר, נגמר", "לבדוק אם יש תן ביס/סיבוס מהעבודה לארוחות צהריים"],
  groceries: ["רשימה קבועה וקנייה גדולה אחת בשבוע במקום כמה קטנות", "מוצרי בסיס ברשת זולה (רמי לוי, אושר עד, יוחננוף) ומותג פרטי", "מבצעים רק על מה שכבר ברשימה — לא 'כי זה במבצע'"],
  telecom: ["חבילת סלולר של בערך ₪30–40 בחודש מספיקה לרוב האנשים", "שיחה למחלקת שימור לפני מעבר — לרוב מקבלים הנחה מיד", "אינטרנט: להשוות מחירי סיבים בין ספקים פעם בשנה"],
  subscriptions: ["לעבור על כל המנויים ולבטל כל מה שלא השתמשת בו בחודש האחרון", "מנוי סטרימינג אחד בכל פעם, ולהחליף כל כמה חודשים", "לבדוק כפילויות: שני שירותי ענן, שתי אפליקציות שעושות אותו דבר"],
  insurance: ["לבדוק בהר הביטוח (משרד האוצר) אם אתה משלם פעמיים על אותו כיסוי", "ביטוח בריאות פרטי מול השב״ן של הקופה — לא תמיד צריך את שניהם", "ביטוח רכב ודירה: 3 הצעות מחיר בכל חידוש"],
  utilities: ["מעבר לספק חשמל פרטי: כ-6% הנחה קבועה, שיחה אחת", "לבדוק זכאות להנחה בארנונה", "מזגן על 24–25 מעלות ודוד על טיימר"],
  transport: ["רב-קו חופשי חודשי אם נוסעים הרבה בתחבורה ציבורית", "דלק: מועדון לקוחות או תחנה זולה קבועה", "לבדוק בכנות אם רכב (או רכב שני) באמת נחוץ — זו אחת ההוצאות הגדולות בישראל"],
  health: ["לבדוק החזרים מהשב״ן על טיפולים, משקפיים ותרופות", "להשוות מחירי תרופות בין פארם לבית המרקחת של הקופה"],
  fitness: ["אם אתה הולך פחות מ-8 פעמים בחודש — כרטיסייה זולה יותר ממנוי", "שיחת שימור לפני חידוש המנוי"],
  shopping: ["כלל 72 השעות לכל קנייה לא מתוכננת מעל ₪300", "רשימת משאלות במקום קנייה מיידית — אחרי שבוע רוב הדברים כבר לא מעניינים", "לא לשמור את פרטי האשראי באתרים ובאפליקציות"],
  clothing: ["לקנות לפי רשימה של מה שחסר, פעם-פעמיים בעונה", "עלות לשימוש: פריט שלובשים 50 פעם שווה יותר מ-5 פריטי מבצע"],
  home: ["קניות לבית רק מרשימה, ולהשוות מחיר (זאפ) לפני כל קנייה מעל ₪200"],
  entertainment: ["הטבות של מועדון הכרטיס על סרטים והופעות", "לקבוע מראש סכום חודשי לבילויים"],
  travel: ["יעד חיסכון חודשי לחופשה מראש — במקום לשלם בתשלומים אחרי", "התראות מחיר לטיסות, וטיסה באמצע השבוע"],
  education: ["השקעה בעצמך היא הוצאה טובה — לבדוק שיש לה החזר (שכר, הזדמנות)", "קרן השתלמות יכולה לממן קורסים מקצועיים"],
  personal_care: ["להרחיק תורים בשבוע אחד — חוסך כ-20% בשנה"],
  gifts: ["תקציב שנתי למתנות ולאירועים, מחולק ל-12", "ליום הולדת — מתנה משותפת עם חברים"],
  kids: ["לבדוק נקודות זיכוי והטבות מס על ילדים", "חוג אחד בכל פעם, ומה שמשתמשים בו באמת"],
  pets: ["אוכל בקנייה מרוכזת, וביטוח לחיות מחמד לפני שקורה משהו"],
  fees: ["מסלול עמלות בסיסי בבנק או מעבר לבנק דיגיטלי", "לבקש ביטול דמי כרטיס — לרוב מסכימים", "לעולם לא להיכנס למינוס: זו ההלוואה הכי יקרה שיש"],
  debt: ["לסגור קודם את ההלוואה עם הריבית הגבוהה", "לבדוק מחזור או איחוד הלוואות בריבית נמוכה יותר"],
  housing: ["שכר דירה מעל שליש מההכנסה חונק את כל השאר — לשקול שותף או דירה קטנה יותר במעבר הבא", "לבדוק זכאות להנחה בארנונה"],
  cash: ["מזומן נעלם בלי עקבות — לרשום כל הוצאה בהוספה המהירה", "למשוך פעם בשבוע סכום קבוע"],
  transfers: ["להוסיף הערה לכל העברה בביט — אחרת אי אפשר לדעת על מה הלך הכסף", "לבקש החזר מחברים מיד אחרי ארוחה משותפת"],
  other: ["לסווג את התנועות האלה — מה שלא מסווג לא ניתן לשפר"],
};

/** Words in the person's own "what money is for" text that point at a category. */
const VALUE_WORDS: Record<string, string[]> = {
  travel: ["טיול", "טיולים", "חופשה", "חופשות", "חו״ל", "חול", "טיסות", "נסיעות"],
  dining: ["מסעדה", "מסעדות", "ארוחות", "אוכל טוב", "קפה", "בילוי", "חברים"],
  entertainment: ["הופעות", "סרטים", "בילויים", "תיאטרון", "מוזיקה"],
  fitness: ["ספורט", "כושר", "חדר כושר", "ריצה", "יוגה"],
  education: ["לימודים", "קורסים", "ספרים", "ללמוד"],
  clothing: ["בגדים", "אופנה"],
  gifts: ["מתנות", "משפחה", "לתת"],
  kids: ["ילדים", "הילדים"],
  pets: ["כלב", "חתול", "חיות"],
  home: ["בית", "עיצוב"],
  health: ["בריאות"],
  shopping: ["גאדג'טים", "טכנולוגיה", "צילום", "ציוד"],
};

export interface CritiqueItem {
  category: string;
  tier: Tier;
  monthly: number; // typical monthly spend in the window
  share: number; // of net income
  ceiling?: number; // ₪ guideline ceiling
  saving: number; // realistic ₪ per month if acted on
  headline: string;
  reasons: string[];
  tips: string[];
}

export interface Critique {
  window: string[]; // months judged
  partial: boolean;
  income: number;
  spend: number;
  items: CritiqueItem[];
  totals: Record<Tier, number>; // ₪ per month that could be freed, by tier
  summary: string;
}

function judgedMonths(d: AppData): { months: string[]; partial: boolean } {
  const cur = currentMonth();
  const complete = monthsWithData(d).filter((m) => m < cur).slice(-3);
  if (complete.length) return { months: complete, partial: false };
  return { months: d.months[cur]?.txns.length ? [cur] : [], partial: true };
}

/** Scale a running month to a full month so it can be compared. */
function fullMonthFactor(month: string): number {
  const today = todayStr();
  if (monthOf(today) !== month) return 1;
  const day = parseDate(today).getDate();
  return daysInMonth(month) / Math.max(7, day);
}

export function critique(d: AppData): Critique {
  const { months, partial } = judgedMonths(d);
  const empty: Critique = { window: months, partial, income: 0, spend: 0, items: [], totals: { must: 0, should: 0, can: 0, keep: 0, protect: 0 }, summary: "" };
  if (!months.length) return empty;
  const n = months.length;
  const sums = months.map((m) => ({ m, s: monthSummary(d, m), f: fullMonthFactor(m) }));
  const income = Math.max(sums.reduce((a, x) => a + x.s.income, 0) / n, d.profile?.expectedNetIncome ?? 0);
  const spend = sums.reduce((a, x) => a + x.s.spend * x.f, 0) / n;
  const txns: Txn[] = months.flatMap((m) => d.months[m]?.txns ?? []);
  const earlier = monthsWithData(d).filter((m) => m < months[0]).slice(-3);
  const earlierAvg = (c: string) => (earlier.length ? earlier.reduce((a, m) => a + (monthSummary(d, m).byCategory[c] ?? 0), 0) / earlier.length : null);
  const values = (d.profile?.values ?? "").toLowerCase();
  const overspending = income > 0 && spend > income;
  const household = Math.max(1, d.profile?.household ?? 1);

  const cats = new Map<string, number>();
  for (const x of sums) for (const [c, v] of Object.entries(x.s.byCategory)) cats.set(c, (cats.get(c) ?? 0) + (v * x.f) / n);

  // the same bill twice in a month
  const doubles = new Map<string, number>();
  for (const m of months) {
    const seen = new Map<string, Txn[]>();
    for (const t of d.months[m]?.txns ?? []) {
      if (t.kind !== "expense" || (t.installment && t.installment.total > 1)) continue;
      if (!["subscriptions", "telecom", "insurance", "fitness", "utilities"].includes(t.category) && !t.fixedId) continue;
      const k = `${normalizeMerchant(t.merchant)}|${Math.round(t.amount)}`;
      seen.set(k, [...(seen.get(k) ?? []), t]);
    }
    for (const list of seen.values()) if (list.length > 1) doubles.set(list[0].category, (doubles.get(list[0].category) ?? 0) + list[0].amount * (list.length - 1));
  }

  const items: CritiqueItem[] = [];
  for (const [c, monthly] of cats) {
    if (monthly < 30 || !CAT[c] || CAT[c].kind !== "expense") continue;
    if (c === "taxes") continue;
    const list = txns.filter((t) => t.category === c && t.kind === "expense");
    const count = list.length / n;
    const avgTicket = list.length ? list.reduce((a, t) => a + spendValue(t), 0) / list.length : 0;
    const regret = list.filter((t) => t.worth === "regret").reduce((a, t) => a + spendValue(t), 0) / n;
    const loved = list.filter((t) => t.worth === "worth").reduce((a, t) => a + spendValue(t), 0) / n;
    const rated = list.filter((t) => t.worth).reduce((a, t) => a + spendValue(t), 0) / n;
    const share = income > 0 ? monthly / income : 0;
    const ceilShare = CEILING[c] !== undefined ? CEILING[c] * (["groceries", "kids", "home"].includes(c) ? 1 + 0.35 * (household - 1) : 1) : undefined;
    const ceiling = ceilShare !== undefined && income > 0 ? ceilShare * income : undefined;
    const over = ceiling !== undefined ? monthly - ceiling : 0;
    const prev = earlierAvg(c);
    const growth = prev && prev > 50 ? monthly / prev - 1 : null;
    const valued = (VALUE_WORDS[c] ?? []).some((w) => values.includes(w)) || values.includes(catLabel(c));
    const need = CAT[c].necessity === "need";
    const yearly = monthly * 12;
    const smallMany = count >= 8 && avgTicket <= 80;

    const reasons: string[] = [];
    reasons.push(`${ils(monthly)} בחודש${income > 0 ? ` — ${pct(share, share < 0.1 ? 1 : 0)} מההכנסה` : ""}. בשנה: ${ils(yearly)}.`);
    if (ceiling !== undefined && c !== "fees") {
      reasons.push(over > 0 ? `קו מנחה: עד בערך ${pct(ceilShare!, 1)} מההכנסה (${ils(ceiling)} אצלך) — אתה מעליו ב-${ils(over)}.` : `בתוך הקו המנחה (עד ${ils(ceiling)} בחודש אצלך).`);
    }
    if (growth !== null && Math.abs(growth) >= 0.2) reasons.push(growth > 0 ? `עלה ב-${pct(growth)} לעומת התקופה שלפני.` : `ירד ב-${pct(-growth)} לעומת התקופה שלפני — כל הכבוד.`);
    if (count >= 2) reasons.push(`${count.toFixed(count < 10 ? 1 : 0)} פעמים בחודש, ממוצע ${ils(avgTicket)} לפעם.`);
    if (regret > 0) reasons.push(`סימנת ${ils(regret)} מזה בחודש כ"חבל על הכסף".`);
    if (loved > 0 && rated > 0) reasons.push(`סימנת ${ils(loved)} מזה כ"היה שווה".`);
    if (valued) reasons.push("כתבת שזה חשוב לך.");
    if (doubles.get(c)) reasons.push(`נראה חיוב כפול של ${ils(doubles.get(c)!)} — כדאי לבדוק עם החברה.`);

    let tier: Tier;
    let saving = 0;
    if (c === "fees" || c === "debt" || doubles.get(c)) {
      tier = "must";
      saving = c === "debt" ? 0 : c === "fees" ? monthly * 0.9 : doubles.get(c)! / n;
      if (c === "fees") reasons.push("עמלות וריביות לא קונות לך כלום. רוב העמלות אפשר לבטל בשיחה אחת.");
    } else if (regret >= 150 && regret >= monthly * 0.4) {
      tier = "must";
      saving = regret;
      reasons.push("אתה בעצמך אומר שרוב הכסף הזה לא היה שווה. זה החיסכון הכי קל שיש.");
    } else if (overspending && !need && !valued && over > 100) {
      tier = "must";
      saving = Math.max(over, monthly * 0.4);
      reasons.push(`אתה מוציא יותר ממה שנכנס (${ils(spend - income)} בחודש בממוצע), אז רצונות מעל הסביר הם הדבר הראשון שיורד.`);
    } else if (valued && (ceiling === undefined || monthly <= ceiling * 1.6) && regret < monthly * 0.3) {
      tier = "protect";
      reasons.push("זה בדיוק סוג ההוצאה שכסף אמור לקנות — חוויות ודברים שחשובים לך. תשמור עליה, ותחתוך במקומות אחרים.");
    } else if (!need && ((over > 150 && ceiling !== undefined && monthly > ceiling * 1.2) || (growth !== null && growth >= 0.3 && monthly - (prev ?? 0) > 150) || smallMany || regret >= 100)) {
      tier = "should";
      saving = Math.max(over > 0 ? over : 0, regret, monthly * 0.3);
      if (smallMany) reasons.push(`הרבה קניות קטנות — מהסוג שלא שמים לב אליו. ${ils(yearly)} בשנה; מושקע זה היה כ-${ils(futureValue(0, monthly, 0.05, 10))} בעוד 10 שנים.`);
    } else if (need && over > 200 && ceiling !== undefined) {
      tier = "should";
      saving = Math.min(over, monthly * 0.2);
      reasons.push("זו הוצאה הכרחית, אבל גבוהה מהמקובל — שווה לבדוק ספק, תוכנית או הרגל זול יותר.");
    } else if (!need && monthly >= 150) {
      tier = "can";
      saving = monthly * 0.25;
    } else if (need && ["telecom", "insurance", "utilities", "groceries", "transport"].includes(c) && monthly >= 150) {
      tier = "can";
      saving = monthly * 0.1;
      reasons.push("הכרחי — אבל אפשר לשלם פחות על אותו דבר.");
    } else {
      tier = "keep";
    }

    const headline =
      tier === "must"
        ? `${catLabel(c)}: לעצור את זה`
        : tier === "should"
          ? `${catLabel(c)}: להוריד בערך ${ils(Math.round(saving / 10) * 10)} בחודש`
          : tier === "can"
            ? `${catLabel(c)}: מקור לחיסכון אם תצטרך`
            : tier === "protect"
              ? `${catLabel(c)}: שווה לך — תשמור`
              : `${catLabel(c)}: בסדר`;

    items.push({ category: c, tier, monthly, share, ceiling, saving: Math.max(0, Math.round(saving)), headline, reasons, tips: TIPS[c] ?? [] });
  }

  const order: Tier[] = ["must", "should", "can", "protect", "keep"];
  items.sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || b.saving - a.saving || b.monthly - a.monthly);
  const totals: Record<Tier, number> = { must: 0, should: 0, can: 0, keep: 0, protect: 0 };
  for (const it of items) totals[it.tier] += it.saving;
  const freed = totals.must + totals.should;
  const rate = income > 0 ? (income - spend) / income : 0;
  const summary =
    income <= 0
      ? "אין עדיין הכנסה רשומה, אז הביקורת מתבססת רק על ההוצאות. הוסף משכורת או הכנסה צפויה כדי לקבל תמונה מלאה."
      : overspending
        ? `אתה מוציא בממוצע ${ils(spend)} בחודש — ${ils(spend - income)} יותר ממה שנכנס. ${freed > 0 ? `בצעדים החובה והמומלצים למטה אפשר לפנות כ-${ils(freed)} בחודש.` : ""}`
        : rate < (d.profile?.savingsTarget ?? 15) / 100
          ? `נשארים לך כ-${pct(rate)} מההכנסה, מתחת ליעד שלך (${d.profile?.savingsTarget ?? 15}%). ${freed > 0 ? `הצעדים למטה מפנים כ-${ils(freed)} בחודש — ${ils(freed * 12)} בשנה.` : ""}`
          : `נשארים לך כ-${pct(rate)} מההכנסה — מעל היעד. ${freed > 0 ? `ועדיין יש כ-${ils(freed)} בחודש שהולכים לדברים שלא שווים את זה.` : "אין כאן בזבוז בולט. תמשיך כך."}`;
  return { window: months, partial, income, spend, items, totals, summary };
}

/** The window as words: "ספטמבר–נובמבר". */
export function windowLabel(c: Critique, name: (m: string) => string): string {
  if (!c.window.length) return "";
  if (c.window.length === 1) return name(c.window[0]) + (c.partial ? " (עד היום)" : "");
  return `${name(c.window[0])}–${name(c.window[c.window.length - 1])}`;
}

export { addMonths };
