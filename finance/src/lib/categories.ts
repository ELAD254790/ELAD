import type { Necessity, TxnKind } from "./types";

export interface Category {
  id: string;
  label: string;
  necessity: Necessity;
  kind: "expense" | "income" | "investment" | "transfer";
  hint: string; // what goes here (also fed to the AI)
  keywords: string[]; // local matching for common Israeli merchants
}

export const CATEGORIES: Category[] = [
  { id: "housing", label: "דיור", necessity: "need", kind: "expense", hint: "שכירות, משכנתא, ארנונה, ועד בית", keywords: ["שכירות", "שכר דירה", "משכנתא", "ארנונה", "ועד בית", "עירייה", "עיריית"] },
  { id: "utilities", label: "חשבונות הבית", necessity: "need", kind: "expense", hint: "חשמל, מים, גז", keywords: ["חברת החשמל", "חשמל", "מי ", "תאגיד מים", "מים", "גז", "פזגז", "אמישראגז", "סופרגז", "דור גז"] },
  { id: "telecom", label: "תקשורת", necessity: "need", kind: "expense", hint: "סלולר, אינטרנט, טלוויזיה", keywords: ["פרטנר", "סלקום", "פלאפון", "הוט", "בזק", "גולן טלקום", "רמי לוי תקשורת", "we4g", "019", "012", "yes", "סטינג", "partner", "cellcom", "pelephone", "hot mobile", "golan"] },
  { id: "groceries", label: "סופר ומכולת", necessity: "need", kind: "expense", hint: "סופרמרקט, מכולת, ירקן, קצביה", keywords: ["שופרסל", "רמי לוי", "ויקטורי", "יוחננוף", "אושר עד", "יינות ביתן", "מחסני השוק", "טיב טעם", "קרפור", "חצי חינם", "מגה", "am:pm", "am pm", "סופר", "מכולת", "פרש מרקט", "סטופ מרקט", "קשת טעמים", "פירות", "ירקות", "carrefour", "shufersal"] },
  { id: "dining", label: "אוכל בחוץ", necessity: "want", kind: "expense", hint: "מסעדות, בתי קפה, פאבים", keywords: ["מסעדה", "קפה", "ארומה", "קפה קפה", "גרג", "לנדוור", "רולדין", "בורגר", "מקדונלד", "פיצה", "שווארמה", "פלאפל", "סושי", "בר ", "פאב", "cafe", "coffee", "aroma", "mcdonald", "burger", "pizza"] },
  { id: "delivery", label: "משלוחי אוכל", necessity: "want", kind: "expense", hint: "וולט, תן ביס, משלוחים", keywords: ["wolt", "וולט", "תן ביס", "10bis", "תןביס", "משלוחה", "mishloha", "cibus", "סיבוס"] },
  { id: "transport", label: "תחבורה ורכב", necessity: "need", kind: "expense", hint: "דלק, תחבורה ציבורית, חניה, מוניות, טיפולים לרכב, ביטוח רכב", keywords: ["פז", "סונול", "דלק", "דור אלון", "טן ", "ten ", "yellow", "רב קו", "רב-קו", "רכבת", "אגד", "דן ", "גט", "gett", "yango", "יאנגו", "פנגו", "סלופארק", "חניון", "חניה", "כביש 6", "מוסך", "טסט", "uber", "bolt", "moovit"] },
  { id: "health", label: "בריאות", necessity: "need", kind: "expense", hint: "קופת חולים, תרופות, רופאים, טיפולים, אופטיקה", keywords: ["מכבי", "כללית", "מאוחדת", "לאומית", "סופר-פארם", "סופר פארם", "בית מרקחת", "פארם", "רופא", "שיניים", "אופטיקה", "קליניקה", "super-pharm", "be "] },
  { id: "insurance", label: "ביטוחים", necessity: "need", kind: "expense", hint: "ביטוח בריאות, חיים, דירה, רכב", keywords: ["ביטוח", "הראל", "מגדל", "כלל ביטוח", "הפניקס", "מנורה", "איילון", "הכשרה", "ליברה", "ביטוח ישיר", "aig", "שירביט", "wesure"] },
  { id: "subscriptions", label: "מנויים דיגיטליים", necessity: "want", kind: "expense", hint: "סטרימינג, אפליקציות, ענן, AI", keywords: ["netflix", "נטפליקס", "spotify", "ספוטיפיי", "apple.com", "icloud", "google", "youtube", "disney", "amazon prime", "chatgpt", "openai", "claude", "anthropic", "adobe", "microsoft", "dropbox", "canva", "notion", "audible", "patreon", "wix", "linkedin"] },
  { id: "fitness", label: "ספורט וכושר", necessity: "want", kind: "expense", hint: "חדר כושר, סטודיו, ציוד ספורט", keywords: ["הולמס פלייס", "holmes", "גו אקטיב", "go active", "ספייס", "space", "חדר כושר", "סטודיו", "פילאטיס", "יוגה", "קרוספיט", "דקטלון", "decathlon"] },
  { id: "shopping", label: "קניות", necessity: "want", kind: "expense", hint: "אלקטרוניקה, אונליין, גאדג'טים, כללי", keywords: ["amazon", "אמזון", "aliexpress", "עלי אקספרס", "ebay", "shein", "temu", "איקאה", "ikea", "ksp", "באג", "bug", "איביי", "אייבורי", "ivory", "מחסני חשמל", "שקם אלקטריק", "next", "asos"] },
  { id: "clothing", label: "ביגוד והנעלה", necessity: "want", kind: "expense", hint: "בגדים, נעליים, אקססוריז", keywords: ["זארה", "zara", "h&m", "קסטרו", "castro", "פוקס", "fox", "גולף", "רנואר", "מנגו", "mango", "נייקי", "nike", "אדידס", "adidas", "טרמינל x", "terminal x", "american eagle", "פול אנד בר", "pull&bear", "המשביר", "שילב", "טוונטי פור סבן"] },
  { id: "home", label: "לבית", necessity: "want", kind: "expense", hint: "ריהוט, כלי בית, תחזוקה ותיקונים, ניקיון", keywords: ["הום סנטר", "home center", "ace", "אייס", "טמבור", "עשה זאת", "פוקס הום", "גולף אנד קו", "נעמן", "jysk", "ניקיון", "אינסטלטור", "חשמלאי"] },
  { id: "entertainment", label: "בילויים ופנאי", necessity: "want", kind: "expense", hint: "סרטים, הופעות, תחביבים, יציאות", keywords: ["סינמה", "יס פלאנט", "yes planet", "רב חן", "לב ", "הופעה", "כרטיסים", "eventim", "לאן", "זאפה", "תיאטרון", "מוזיאון", "באולינג", "steam", "playstation", "xbox", "nintendo"] },
  { id: "travel", label: "חופשות וטיולים", necessity: "want", kind: "expense", hint: "טיסות, מלונות, חו\"ל, צימרים", keywords: ["אל על", "el al", "ישראייר", "ארקיע", "wizz", "ryanair", "easyjet", "booking", "airbnb", "agoda", "expedia", "מלון", "hotel", "צימר", "נתב\"ג", "duty free", "james richardson", "hertz", "שלמה סיקסט"] },
  { id: "education", label: "לימודים והתפתחות", necessity: "need", kind: "expense", hint: "שכר לימוד, קורסים, ספרים", keywords: ["אוניברסיטה", "מכללה", "קורס", "udemy", "coursera", "סטימצקי", "צומת ספרים", "ספר", "masterclass", "שכר לימוד"] },
  { id: "personal_care", label: "טיפוח", necessity: "want", kind: "expense", hint: "מספרה, קוסמטיקה, טיפוח", keywords: ["מספרה", "ספר ", "ברבר", "barber", "קוסמטיקה", "מניקור", "לק", "טיפוח", "ספא", "sephora", "מאק", "mac cosmetics"] },
  { id: "gifts", label: "מתנות ותרומות", necessity: "want", kind: "expense", hint: "מתנות, אירועים, צ'קים לחתונות, תרומות", keywords: ["מתנה", "תרומה", "חתונה", "בר מצווה", "ברית", "יום הולדת", "צ'ק", "שובר", "גיפט", "gift", "max gift", "buyme", "ביימי"] },
  { id: "kids", label: "ילדים", necessity: "need", kind: "expense", hint: "גן, צהרון, חוגים, ציוד לילדים", keywords: ["גן ", "צהרון", "מטפלת", "בייביסיטר", "שילב", "חוג", "טויס", "toys", "כפר השעשועים", "שלמה המלך", "מוצצים"] },
  { id: "pets", label: "חיות מחמד", necessity: "want", kind: "expense", hint: "וטרינר, אוכל, ציוד", keywords: ["וטרינר", "פט", "pet", "חיות", "zoomarket", "זומרקט", "anipet", "אניפט"] },
  { id: "fees", label: "עמלות וריביות", necessity: "need", kind: "expense", hint: "עמלות בנק, ריבית חובה, דמי כרטיס, קנסות", keywords: ["עמלה", "עמלת", "ריבית", "דמי כרטיס", "דמי ניהול חשבון", "קנס", "פיגור", "ריבית חובה", "דמי כרטיס חודשיים"] },
  { id: "debt", label: "החזר הלוואות", necessity: "need", kind: "expense", hint: "החזרי הלוואה, אשראי, מימון", keywords: ["הלוואה", "החזר הלוואה", "מימון", "פריסה", "אשראי"] },
  { id: "taxes", label: "מיסים ואגרות", necessity: "need", kind: "expense", hint: "מס הכנסה, ביטוח לאומי לעצמאים, אגרות, רישוי", keywords: ["מס הכנסה", "ביטוח לאומי", "מע\"מ", "אגרה", "רשות המסים", "רישוי", "משרד הרישוי", "דואר ישראל"] },
  { id: "cash", label: "מזומן", necessity: "want", kind: "expense", hint: "משיכות מזומן", keywords: ["משיכת מזומן", "כספומט", "atm", "משיכה"] },
  { id: "transfers", label: "העברות לאנשים", necessity: "want", kind: "expense", hint: "ביט, פייבוקס, העברות שלא ברור על מה", keywords: ["bit", "ביט", "paybox", "פייבוקס", "פיי בוקס", "העברה", "pepper pay"] },
  { id: "other", label: "אחר", necessity: "want", kind: "expense", hint: "כל מה שלא מתאים לשום מקום", keywords: [] },
  // money that leaves but stays yours
  { id: "invest", label: "חיסכון והשקעות", necessity: "save", kind: "investment", hint: "הפקדה לתיק השקעות, קופת גמל, פיקדון, חיסכון", keywords: ["הפקדה", "פיקדון", "קופת גמל", "גמל להשקעה", "תיק השקעות", "אינטראקטיב", "interactive", "ibi", "מיטב טרייד", "אקסלנס", "blink", "בלינק", "פפר אינווסט", "חיסכון", "קרן כספית"] },
  // income
  { id: "salary", label: "משכורת", necessity: "need", kind: "income", hint: "שכר נטו מהמעסיק", keywords: ["משכורת", "שכר", "salary", "מש'"] },
  { id: "side_income", label: "הכנסה נוספת", necessity: "need", kind: "income", hint: "עבודה צדדית, פרילנס, מכירות", keywords: ["חשבונית", "פרילנס", "יד2", "מכירה"] },
  { id: "benefits", label: "קצבאות והחזרים", necessity: "need", kind: "income", hint: "ביטוח לאומי, החזר מס, מענקים", keywords: ["ביטוח לאומי", "החזר מס", "מענק", "קצבה", "דמי אבטלה", "מילואים"] },
  { id: "investment_income", label: "תשואה ודיבידנד", necessity: "save", kind: "income", hint: "דיבידנדים, ריבית, רווחים שמומשו", keywords: ["דיבידנד", "ריבית זכות"] },
  { id: "gift_income", label: "מתנות שקיבלתי", necessity: "need", kind: "income", hint: "כסף שקיבלת במתנה", keywords: [] },
  { id: "other_income", label: "הכנסה אחרת", necessity: "need", kind: "income", hint: "כל הכנסה אחרת", keywords: [] },
  { id: "internal", label: "העברה פנימית", necessity: "need", kind: "transfer", hint: "העברה בין החשבונות שלך, תשלום חיוב כרטיס אשראי מהבנק (לא נספר כהוצאה)", keywords: ["חיוב כרטיס", "ישראכרט", "מקס איט", "כאל", "לאומי קארד", "אמריקן אקספרס", "דיינרס", "העברה לחשבון"] },
];

