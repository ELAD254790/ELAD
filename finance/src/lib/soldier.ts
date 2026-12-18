/* Money for someone in mandatory service: what is waiting at discharge, what not to lose, and what to do now.
 * Amounts are per month of service, linked to the CPI; values as published for October 2026 by the Ministry of
 * Defense's Discharged Soldiers Unit (האגף לחיילים משוחררים) and summarized by Bizportal/Kol Zchut.
 * The exact personal figure is in the personal area of the unit's site — the app says so wherever it shows one. */
import type { AppData, Profile, Txn } from "./types";
import { addMonths, currentMonth, monthDiff } from "./format";
import { allTxns } from "./analytics";

export type Track = NonNullable<NonNullable<Profile["service"]>["track"]>;

export const SERVICE_RATES: Record<Track, { label: string; grant: number; deposit: number }> = {
  combat: { label: "לוחם/ת", grant: 687.61, deposit: 994.41 },
  support: { label: "תומך/ת לחימה", grant: 572.6, deposit: 828.67 },
  rear: { label: "עורפי/ת", grant: 457.58, deposit: 662.94 },
};
export const RATES_AS_OF = "אוקטובר 2026";

export const isSoldier = (d: AppData) => d.profile?.employment === "soldier";

/** Months served by `at` (or in total, when the end is known and `at` is past it). */
export function monthsServed(p: Profile, at = currentMonth()): number | null {
  const s = p.service;
  if (!s?.start) return null;
  const until = s.end && s.end < at ? s.end : at;
  return Math.max(0, monthDiff(s.start, until));
}

export interface DischargeMoney {
  months: number; // the whole service, if the end is known; else so far
  grant: number; // מענק שחרור — cash, free to use
  deposit: number; // פיקדון אישי — for approved purposes for 5 years, then free
  grantBy: string | null; // YYYY-MM by which the grant is paid (within 60 days of discharge)
  depositFreeFrom: string | null; // YYYY-MM when what is left of the deposit becomes free
  complete: boolean; // false when it is a "so far" estimate
}

export function dischargeMoney(p: Profile | null): DischargeMoney | null {
  if (!p || p.employment !== "soldier" || !p.service?.start) return null;
  const r = SERVICE_RATES[p.service.track ?? "rear"];
  const complete = !!p.service.end;
  const months = complete ? Math.max(0, monthDiff(p.service.start, p.service.end!)) : (monthsServed(p) ?? 0);
  return {
    months,
    grant: Math.round(months * r.grant),
    deposit: Math.round(months * r.deposit),
    grantBy: p.service.end ? addMonths(p.service.end, 2) : null,
    depositFreeFrom: p.service.end ? addMonths(p.service.end, 60) : null,
    complete,
  };
}

/** Known future money the journey to a portfolio goal can count on — only the grant, and only if the person chose to. */
export function dischargeExtras(d: AppData): { amount: number; month: string; label: string }[] {
  const g = d.goals.find((x) => x.kind === "portfolio");
  const m = dischargeMoney(d.profile);
  if (!g?.includeGrant || !m?.grantBy || m.grantBy < currentMonth()) return [];
  return [{ amount: m.grant, month: m.grantBy, label: "מענק השחרור" }];
}

/** A soldier's stipend on a statement ("מת"ש חיילי חובה", "דמי קיום", "משכורת צבא"). */
export function isServicePay(t: Pick<Txn, "kind" | "merchant" | "raw" | "note">): boolean {
  if (t.kind !== "income") return false;
  const s = `${t.merchant} ${t.raw ?? ""} ${t.note ?? ""}`;
  return /חיילי חובה|חייל חובה|דמי קיום|משכורת צבא|שכר צבאי|צה"?ל|מת"?ש/.test(s);
}

export function looksLikeSoldier(d: AppData): boolean {
  return !isSoldier(d) && allTxns(d).some(isServicePay);
}

export interface Entitlement {
  id: string;
  title: string;
  amount?: string;
  body: string;
  action: string;
  source: { label: string; url: string };
  when: "now" | "21" | "discharge" | "after";
}

