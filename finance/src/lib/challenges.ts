/* Challenges: short, concrete experiments ("a week without delivery") whose progress is tracked from the
   transactions themselves — nothing to tick by hand. Each one knows what it would normally cost, so a win
   is shown in shekels. */
import type { AppData, Challenge, ChallengeType, Txn } from "./types";
import { allTxns, monthSummary, spendValue } from "./analytics";
import { CAT, normalizeMerchant } from "./categories";
import { addMonths, currentMonth, parseDate, todayStr, uid } from "./format";

export interface ChallengeDef {
  type: ChallengeType;
  title: string;
  blurb: string;
  icon: "bike" | "sofa" | "utensils" | "bag" | "coffee" | "piggy" | "gauge";
  mode: "zero" | "cap" | "save";
  /** length in days, or a calendar window */
  span: number | "weekend" | "month";
  categories?: string[];
  words?: string[];
  /** spend of the "want" kind, whatever the category */
  wants?: boolean;
}

const COFFEE = ["ארומה", "קפה", "cafe", "coffee", "לנדוור", "גרג", "רולדין", "נחת", "espresso", "starbucks", "קופי", "בייקרי"];

export const CHALLENGES: Record<ChallengeType, ChallengeDef> = {
  no_delivery_week: {
    type: "no_delivery_week",
    title: "שבוע בלי משלוחים",
    blurb: "7 ימים בלי וולט, תן ביס ודומיהם. מבשלים, מחממים, או יוצאים לאכול — רק לא מזמינים.",
    icon: "bike",
    mode: "zero",
    span: 7,
    categories: ["delivery"],
  },
  no_spend_weekend: {
    type: "no_spend_weekend",
    title: "סופ״ש בלי הוצאות מיותרות",
    blurb: "שישי–שבת בלי שום הוצאה מסוג 'רצון'. מכולת וחשבונות מותר. טיול, ים, חברים בבית — בחינם.",
    icon: "sofa",
    mode: "zero",
    span: "weekend",
    wants: true,
  },
  dining_cap_month: {
    type: "dining_cap_month",
    title: "תקרה לאוכל בחוץ החודש",
    blurb: "מסעדות ומשלוחים יחד, עד סכום קבוע עד סוף החודש. לא אסור — רק עם גבול.",
    icon: "utensils",
    mode: "cap",
    span: "month",
    categories: ["dining", "delivery"],
  },
  no_shopping_10: {
    type: "no_shopping_10",
    title: "10 ימים בלי קניות",
    blurb: "בלי בגדים, גאדג׳טים ועלי-אקספרס ל-10 ימים. מה שעוד תרצה אחרי 10 ימים — כנראה באמת צריך.",
    icon: "bag",
    mode: "zero",
    span: 10,
    categories: ["shopping", "clothing"],
  },
  coffee_home_week: {
    type: "coffee_home_week",
    title: "שבוע קפה מהבית",
    blurb: "שבוע בלי בתי קפה ומאפיות. טרמוס בתיק, קפה טוב בבית.",
    icon: "coffee",
    mode: "zero",
    span: 7,
    words: COFFEE,
  },
  save_target_month: {
    type: "save_target_month",
    title: "להעביר סכום לחיסכון החודש",
    blurb: "סכום מוגדר שעובר להשקעה או לחיסכון עד סוף החודש. רצוי ביום המשכורת, לפני שמתחילים להוציא.",
    icon: "piggy",
    mode: "save",
    span: "month",
  },
  want_cap_week: {
    type: "want_cap_week",
    title: "שבוע של חצי רצונות",
    blurb: "7 ימים שבהם כל ה'רצונות' יחד לא עוברים חצי מהשבוע הרגיל שלך.",
    icon: "gauge",
    mode: "cap",
    span: 7,
    wants: true,
  },
};

const addDays = (date: string, n: number) => {
  const x = parseDate(date);
  x.setDate(x.getDate() + n);
  return todayStr(x);
};
const daysBetween = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);

function matches(def: ChallengeDef, t: Txn): boolean {
  if (t.kind !== "expense") return false;
  if (def.categories && def.categories.includes(t.category)) return true;
  if (def.wants && (t.necessity ?? CAT[t.category]?.necessity ?? "want") === "want" && !t.fixedId) return true;
  if (def.words) {
    const n = normalizeMerchant(t.merchant);
    if (def.words.some((w) => n.includes(normalizeMerchant(w)))) return true;
  }
  return false;
}

/** Average daily spend on what this challenge is about, from the last 3 months. */
function dailyUsual(d: AppData, def: ChallengeDef, today = todayStr()): number {
  const from = addDays(today, -90);
  const total = allTxns(d)
    .filter((t) => t.date >= from && t.date < today && matches(def, t))
    .reduce((a, t) => a + spendValue(t), 0);
  const first = allTxns(d).reduce((m, t) => (t.date < m ? t.date : m), today);
  const span = Math.max(14, Math.min(90, daysBetween(first < from ? from : first, today)));
  return total / span;
}

export function windowFor(def: ChallengeDef, today = todayStr()): { start: string; end: string } {
  if (def.span === "month") {
    const m = currentMonth();
    const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
    return { start: today, end: `${m}-${String(last).padStart(2, "0")}` };
  }
  if (def.span === "weekend") {
    const dow = parseDate(today).getDay(); // 5 = Friday, 6 = Saturday
    const start = dow === 6 ? today : addDays(today, (5 - dow + 7) % 7);
    return { start, end: dow === 6 ? today : addDays(start, 1) };
  }
  return { start: today, end: addDays(today, def.span - 1) };
}