export const CAT: Record<string, Category> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/** One color per category, used for badges, bars and the donut. */
export const CAT_COLOR: Record<string, string> = {
  housing: "#5b7cfa",
  utilities: "#f5a623",
  telecom: "#1fb5c9",
  groceries: "#22b573",
  dining: "#ff7a59",
  delivery: "#ff4d6d",
  transport: "#3d8bff",
  health: "#e64980",
  insurance: "#7c5cff",
  subscriptions: "#c04bd8",
  fitness: "#10b39a",
  shopping: "#f76707",
  clothing: "#f06595",
  home: "#b07d4f",
  entertainment: "#f2b705",
  travel: "#12a5c4",
  education: "#4c6ef5",
  personal_care: "#d77be6",
  gifts: "#ff8787",
  kids: "#5fb4f5",
  pets: "#a97142",
  fees: "#fa5252",
  debt: "#c92a2a",
  taxes: "#7f8c8d",
  cash: "#7cc41f",
  transfers: "#94a3a0",
  other: "#94a3a0",
  invest: "#2f9e44",
  salary: "#2f9e44",
  side_income: "#37b24d",
  benefits: "#40c057",
  investment_income: "#2f9e44",
  gift_income: "#69db7c",
  other_income: "#51cf66",
  internal: "#94a3a0",
};

