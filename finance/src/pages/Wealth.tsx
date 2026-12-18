import { useMemo, useState } from "react";
import { Plus, Pencil, RefreshCw, Trash2, Landmark, PiggyBank, Coins, ChartLine, Umbrella, GraduationCap, Wallet, Bitcoin, Building2, HandCoins, House, Banknote, Gem, type LucideIcon } from "lucide-react";
import { store, useData } from "../lib/store";
import { baseline, feeDrag, isLiability, netWorth, netWorthHistory, projectionSeries, yearsToFreedom } from "../lib/analytics";
import { currentMonth, ils, ilsShort, monthShort, todayStr, uid } from "../lib/format";
import type { Account, AccountType } from "../lib/types";
import { Field, Money, NumInput, Sheet, Switch, toast } from "../components/ui";
import { AreaChart, SegBar } from "../charts/charts";
import { JourneyPanel } from "../components/Journey";
import { currentValue, investPace, portfolioGoal } from "../lib/journey";
import { MoneyWaiting } from "../components/Soldier";

export const ACCOUNT_TYPES: Record<AccountType, { label: string; liquid: boolean; group: "liquid" | "invest" | "long" | "debt" | "other" }> = {
  checking: { label: "עובר ושב", liquid: true, group: "liquid" },
  savings: { label: "פיקדון / חיסכון", liquid: true, group: "liquid" },
  money_market: { label: "קרן כספית", liquid: true, group: "liquid" },
  cash: { label: "מזומן", liquid: true, group: "liquid" },
  brokerage: { label: "תיק השקעות", liquid: false, group: "invest" },
  crypto: { label: "קריפטו", liquid: false, group: "invest" },
  pension: { label: "קרן פנסיה", liquid: false, group: "long" },
  hishtalmut: { label: "קרן השתלמות", liquid: false, group: "long" },
  gemel: { label: "קופת גמל", liquid: false, group: "long" },
  real_estate: { label: "נדל״ן", liquid: false, group: "other" },
  other_asset: { label: "נכס אחר", liquid: false, group: "other" },
  loan: { label: "הלוואה", liquid: false, group: "debt" },
  mortgage: { label: "משכנתא", liquid: false, group: "debt" },
  other_debt: { label: "חוב אחר", liquid: false, group: "debt" },
};

const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = {
  checking: Landmark,
  savings: PiggyBank,
  money_market: Coins,
  cash: Banknote,
  brokerage: ChartLine,
  crypto: Bitcoin,
  pension: Umbrella,
  hishtalmut: GraduationCap,
  gemel: Wallet,
  real_estate: Building2,
  other_asset: Gem,
  loan: HandCoins,
  mortgage: House,
  other_debt: HandCoins,
};

function AccountIcon({ type }: { type: AccountType }) {
  const I = ACCOUNT_ICONS[type] ?? Wallet;
  return <I size={18} strokeWidth={1.75} aria-hidden />;
}

const GROUPS: { id: string; label: string }[] = [
  { id: "liquid", label: "כסף נזיל" },
  { id: "invest", label: "השקעות" },
  { id: "long", label: "חיסכון ארוך טווח" },
  { id: "other", label: "נכסים אחרים" },
  { id: "debt", label: "חובות" },
];