/** The facts that matter in service and right after it. Each one says what to do, not only what exists. */
export function entitlements(d: AppData): Entitlement[] {
  const p = d.profile;
  const m = dischargeMoney(p);
  const r = SERVICE_RATES[p?.service?.track ?? "rear"];
  const out: Entitlement[] = [];
  const age = p?.age;
  if (!age || age < 22) {
    out.push({
      id: "child-savings",
      title: "חיסכון לכל ילד — לא למשוך לפני 21",
      amount: "מענק נוסף של כ-580 ₪ בגיל 21",
      body: "הכסף שביטוח לאומי חסך עבורך מאז הלידה. משיכה, אפילו חלקית, לפני גיל 21 מבטלת את המענק הנוסף. מגיל 21 אפשר למשוך בכל עת ובלי חתימת הורים — או להשאיר להמשיך לצמוח.",
      action: age === 20 ? "בגיל 20 נשארה פחות משנה: לחכות — ואז להחליט אם למשוך או להשאיר את הכסף בהשקעה." : "לבדוק באתר הבנק/קופת הגמל כמה הצטבר ולא למשוך עד 21.",
      source: { label: "ביטוח לאומי — משיכת כספי החיסכון", url: "https://www.btl.gov.il/benefits/children/HisahoLayeled/Pages/MeshihaHisahon.aspx" },
      when: "21",
    });
  }
  out.push({
    id: "grant",
    title: "מענק שחרור",
    amount: m ? `כ-${m.grant.toLocaleString("he-IL")} ₪${m.complete ? "" : " עד היום"}` : `${r.grant.toLocaleString("he-IL")} ₪ לכל חודש שירות (${r.label})`,
    body: `כסף חופשי לשימוש, משולם בתוך 60 יום מסיום השירות. התעריף ל${r.label}: ${r.grant.toLocaleString("he-IL")} ₪ לחודש שירות (${RATES_AS_OF}, צמוד למדד).`,
    action: "להחליט מראש מה הולך להשקעה — לפני שהכסף נכנס ומתפזר. אפשר לסמן במסע ליעד 'לכלול את המענק'.",
    source: { label: "Bizportal — מענק שחרור 2026", url: "https://www.bizportal.co.il/additives/741/release-grant-26.html" },
    when: "discharge",
  });
  out.push({
    id: "deposit",
    title: "פיקדון אישי",
    amount: m ? `כ-${m.deposit.toLocaleString("he-IL")} ₪${m.complete ? "" : " עד היום"}` : `${r.deposit.toLocaleString("he-IL")} ₪ לכל חודש שירות (${r.label})`,
    body: `נצבר לכל חודש שירות (${r.label}: ${r.deposit.toLocaleString("he-IL")} ₪, ${RATES_AS_OF}). 5 שנים אחרי השחרור משמש למטרות מוכרות — לימודים, דיור, עסק ועוד; אחרי 5 שנים היתרה עוברת אליך לשימוש חופשי.`,
    action: m?.depositFreeFrom ? `מה שלא ינוצל משתחרר ב-${m.depositFreeFrom.slice(5)}/${m.depositFreeFrom.slice(0, 4)}. הסכום המדויק: באזור האישי באתר האגף.` : "הסכום המדויק שלך: באזור האישי באתר האגף לחיילים משוחררים.",
    source: { label: "משרד הביטחון — פיקדון אישי", url: "https://www.hachvana.mod.gov.il/GrantAndDeposit/DepositUpTo5/Pages/default.aspx" },
    when: "discharge",
  });
  out.push({
    id: "tax-points",
    title: "נקודות זיכוי לחייל/ת משוחרר/ת",
    amount: "עד 484 ₪ בחודש פחות מס",
    body: "36 חודשים מהחודש שאחרי השחרור. מי ששירת 23 חודשים ומעלה — 2 נקודות (484 ₪ בחודש ב-2026), פחות מזה — נקודה אחת (242 ₪).",
    action: "בעבודה הראשונה אחרי השחרור: לסמן בטופס 101 'חייל משוחרר' ולצרף תעודת שחרור. בלי זה — משלמים מס מיותר ומקבלים רק בהחזר.",
    source: { label: "כל זכות — נקודות זיכוי לחיילים משוחררים", url: "https://www.kolzchut.org.il/he/נקודות_זיכוי_ממס_הכנסה_לחיילים_משוחררים_ומסיימי_שירות_אזרחי_-_לאומי" },
    when: "after",
  });
  out.push({
    id: "gemel-invest",
    title: "קופת גמל להשקעה — הבית ל-100 האלף",
    amount: "עד 83,641 ₪ בשנה (2026)",
    body: "חיסכון נזיל במסלול מנייתי/מחקה מדד: מעבר בין מסלולים בלי אירוע מס, משיכה בכל עת עם מס רווחי הון של 25% על הרווח הריאלי, ובגיל 60 אפשר לקבל כקצבה פטורה ממס. התקרה עולה ב-2027 ל-84,771 ₪.",
    action: "להשוות דמי ניהול (מהצבירה) — הפרש של 0.5% בשנה שווה אלפי שקלים לאורך הדרך. הוראת קבע חודשית, אפילו קטנה, ביום שהמשכורת נכנסת.",
    source: { label: "Bizportal — תקרות 2027", url: "https://www.bizportal.co.il/longtermsavings/news/article/20053199" },
    when: "now",
  });
  return out;
}

/** A short block for Claude's context, so the report and chat advise a soldier as a soldier. */
export function soldierContext(d: AppData) {
  const p = d.profile;
  if (!p || p.employment !== "soldier") return null;
  const m = dischargeMoney(p);
  return {
    inMandatoryService: true,
    track: p.service?.track ? SERVICE_RATES[p.service.track].label : null,
    serviceStart: p.service?.start ?? null,
    expectedDischarge: p.service?.end ?? null,
    estimatedGrant: m?.grant ?? null,
    estimatedDeposit: m?.deposit ?? null,
    facts: `Rates ${RATES_AS_OF} per month of service — grant: combat 687.61, support 572.60, rear 457.58 ₪; deposit: 994.41 / 828.67 / 662.94 ₪. Deposit: approved purposes for 5 years, then free. Grant: within 60 days of discharge, free. חיסכון לכל ילד: any withdrawal before 21 forfeits the ~580 ₪ bonus. Discharged soldier: 2 tax credit points (≥23 months served) for 36 months = 484 ₪/month in 2026 — needs טופס 101. קופת גמל להשקעה ceiling 83,641 ₪ (2026), 84,771 ₪ (2027).`,
  };
}