export interface Suggestion {
  def: ChallengeDef;
  start: string;
  end: string;
  target?: number;
  baseline: number; // what it usually costs in this window
  saving: number; // expected gain if kept
}

/** Challenges worth trying now, best first, each with what it should save. */
export function suggestChallenges(d: AppData, today = todayStr()): Suggestion[] {
  const active = new Set(d.challenges.filter((c) => !c.quit && c.end >= today).map((c) => c.type));
  const out: Suggestion[] = [];
  const prev = addMonths(currentMonth(), -1);
  const income = monthSummary(d, prev).income || d.profile?.expectedNetIncome || 0;
  for (const def of Object.values(CHALLENGES)) {
    if (active.has(def.type)) continue;
    const { start, end } = windowFor(def, today);
    const days = daysBetween(start, end) + 1;
    if (def.mode === "save") {
      const target = Math.max(200, Math.round((income * 0.1) / 50) * 50);
      if (!income) continue;
      out.push({ def, start, end, target, baseline: 0, saving: target });
      continue;
    }
    const usual = dailyUsual(d, def, today) * days;
    if (usual < 40) continue;
    if (def.mode === "cap") {
      const target = Math.max(50, Math.round((def.type === "want_cap_week" ? usual * 0.5 : usual * 0.7) / 10) * 10);
      out.push({ def, start, end, target, baseline: Math.round(usual), saving: Math.round(usual - target) });
    } else {
      out.push({ def, start, end, baseline: Math.round(usual), saving: Math.round(usual) });
    }
  }
  return out.sort((a, b) => b.saving - a.saving);
}

export function startChallenge(s: Suggestion, target?: number): Challenge {
  return {
    id: uid(),
    type: s.def.type,
    start: s.start,
    end: s.end,
    target: target ?? s.target,
    baseline: s.baseline,
    createdAt: Date.now(),
  };
}

export type ChallengeStatus = "upcoming" | "active" | "won" | "lost" | "quit";

export interface ChallengeState {
  c: Challenge;
  def: ChallengeDef;
  status: ChallengeStatus;
  days: number;
  day: number; // 1-based day within the window (0 before it starts)
  timeShare: number; // 0..1 of the window passed
  spent: number; // on what the challenge is about (or saved, for "save")
  slips: Txn[];
  gained: number; // shekels kept compared with the usual
  line: string; // one Hebrew sentence on where it stands
}

export function evaluate(d: AppData, c: Challenge, today = todayStr()): ChallengeState {
  const def = CHALLENGES[c.type];
  const days = daysBetween(c.start, c.end) + 1;
  const day = today < c.start ? 0 : Math.min(days, daysBetween(c.start, today) + 1);
  const over = today > c.end;
  const inWindow = allTxns(d).filter((t) => t.date >= c.start && t.date <= c.end);
  const timeShare = over ? 1 : day / days;
  if (def.mode === "save") {
    const saved = inWindow.filter((t) => t.kind === "investment").reduce((a, t) => a + t.amount, 0);
    const target = c.target ?? 0;
    const status: ChallengeStatus = c.quit ? "quit" : saved >= target && target > 0 ? "won" : over ? "lost" : today < c.start ? "upcoming" : "active";
    return {
      c, def, status, days, day, timeShare, spent: saved, slips: [], gained: saved,
      line: status === "won" ? `העברת ${Math.round(saved)} ₪ — היעד הושג.` : `הועברו ${Math.round(saved)} מתוך ${Math.round(target)} ₪.`,
    };
  }
  const slips = inWindow.filter((t) => matches(def, t) && spendValue(t) > 0);
  const spent = slips.reduce((a, t) => a + spendValue(t), 0);
  const usualSoFar = (c.baseline ?? 0) * timeShare;
  const gained = Math.max(0, Math.round(usualSoFar - spent));
  let status: ChallengeStatus;
  if (c.quit) status = "quit";
  else if (today < c.start) status = "upcoming";
  else if (def.mode === "zero") status = slips.length ? "lost" : over ? "won" : "active";
  else status = spent > (c.target ?? 0) ? "lost" : over ? "won" : "active";
  const left = Math.max(0, days - day);
  let line: string;
  if (status === "upcoming") line = `מתחיל ב-${parseDate(c.start).getDate()}/${parseDate(c.start).getMonth() + 1}.`;
  else if (status === "won") line = def.mode === "cap" ? `נשארת ב-${Math.round(spent)} ₪ מתוך ${Math.round(c.target ?? 0)}. ניצחון.` : `עברו ${days} ימים נקיים. ניצחון.`;
  else if (status === "lost") line = def.mode === "cap" ? `הגעת ל-${Math.round(spent)} ₪ — מעל התקרה של ${Math.round(c.target ?? 0)}.` : `נשבר ב-${slips[0].merchant} (${Math.round(spendValue(slips[0]))} ₪). לא נורא — אפשר להתחיל שוב.`;
  else if (def.mode === "cap") line = `${Math.round(spent)} מתוך ${Math.round(c.target ?? 0)} ₪ · נשארו ${left} ימים.`;
  else line = `יום ${day} מתוך ${days} · נקי עד עכשיו${left ? ` · עוד ${left} ימים` : ""}.`;
  return { c, def, status, days, day, timeShare, spent, slips, gained, line };
}

export function challengeStats(d: AppData, today = todayStr()) {
  const states = d.challenges.map((c) => evaluate(d, c, today));
  const won = states.filter((s) => s.status === "won");
  return {
    states,
    active: states.filter((s) => s.status === "active" || s.status === "upcoming"),
    won: won.length,
    tried: states.filter((s) => s.status !== "active" && s.status !== "upcoming").length,
    gained: won.reduce((a, s) => a + s.gained, 0),
  };
}