export default function Wealth() {
  const d = useData();
  const nw = netWorth(d.accounts);
  const hist = useMemo(() => {
    const h = netWorthHistory(d.accounts, 24);
    const first = h.findIndex((x) => Number.isFinite(x.net));
    return first < 0 ? h.slice(-2) : h.slice(Math.min(first, h.length - 2));
  }, [d.accounts]);
  const base = baseline(d, currentMonth(), 3);
  const [edit, setEdit] = useState<Account | null>(null);
  const [upd, setUpd] = useState<{ a: Account; v?: number } | null>(null);

  const monthlySave = Math.max(0, base.income - base.spend);
  const [start, setStart] = useState<number | undefined>(undefined);
  const [monthly, setMonthly] = useState<number | undefined>(undefined);
  const [ret, setRet] = useState(5);
  const [years, setYears] = useState(20);
  // start from what is really invested (accounts, or the journey's portfolio) and the pace actually kept
  const pg = portfolioGoal(d);
  const invNow = nw.invested + nw.longTerm || (pg ? currentValue(d, pg).value : 0);
  const pace = investPace(d).monthly;
  const S = start ?? Math.round(invNow);
  const M = monthly ?? Math.round(pg?.monthly ?? (pace || monthlySave));
  const proj = useMemo(() => projectionSeries(S, M, ret / 100, years), [S, M, ret, years]);
  const fire = base.spend * 12 * 25;
  const ytf = base.spend ? yearsToFreedom(S, M, base.spend, ret / 100) : null;
  const ef = base.spend ? nw.liquid / base.spend : 0;

  const withFees = d.accounts.filter((a) => (a.feeBalance ?? 0) > 0 || (a.feeDeposit ?? 0) > 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          {d.accounts.length ? (
            <>
              <h1>
                שווי נקי <span className="money">{ils(nw.net)}</span>
              </h1>
              <p>
                נכסים {ils(nw.assets)} · חובות {ils(nw.debts)} · נזיל {ils(nw.liquid)}
              </p>
            </>
          ) : (
            <>
              <h1>הון והשקעות</h1>
              <p>המסע ליעד, כסף שמחכה לך, ותחזית. הוסף חשבונות כדי לראות גם שווי נקי.</p>
            </>
          )}
        </div>
        <button
          className="btn accent"
          onClick={() => setEdit({ id: uid("a"), name: "", type: "checking", balance: 0, liquid: true, history: [] })}
        >
          <Plus size={18} /> חשבון / נכס
        </button>
      </div>

      <JourneyPanel />
      <MoneyWaiting />

      {d.accounts.length === 0 ? (
        <div className="empty">
          <h2>הכסף שלך לא נגמר בעו״ש</h2>
          <p>
            הוסף חשבונות: עו״ש, פיקדונות, קרן כספית, תיק השקעות, פנסיה, השתלמות, הלוואות. אפשר גם לצלם מסך יתרות או דוח שנתי של קרן הפנסיה ולהעלות בדף ההוספה — Claude יזהה את היתרות. ככה מקבלים
            שווי נקי, כרית ביטחון, ניתוח דמי ניהול ותחזית לחופש כלכלי.
          </p>
        </div>
      ) : (
        <div className="cols">
          <section>
            <div className="section-head">
              <h2>שווי נקי לאורך זמן</h2>
              <span className="small muted">לפי עדכוני היתרות שלך</span>
            </div>
            <AreaChart points={hist.map((h, i) => ({ x: i, label: monthShort(h.month) }))} series={[{ name: "שווי נקי", values: hist.map((h) => h.net), kind: "main" }]} xLabel="שווי נקי לפי חודש" />
            <div style={{ marginTop: 18 }}>
              <SegBar
                parts={[
                  { label: "נזיל", value: nw.liquid, color: "var(--need)", ink: "var(--bg)" },
                  { label: "השקעות", value: nw.invested, color: "var(--save)", ink: "#fff" },
                  { label: "ארוך טווח", value: nw.longTerm, color: "var(--want)", ink: "var(--ink)" },
                  { label: "אחר", value: Math.max(0, nw.assets - nw.liquid - nw.invested - nw.longTerm), color: "var(--plane)", ink: "var(--ink)" },
                ]}
              />
            </div>
          </section>
          <section>
            <div className="section-head">
              <h2>כרית ביטחון</h2>
              <span className="small muted">{base.spend ? `${ef.toFixed(1)} חודשי הוצאה` : "צריך חודש של הוצאות"}</span>
            </div>
            <div className="progress" style={{ height: 14 }}>
              <i style={{ width: `${Math.min(100, (ef / 6) * 100)}%`, background: ef < 3 ? "var(--bad)" : "var(--chart)" }} />
            </div>
            <div className="spread small muted" style={{ marginTop: 6 }}>
              <span>0</span>
              <span>3 חודשים</span>
              <span>6 חודשים</span>
            </div>
            <p className="small" style={{ marginTop: 10, color: "var(--ink-2)" }}>
              {ef >= 6
                ? "יש כרית מלאה. כל שקל נוסף בנזיל כנראה עדיף בהשקעה."
                : ef >= 3
                  ? `כרית בסיסית קיימת. עוד ${ils(base.spend * 6 - nw.liquid)} יביאו אותך ל-6 חודשים.`
                  : base.spend
                    ? `חסרים ${ils(base.spend * 3 - nw.liquid)} כדי להגיע ל-3 חודשים. זה קודם להשקעות.`
                    : ""}
            </p>
          </section>
        </div>
      )}

      {d.accounts.length > 0 && (
        <section className="section">
          {GROUPS.map((g) => {
            const list = d.accounts.filter((a) => ACCOUNT_TYPES[a.type]?.group === g.id);
            if (!list.length) return null;
            const total = list.reduce((s, a) => s + a.balance, 0);
            return (
              <div key={g.id} style={{ marginBottom: 22 }}>
                <div className="section-head">
                  <h2>{g.label}</h2>
                  <Money v={g.id === "debt" ? -total : total} />
                </div>
                <div className="list">
                  {list.map((a) => (
                    <div key={a.id} className="li" style={{ cursor: "default" }}>
                      <span className="li-icon">
                        <AccountIcon type={a.type} />
                      </span>
                      <div>
                        <div className="li-title">{a.name}</div>
                        <div className="li-sub">
                          {ACCOUNT_TYPES[a.type]?.label}
                          {a.provider ? ` · ${a.provider}` : ""}
                          {a.track ? ` · ${a.track}` : ""}
                          {a.monthlyContribution ? ` · ${ils(a.monthlyContribution)} בחודש` : ""}
                          {a.history?.length ? ` · עודכן ${a.history[a.history.length - 1].date}` : ""}
                        </div>
                      </div>
                      <div className="li-amt row" style={{ gap: 2 }}>
                        <Money v={isLiability(a) ? -a.balance : a.balance} />
                        <button className="icon-btn" onClick={() => setUpd({ a, v: a.balance })} aria-label="עדכון יתרה" title="עדכון יתרה">
                          <RefreshCw size={16} />
                        </button>
                        <button className="icon-btn" onClick={() => setEdit(a)} aria-label="עריכה">
                          <Pencil size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {withFees.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>כמה עולים לך דמי הניהול</h2>
            <span className="small muted">ממוצע שוק בפנסיה 2026: כ-1.5% מהפקדה, 0.15% מצבירה</span>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>חשבון</th>
                  <th>מהפקדה</th>
                  <th>מצבירה</th>
                  <th>בשנה</th>
                  <th>ב-20 שנה</th>
                </tr>
              </thead>
              <tbody>
                {withFees.map((a) => {
                  const f = feeDrag(a, 20);
                  const high = (a.feeBalance ?? 0) > 0.5 || (a.type === "pension" && (a.feeBalance ?? 0) > 0.2) || (a.feeDeposit ?? 0) > 2;
                  return (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td className="num">{a.feeDeposit ?? 0}%</td>
                      <td className={`num ${high ? "bad" : ""}`}>{a.feeBalance ?? 0}%</td>
                      <td className="money">{ils(f.yearly)}</td>
                      <td className={`money ${high ? "bad" : ""}`}>{ils(f.lost)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            „ב-20 שנה” = ההפרש בצבירה מול אותו חיסכון בלי דמי ניהול, בתשואה של 5%. שיחת מיקוח אחת עם הגוף המנהל שווה את זה.
          </p>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>תחזית: מה הכסף יעשה</h2>
          <span className="small muted">{ytf !== null ? (ytf === 0 ? "כבר עצמאי כלכלית לפי כלל ה-4%" : `כ-${Math.round(ytf)} שנים לחופש כלכלי`) : ""}</span>
        </div>
        <div className="cols">
          <div>
            <AreaChart
              points={proj.map((p) => ({ x: p.year, label: `${p.year}` }))}
              series={[
                { name: "שווי צפוי", values: proj.map((p) => p.value), kind: "main" },
                { name: "סך ההפקדות", values: proj.map((p) => p.contributed), kind: "ghost" },
              ]}
              xLabel="תחזית צבירה לפי שנים"
            />
            <p className="small muted" style={{ marginTop: 6 }}>
              קו מלא = צבירה צפויה · מקווקו = כמה הפקדת בעצמך. ההפרש הוא הריבית דריבית. ריאלי, לפני מס.
            </p>
          </div>
          <div className="stack">
            <div className="grid-2">
              <Field label="נקודת פתיחה">
                <NumInput id="pj-start" value={S} onChange={setStart} />
              </Field>
              <Field label="הפקדה חודשית">
                <NumInput id="pj-monthly" value={M} onChange={setMonthly} />
              </Field>
            </div>
            <Field label={`תשואה ריאלית שנתית: ${ret}%`}>
              <input id="pj-ret" type="range" min={1} max={9} step={0.5} value={ret} onChange={(e) => setRet(Number(e.target.value))} />
            </Field>
            <Field label={`שנים: ${years}`}>
              <input id="pj-years" type="range" min={5} max={40} step={1} value={years} onChange={(e) => setYears(Number(e.target.value))} />
            </Field>
            <div className="panel">
              <div className="spread">
                <span>בעוד {years} שנים</span>
                <b className="money" style={{ fontSize: 22 }}>
                  {ils(proj[proj.length - 1].value)}
                </b>
              </div>
              <div className="spread small muted">
                <span>מתוכם הפקדות</span>
                <Money v={proj[proj.length - 1].contributed} />
              </div>
              {fire > 0 && (
                <div className="spread small" style={{ marginTop: 8 }}>
                  <span>יעד חופש כלכלי (פי 25 מההוצאה השנתית)</span>
                  <Money v={fire} />
                </div>
              )}
              {M !== Math.round(monthlySave) && monthlySave > 0 && (
                <p className="small muted" style={{ marginTop: 6 }}>
                  בפועל אתה חוסך כ-{ilsShort(monthlySave)} בחודש בממוצע.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {edit && <AccountEditor a={edit} onClose={() => setEdit(null)} />}
      {upd && (
        <Sheet title={`יתרה עדכנית: ${upd.a.name}`} onClose={() => setUpd(null)}>
          <div className="stack">
            <NumInput id="acc-upd" value={upd.v} onChange={(v) => setUpd({ ...upd, v })} />
            <button
              className="btn primary"
              onClick={() => {
                if (upd.v === undefined) return;
                const t = todayStr();
                store.saveAccounts(
                  d.accounts.map((x) => (x.id === upd.a.id ? { ...x, balance: upd.v!, history: [...(x.history ?? []).filter((h) => h.date !== t), { date: t, balance: upd.v! }] } : x)),
                  "עדכון יתרה",
                );
                setUpd(null);
                toast("היתרה עודכנה");
              }}
            >
              עדכן
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function AccountEditor({ a, onClose }: { a: Account; onClose: () => void }) {
  const d = useData();
  const [v, setV] = useState(a);
  const up = (p: Partial<Account>) => setV((x) => ({ ...x, ...p }));
  const exists = d.accounts.some((x) => x.id === a.id);
  const longTerm = ["pension", "hishtalmut", "gemel", "brokerage"].includes(v.type);
  return (
    <Sheet title={exists ? "עריכת חשבון" : "חשבון / נכס חדש"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.name) return toast("צריך שם");
          const t = todayStr();
          const prev = d.accounts.find((x) => x.id === v.id);
          const history = !prev || prev.balance !== v.balance ? [...(v.history ?? []).filter((h) => h.date !== t), { date: t, balance: v.balance }] : v.history;
          const next = { ...v, history };
          store.saveAccounts(exists ? d.accounts.map((x) => (x.id === v.id ? next : x)) : [...d.accounts, next]);
          onClose();
        }}
      >
        <div className="grid-2">
          <Field label="שם">
            <input id="acc-name" className="input" value={v.name} onChange={(e) => up({ name: e.target.value })} placeholder="למשל: פנסיה מגדל" />
          </Field>
          <Field label="סוג">
            <select id="acc-type" className="select" value={v.type} onChange={(e) => up({ type: e.target.value as AccountType, liquid: ACCOUNT_TYPES[e.target.value as AccountType].liquid })}>
              {Object.entries(ACCOUNT_TYPES).map(([k, x]) => (
                <option key={k} value={k}>
                  {x.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid-2">
          <Field label={isLiability(v) ? "יתרת חוב" : v.type === "checking" ? "יתרה (במינוס — עם סימן מינוס)" : "יתרה"}>
            <NumInput id="acc-balance" value={v.balance} onChange={(n) => up({ balance: isLiability(v) || v.type !== "checking" ? Math.abs(n ?? 0) : n ?? 0 })} />
          </Field>
          <Field label="גוף מנהל / בנק">
            <input id="acc-provider" className="input" value={v.provider ?? ""} onChange={(e) => up({ provider: e.target.value || undefined })} />
          </Field>
        </div>
        {longTerm && (
          <>
            <div className="grid-2">
              <Field label="הפקדה חודשית">
                <NumInput id="acc-monthly" value={v.monthlyContribution} onChange={(n) => up({ monthlyContribution: n })} />
              </Field>
              <Field label="מסלול">
                <input id="acc-track" className="input" value={v.track ?? ""} onChange={(e) => up({ track: e.target.value || undefined })} placeholder="מנייתי / S&P 500 / כללי" />
              </Field>
            </div>
            <div className="grid-2">
              <Field label="דמי ניהול מהפקדה (%)">
                <NumInput id="acc-fd" value={v.feeDeposit} onChange={(n) => up({ feeDeposit: n })} step="0.01" />
              </Field>
              <Field label="דמי ניהול מצבירה (%)">
                <NumInput id="acc-fb" value={v.feeBalance} onChange={(n) => up({ feeBalance: n })} step="0.01" />
              </Field>
            </div>
          </>
        )}
        {isLiability(v) && (
          <div className="grid-2">
            <Field label="ריבית שנתית (%)">
              <NumInput id="acc-rate" value={v.interestRate} onChange={(n) => up({ interestRate: n })} />
            </Field>
            <Field label="החזר חודשי">
              <NumInput id="acc-pay" value={v.monthlyContribution} onChange={(n) => up({ monthlyContribution: n })} />
            </Field>
          </div>
        )}
        <div className="spread">
          <span>נזיל (אפשר למשוך תוך כמה ימים)</span>
          <Switch checked={v.liquid} onChange={(x) => up({ liquid: x })} label="נזיל" />
        </div>
        <div className="row">
          {exists && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                store.saveAccounts(d.accounts.filter((x) => x.id !== v.id), "מחיקת חשבון");
                toast("נמחק", { label: "בטל", run: () => store.undo() });
                onClose();
              }}
            >
              <Trash2 size={17} /> מחק
            </button>
          )}
          <span className="grow" />
          <button className="btn primary">שמירה</button>
        </div>
      </form>
    </Sheet>
  );
}