export function catColor(id: string | undefined): string {
  return (id && CAT_COLOR[id]) || "#94a3a0";
}

export const EXPENSE_CATS = CATEGORIES.filter((c) => c.kind === "expense");
export const INCOME_CATS = CATEGORIES.filter((c) => c.kind === "income");

export function catLabel(id: string | undefined): string {
  return (id && CAT[id]?.label) || "אחר";
}

export function defaultCategoryFor(kind: TxnKind): string {
  if (kind === "income") return "other_income";
  if (kind === "investment") return "invest";
  if (kind === "transfer") return "internal";
  return "other";
}

/** Categories valid for a given kind (refunds go against expense categories). */
export function catsForKind(kind: TxnKind): Category[] {
  if (kind === "income") return INCOME_CATS;
  if (kind === "investment") return CATEGORIES.filter((c) => c.kind === "investment");
  if (kind === "transfer") return CATEGORIES.filter((c) => c.kind === "transfer");
  return EXPENSE_CATS;
}

export function normalizeMerchant(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, "") // niqqud
    .replace(/["'`׳״]/g, "")
    .replace(/\d{3,}/g, "") // branch/terminal numbers
    .replace(/[^\p{L}\p{N}\s&]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Hebrew ⇄ English spellings of businesses that appear both ways on Israeli statements. */
const BRAND_PAIRS: [string, string][] = [
  ["וולט", "wolt"], ["תן ביס", "10bis"], ["תן ביס", "ten bis"], ["סיבוס", "cibus"], ["נטפליקס", "netflix"], ["ספוטיפיי", "spotify"],
  ["אמזון", "amazon"], ["עלי אקספרס", "aliexpress"], ["אליאקספרס", "aliexpress"], ["גוגל", "google"], ["אפל", "apple"], ["יוטיוב", "youtube"],
  ["דיסני", "disney"], ["שיין", "shein"], ["טמו", "temu"], ["איקאה", "ikea"], ["זארה", "zara"], ["מקדונלדס", "mcdonalds"], ["ארומה", "aroma"],
  ["קסטרו", "castro"], ["שופרסל", "shufersal"], ["רמי לוי", "rami levy"], ["יוחננוף", "yochananof"], ["ויקטורי", "victory"], ["סופר פארם", "super pharm"],
  ["דלק", "delek"], ["פז", "paz"], ["סונול", "sonol"], ["גט", "gett"], ["יאנגו", "yango"], ["אובר", "uber"], ["פייבוקס", "paybox"], ["ביט", "bit"],
  ["פרטנר", "partner"], ["סלקום", "cellcom"], ["פלאפון", "pelephone"], ["הוט", "hot"], ["יס", "yes"], ["בזק", "bezeq"], ["אגד", "egged"],
  ["פנגו", "pango"], ["סלופארק", "cellopark"], ["מוביט", "moovit"], ["אייבורי", "ivory"], ["באג", "bug"], ["מקס", "max"], ["ישראכרט", "isracard"],
  ["קפה קפה", "cafe cafe"], ["לנדוור", "landwer"], ["דומינוס", "dominos"], ["פיצה האט", "pizza hut"], ["בורגר קינג", "burger king"], ["קרפור", "carrefour"],
  ["הולמס פלייס", "holmes place"], ["צ'אט ג'יפיטי", "chatgpt"], ["אופן איי איי", "openai"], ["קלוד", "claude"], ["אנתרופיק", "anthropic"],
];

/** The name and its other-language spellings, normalized — so "וולט" finds "WOLT" and back. */
export function brandForms(s: string): string[] {
  const n = normalizeMerchant(s);
  if (!n) return [];
  const out = new Set([n]);
  const padded = ` ${n} `;
  for (const [he, en] of BRAND_PAIRS) {
    const h = normalizeMerchant(he), e = normalizeMerchant(en);
    if (padded.includes(` ${h} `) || (h.length > 3 && n.includes(h))) out.add(n.replace(h, e));
    if (padded.includes(` ${e} `) || (e.length > 3 && n.includes(e))) out.add(n.replace(e, h));
  }
  return [...out];
}

/** Local best guess, used before/without AI and to sanity-check it. */
export function guessCategory(merchant: string): string | null {
  const m = " " + normalizeMerchant(merchant) + " ";
  let best: { id: string; len: number } | null = null;
  for (const c of CATEGORIES) {
    for (const k of c.keywords) {
      const kk = normalizeMerchant(k);
      if (!kk) continue;
      // short keywords must be whole words ("בר" must not hit "חברת"); long ones may be substrings
      const hit = kk.length <= 3 ? m.includes(` ${kk} `) : m.includes(kk);
      if (hit && (!best || kk.length > best.len)) best = { id: c.id, len: kk.length };
    }
  }
  return best?.id ?? null;
}
