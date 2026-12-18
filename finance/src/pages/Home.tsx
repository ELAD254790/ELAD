import { useMemo, useState } from "react";
import { TriangleAlert, CalendarClock, Check, Droplets, Repeat, ShieldCheck, Sparkles, TrendingUp, Coins, ArrowLeft, ArrowDownLeft, ArrowUpRight, PiggyBank, Percent } from "lucide-react";
import { store, useData } from "../lib/store";
import { go, setIntent, useMonth } from "../lib/services";
import { baseline, monthSummary, safeToSpend, monthTxns, budgetLines, hourlyRate , allTxns } from "../lib/analytics";
import { addMonths, currentMonth, daysInMonth, ils, ilsShort, monthName, parseDate, pct, todayStr, uid } from "../lib/format";
import { catColor, catLabel } from "../lib/categories";
import { buildInsights, type Insight, type InsightAction } from "../lib/insights";
import { Donut, PaceChart, SegBar } from "../charts/charts";
import { CatBadge, Delta, Money, toast } from "../components/ui";
import { StatusCard, IndexCard, useCountUp } from "../components/Meters";
import { MonthNav } from "../components/MonthNav";
import { DupBanner, DupCleaner } from "../components/DupCleaner";
import { JourneyCard } from "../components/Journey";
import { goalFromWords, portfolioGoal, wantsPortfolio } from "../lib/journey";
import { TxnRow } from "../components/TxnRow";
import { WorthQuick } from "../components/WorthQuick";
import { GettingStarted, MonthClose } from "../components/MonthClose";
import { ForecastCard } from "../components/Forecast";
import { QuickAdd } from "../components/QuickAdd";
import { FunRow } from "../components/Fun";
import type { Route } from "../lib/services";

function cumulative(daily: number[], upto?: number) {
  const out: number[] = [];
  let acc = 0;
  const n = upto ?? daily.length;
  for (let i = 0; i < n; i++) {
    acc += daily[i] ?? 0;
    out.push(acc);
  }
  return out;
}

const ICONS = {
  alert: TriangleAlert,
  repeat: Repeat,
  trend: TrendingUp,
  drop: Droplets,
  spark: Sparkles,
  calendar: CalendarClock,
  shield: ShieldCheck,
  check: Check,
  coins: Coins,
};

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "לילה טוב" : h < 12 ? "בוקר טוב" : h < 17 ? "צהריים טובים" : h < 21 ? "ערב טוב" : "לילה טוב";
}

export default function Home() {
  const d = useData();
  const [month] = useMonth();
  const isCurrent = month === currentMonth();
  const s = useMemo(() => monthSummary(d, month), [d, month]);
  const prevS = useMemo(() => monthSummary(d, addMonths(month, -1)), [d, month]);
  const base = useMemo(() => baseline(d, month, 3), [d, month]);
  const sts = useMemo(() => safeToSpend(d, month), [d, month]);
  const insights = useMemo(() => buildInsights(d, month), [d, month]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [dupOpen, setDupOpen] = useState(false);
  const showJourney = !!portfolioGoal(d) || (!!goalFromWords(d.profile?.painPoints) && wantsPortfolio(d.profile?.painPoints));
  const [hoverCat, setHoverCat] = useState<string | null>(null);
  const openCat = (c: string) => {
    setIntent({ type: "category", id: c });
    go("categories");
  };
  const days = daysInMonth(month);
  const today = isCurrent ? parseDate(todayStr()).getDate() : days;
  const txns = useMemo(() => [...monthTxns(d, month)].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt)), [d, month]);
  const recent = txns.slice(0, 7);
  const budgets = budgetLines(d, month);
  const hourly = hourlyRate(d);

  const planLine = useMemo(() => {
    const plan = Math.max(0, sts.income - sts.savingsGoal);
    return Array.from({ length: days }, (_, i) => (plan * (i + 1)) / days);
  }, [sts, days]);

  const cats = Object.entries(s.byCategory)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const topCats = cats.slice(0, 8);
  const otherCats = cats.slice(8).reduce((a, [, v]) => a + v, 0);

  const runAction = (a: InsightAction) => {
    if (a.kind === "go") go(a.to as Route);
    else if (a.kind === "prefill") {
      setIntent({ type: "prefill", text: a.text });
      go("add");
    } else if (a.kind === "update-fixed") {
      store.saveFixed(
        d.fixed.map((f) => (f.id === a.fixedId ? { ...f, amount: a.amount } : f)),
        "עדכון סכום קבוע",
      );
      toast("הסכום עודכן", { label: "בטל", run: () => store.undo() });
    } else if (a.kind === "mark-invest") {
      const ids = new Set(a.ids);
      const fixed = allTxns(d)
        .filter((t) => ids.has(t.id))
        .map((t) => ({ ...t, kind: "investment" as const, category: "invest", necessity: "save" as const }));
      store.upsertTxns(fixed, "סימון כהשקעה");
      toast(`${fixed.length === 1 ? "סומנה כהשקעה" : `${fixed.length} סומנו כהשקעה`} — שיעור החיסכון והמסע ליעד מתעדכנים`, { label: "בטל", run: () => store.undo() });
    } else if (a.kind === "set-soldier") {
      if (d.profile) store.saveProfile({ ...d.profile, employment: "soldier" });
      toast("עודכן. כדי לראות מענק ופיקדון בשקלים — הגדר תאריכי שירות ומסלול", { label: "להגדרות", run: () => go("settings") });
    } else if (a.kind === "add-fixed") {
      store.saveFixed(
        [
          ...d.fixed,
          { id: uid("f"), name: a.merchant, amount: a.amount, category: a.category, kind: a.category === "subscriptions" ? "subscription" : "bill", frequency: a.every === 2 ? "bimonthly" : "monthly", essential: !["subscriptions", "fitness"].includes(a.category), active: true, matchHints: [a.merchant] },
        ],
        "הוספת הוצאה קבועה",
      );
      toast(`${a.merchant} נוסף להוצאות הקבועות`, { label: "בטל", run: () => store.undo() });
    }
  };

  const name = d.profile?.name;
  const heroLabel = isCurrent ? `נשאר להוציא ב${monthName(month, false)}` : `נשאר בסוף ${monthName(month, false)}`;
  const heroValue = isCurrent ? sts.left : s.net;
  const shownHero = useCountUp(heroValue);
  const spentShare = sts.planVariable + sts.fixedRemaining > 0 ? Math.min(1, s.spend / Math.max(1, sts.income - sts.savingsGoal)) : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {greeting()}
            {name ? `, ${name}` : ""}
          </p>
          <h1>{headline(d, month, s, sts, base)}</h1>
        </div>
        <MonthNav />
      </div>

      <DupBanner onOpen={() => setDupOpen(true)} />
      {dupOpen && <DupCleaner onClose={() => setDupOpen(false)} />}
      {isCurrent && <QuickAdd />}
      {isCurrent && <GettingStarted d={d} />}
      {isCurrent && <MonthClose d={d} />}

      <div className="hero">
        <div className="hero-figure">
          <div className="spread">
            <span className="label">{heroLabel}</span>
            {isCurrent && sts.incomeIsExpected && <span className="mark">לפי הכנסה צפויה</span>}
          </div>
          <div>
            {isCurrent && sts.income <= 0 ? (
              <div>
                <div className="big" style={{ fontSize: "clamp(30px,4vw,44px)" }}>
                  עוד אין הכנסה החודש
                </div>
                <p style={{ marginTop: 10, opacity: 0.85 }}>
                  כדי לחשב כמה נשאר, רשום את המשכורת (צילום של העו״ש או התלוש) או הגדר הכנסה צפויה.
                </p>
                <div className="row wrap" style={{ marginTop: 12 }}>
                  <a className="btn accent sm" href="#add">
                    הוסף הכנסה
                  </a>
                  <a className="btn sm" href="#settings" style={{ background: "transparent", color: "inherit", borderColor: "currentColor" }}>
                    הכנסה צפויה
                  </a>
                </div>
              </div>
            ) : (
              <div className="big money" style={heroValue < 0 ? { color: "#ff9d92" } : undefined}>
                {ils(shownHero)}
              </div>
            )}
            {isCurrent && sts.income <= 0 ? null : isCurrent ? (
              <p style={{ marginTop: 12, opacity: 0.85 }}>
                {heroValue > 0 ? (
                  <>
                    <b className="money">{ils(sts.perDay)}</b> ליום · {sts.daysLeft} ימים לסוף החודש
                    {hourly > 0 && <> · כל יום כזה שווה {(sts.perDay / hourly).toFixed(1)} שעות עבודה</>}
                  </>
                ) : (
                  "התוכנית נגמרה. מה שיוצא מעכשיו בא מהחיסכון."
                )}
              </p>
            ) : (
              <p style={{ marginTop: 12, opacity: 0.85 }}>
                הכנסה <span className="money">{ils(s.income)}</span> · הוצאה <span className="money">{ils(s.spend)}</span> · השקעה{" "}
                <span className="money">{ils(s.invest)}</span>
              </p>
            )}
          </div>
          {isCurrent && sts.income > 0 && (
            <div>
              <div className="meter" aria-label={`נוצל ${pct(spentShare)} מהתקציב החודשי`}>
                <i style={{ width: `${spentShare * 100}%` }} />
              </div>
              <div className="spread small" style={{ marginTop: 6, opacity: 0.75 }}>
                <span>
                  הוצאת <span className="money">{ils(s.spend)}</span>
                </span>
                <span>
                  יעד חיסכון <span className="money">{ils(sts.savingsGoal)}</span>
                  {sts.fixedRemaining > 0 && (
                    <>
                      {" "}
                      · קבועות בדרך <span className="money">{ils(sts.fixedRemaining)}</span>
                    </>
                  )}
                </span>
              </div>
              <details className="explain">
                <summary>איך זה מחושב?</summary>
                <div className="explain-rows">
                  <span>{sts.incomeIsExpected ? "הכנסה צפויה" : "הכנסה החודש"}</span>
                  <span className="money">{ils(sts.income)}</span>
                  <span>פחות מה שכבר הוצאת</span>
                  <span className="money">{ils(-sts.spent)}</span>
                  <span>פחות מה שכבר הפקדת לחיסכון</span>
                  <span className="money">{ils(-sts.savedSoFar)}</span>
                  <span>פחות יתרת יעד החיסכון ({d.profile?.savingsTarget ?? 15}%)</span>
                  <span className="money">{ils(-Math.max(0, sts.savingsGoal - sts.savedSoFar))}</span>
                  <span>פחות קבועות שעוד לא ירדו</span>
                  <span className="money">{ils(-sts.fixedRemaining)}</span>
                  <b>נשאר להוציא</b>
                  <b className="money">{ils(sts.left)}</b>
                </div>
              </details>
            </div>
          )}
        </div>

        <div className="hero-side">
          <StatusCard d={d} month={month} />
          {showJourney ? <JourneyCard /> : <IndexCard d={d} />}
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <ArrowDownLeft className="stat-ico" size={20} color="#22b573" />
          <div className="stat-label">הכנסות</div>
          <div className="stat-value money">{ils(s.income)}</div>
          <div className="stat-delta">
            <Delta now={s.income} before={base.income} goodWhenDown={false} />
          </div>
        </div>
        <div className="stat">
          <ArrowUpRight className="stat-ico" size={20} color="#ff7a59" />
          <div className="stat-label">הוצאות</div>
          <div className="stat-value money">{ils(s.spend)}</div>
          <div className="stat-delta">{isCurrent ? <span className="muted">עד היום</span> : <Delta now={s.spend} before={base.spend} />}</div>
        </div>
        <div className="stat">
          <PiggyBank className="stat-ico" size={20} color="#4a7bff" />
          <div className="stat-label">לחיסכון והשקעות</div>
          <div className="stat-value money">{ils(s.invest)}</div>
          <div className="stat-delta">
            <Delta now={s.invest} before={base.invest} goodWhenDown={false} />
          </div>
        </div>
        <div className="stat">
          <Percent className="stat-ico" size={20} color="#0d3a2d" />
          <div className="stat-label">שיעור חיסכון</div>
          <div className="stat-value">
            <span className="num">{s.income > 0 ? pct(s.savingsRate) : "—"}</span>
          </div>
          <div className="stat-delta muted">יעד {d.profile?.savingsTarget ?? 0}%</div>
        </div>
      </div>

      {isCurrent && <FunRow d={d} />}

      <div className="cols section">
        <section className="card-section">
          <div className="section-head">
            <h2>לאן הלך הכסף</h2>
            <a href="#categories" className="small">
              כל הקטגוריות
            </a>
          </div>
          {topCats.length ? (
            <>
              <div className="donut-wrap">
                <Donut
                  parts={[...topCats.map(([c, v]) => ({ key: c, value: v, color: catColor(c), label: catLabel(c) })), ...(otherCats > 0 ? [{ key: "rest", value: otherCats, color: "#c5d0ca", label: "כל השאר" }] : [])]}
                  center={ilsShort(s.spend)}
                  sub="הוצאות"
                  active={hoverCat}
                  onPick={(c) => c !== "rest" && openCat(c)}
                />
                <div className="donut-legend">
                  {topCats.map(([c, v]) => {
                    const b = budgets.find((x) => x.category === c);
                    const usual = base.byCategory[c];
                    return (
                      <button key={c} onMouseEnter={() => setHoverCat(c)} onMouseLeave={() => setHoverCat(null)} onClick={() => openCat(c)} aria-pressed={hoverCat === c}>
                        <CatBadge id={c} small />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {catLabel(c)}
                          {b?.state === "over" && <span className="chip bad" style={{ marginInlineStart: 6, padding: "0 8px" }}>מעל התקציב</span>}
                        </span>
                        <span className="small muted">{s.spend > 0 ? pct(v / s.spend) : ""}</span>
                        <span className="money" style={{ fontWeight: 700 }}>
                          {ils(v)}
                          {usual > 0 && Math.abs(v / usual - 1) >= 0.25 && !isCurrent && (
                            <span className={`small ${v > usual ? "bad" : "good"}`} style={{ display: "block", fontWeight: 500 }}>
                              {v > usual ? "+" : "−"}
                              {pct(Math.abs(v / usual - 1))}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ marginTop: 22 }}>
                <h3 style={{ marginBottom: 10 }}>צרכים, רצונות וחיסכון</h3>
                <SegBar
                  parts={[
                    { label: "צרכים", value: s.byNecessity.need, color: "var(--need)", ink: "var(--bg)" },
                    { label: "רצונות", value: s.byNecessity.want, color: "var(--want)", ink: "var(--ink)" },
                    { label: "חיסכון והשקעה", value: s.byNecessity.save, color: "var(--save)", ink: "#fff" },
                  ]}
                />
              </div>
            </>
          ) : (
            <div className="empty">
              <p>עוד אין הוצאות בחודש הזה.</p>
              <a className="btn accent" href="#add">
                הוסף צילומי מסך
              </a>
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>מה כדאי לדעת</h2>
            <span className="small muted">{insights.length ? `${insights.filter((i) => !dismissed.includes(i.id)).length} תובנות` : ""}</span>
          </div>
          <div className="insights">
            {insights
              .filter((i) => !dismissed.includes(i.id))
              .slice(0, 6)
              .map((i) => (
                <InsightCard key={i.id} i={i} onAction={runAction} onDismiss={() => setDismissed((x) => [...x, i.id])} />
              ))}
            {!insights.length && <p className="muted">הכל נראה תקין. תמשיך כך.</p>}
          </div>
        </section>
      </div>

      {isCurrent && parseDate(todayStr()).getDate() >= 20 && (
        <div className="section">
          <ForecastCard d={d} compact />
        </div>
      )}

        <section className="hero-chart section">
          <div className="spread" style={{ marginBottom: 6 }}>
            <h3>קצב ההוצאות</h3>
            <div className="legend" style={{ marginTop: 0 }}>
              <span>
                <i className="swatch" style={{ background: "var(--chart)" }} /> {monthName(month, false)}
              </span>
              <span>
                <i className="swatch" style={{ background: "var(--want)" }} /> {monthName(addMonths(month, -1), false)}
              </span>
              <span>
                <i className="swatch" style={{ background: "none", borderTop: "2px dashed var(--muted)", height: 0, width: 14 }} /> התוכנית
              </span>
            </div>
          </div>
          <PaceChart
            days={days}
            today={isCurrent ? today : undefined}
            series={[
              { name: "התוכנית", values: planLine, kind: "plan" },
              { name: monthName(addMonths(month, -1), false), values: cumulative(prevS.daily, Math.min(days, prevS.daily.length)), kind: "ghost" },
              { name: monthName(month, false), values: cumulative(s.daily, today), kind: "main" },
            ]}
          />
        </section>

      <section className="section card-section">
        <div className="section-head">
          <h2>תנועות אחרונות</h2>
          <a href="#activity" className="small">
            הכל ({txns.length})
          </a>
        </div>
        {recent.length ? (
          <div className="list">
            {recent.map((t) => (
              <TxnRow
                key={t.id}
                t={t}
                onClick={() => {
                  setIntent({ type: "edit-txn", id: t.id });
                  go("activity");
                }}
              />
            ))}
          </div>
        ) : (
          <p className="muted">אין תנועות.</p>
        )}
      </section>

      <WorthQuick limit={5} />
    </div>
  );
}

function headline(d: ReturnType<typeof useData>, month: string, s: ReturnType<typeof monthSummary>, sts: ReturnType<typeof safeToSpend>, base: ReturnType<typeof baseline>): string {
  const isCurrent = month === currentMonth();
  if (s.count === 0) return isCurrent ? "בוא נתחיל את החודש" : `אין נתונים ל${monthName(month, false)}`;
  if (isCurrent) {
    if (sts.income <= 0) return `הוצאת עד עכשיו ${ils(s.spend)}`;
    if (sts.left < 0) return `חרגת מהתוכנית ב-${ils(-sts.left)}`;
    if (sts.pace > 1.15) return "הקצב גבוה מהתוכנית";
    if (sts.pace > 0 && sts.pace < 0.9) return "אתה בשליטה החודש";
    return "החודש בתוך התוכנית";
  }
  const target = (d.profile?.savingsTarget ?? 15) / 100;
  if (s.income <= 0) return `הוצאת ${ils(s.spend)} ב${monthName(month, false)}`;
  if (s.savingsRate >= target) return `חסכת ${pct(s.savingsRate)} מההכנסה`;
  if (s.net < 0) return `הוצאת ${ils(-s.net)} יותר ממה שנכנס`;
  if (base.spend && s.spend > base.spend * 1.1) return `הוצאת ${pct(s.spend / base.spend - 1)} יותר מהרגיל`;
  return `נשארו ${ils(s.net)} בסוף החודש`;
}

function InsightCard({ i, onAction, onDismiss }: { i: Insight; onAction: (a: InsightAction) => void; onDismiss: () => void }) {
  const I = ICONS[i.icon];
  return (
    <div className={`insight ${i.tone}`}>
      <span className="ico">
        <I size={17} />
      </span>
      <div>
        <h4>{i.title}</h4>
        <p>{i.body}</p>
        <div className="actions">
          {i.actions?.map((a) => (
            <button key={a.label} className="btn sm" onClick={() => onAction(a)}>
              {a.label} <ArrowLeft size={15} />
            </button>
          ))}
          <button className="btn sm ghost" onClick={onDismiss}>
            הסתר
          </button>
        </div>
      </div>
    </div>
  );
}

export { Money };
