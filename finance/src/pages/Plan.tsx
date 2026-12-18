import { useMemo, useState } from "react";
import { Plus, Sparkles, Search, Pencil, Wand2, Trash2 } from "lucide-react";
import { store, useData } from "../lib/store";
import { takeIntentTab, useAI, useMonth } from "../lib/services";
import { ChallengesPanel } from "../components/Challenges";
import { UpcomingBills } from "../components/Upcoming";
import { budgetLines, fixedMonthlyTotal, fixedStatus, installmentLoad, installmentPlans, monthlyEquivalent, suggestBudgets, monthSummary } from "../lib/analytics";
import { marketCheck, parseFixed } from "../lib/ai";
import { addMonths, currentMonth, ils, monthDiff, monthName, monthShort, todayStr, uid } from "../lib/format";
import { CATEGORIES, catLabel, EXPENSE_CATS } from "../lib/categories";
import type { FixedExpense, Goal } from "../lib/types";
import { CatIcon, Field, Money, NumInput, Seg, Sheet, Switch, toast } from "../components/ui";
import { Bars } from "../charts/charts";
import { ForecastCard } from "../components/Forecast";
import { WhatIf } from "../components/WhatIf";
import { Rich } from "../components/Rich";
import type { AIError } from "../lib/platform";

type Tab = "challenges" | "forecast" | "whatif" | "fixed" | "budget" | "goals" | "installments";

export default function Plan() {
  const [tab, setTab] = useState<Tab>(() => (takeIntentTab() as Tab) ?? "forecast");
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>תכנון ואתגרים</h1>
          <p>אתגרים, הוצאות קבועות, תקציב, יעדים ותשלומים — הדברים שקובעים את החודש לפני שהוא מתחיל.</p>
        </div>
        <Seg<Tab>
          value={tab}
          onChange={setTab}
          label="אזור"
          options={[
            { v: "challenges", l: "אתגרים" },
            { v: "forecast", l: "החודש הבא" },
            { v: "whatif", l: "מה אם" },
            { v: "fixed", l: "קבועות" },
            { v: "budget", l: "תקציב" },
            { v: "goals", l: "יעדים" },
            { v: "installments", l: "תשלומים" },
          ]}
        />
      </div>
      {tab === "challenges" && <ChallengesPanel />}
      {tab === "forecast" && <ForecastTab />}
      {tab === "whatif" && <WhatIf />}
      {tab === "fixed" && <Fixed />}
      {tab === "budget" && <Budget />}
      {tab === "goals" && <Goals />}
      {tab === "installments" && <Installments />}
    </div>
  );
}

// =====================================================================================

function ForecastTab() {
  const d = useData();
  const next = addMonths(currentMonth(), 1);
  if (!(d.profile?.expectedNetIncome || Object.keys(d.months).length)) {
    return <div className="empty"><h2>אין עדיין על מה לבסס תחזית</h2><p>הוסף הכנסה צפויה בהגדרות, הוצאות קבועות, וחודש אחד של תנועות.</p></div>;
  }
  return (
    <div className="stack" style={{ gap: 22 }}>
      <UpcomingBills d={d} />
      <div className="cols">
        <ForecastCard d={d} month={next} />
        <ForecastCard d={d} month={addMonths(next, 1)} compact />
      </div>
    </div>
  );
}

// =====================================================================================

const FREQ: Record<FixedExpense["frequency"], string> = { monthly: "חודשי", bimonthly: "דו-חודשי", quarterly: "רבעוני", yearly: "שנתי" };
const KINDS: Record<FixedExpense["kind"], string> = { rent: "דיור", bill: "חשבון", subscription: "מנוי", insurance: "ביטוח", loan: "הלוואה", savings: "חיסכון", education: "לימודים", other: "אחר" };

function Fixed() {
  const d = useData();
  const ai = useAI();
  const [month] = useMonth();
  const [edit, setEdit] = useState<FixedExpense | null>(null);
  const [describe, setDescribe] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<{ f: FixedExpense; text: string; sources?: { url: string; title: string }[] } | null>(null);
  const status = fixedStatus(d, month);
  const total = fixedMonthlyTotal(d.fixed, month);
  const optional = d.fixed.filter((f) => f.active && !f.essential).reduce((a, f) => a + monthlyEquivalent(f), 0);
  const income = Math.max(monthSummary(d, month).income, d.profile?.expectedNetIncome ?? 0);

  const parse = async () => {
    if (!ai || !text.trim()) return;
    setBusy(true);
    try {
      const items = await parseFixed(ai, text);
      if (!items.length) toast("לא זיהיתי הוצאות. נסה לפרט סכומים.");
      else {
        await store.saveFixed([...d.fixed, ...items], `הוספת ${items.length} קבועות`);
        toast(`נוספו ${items.length} הוצאות קבועות`, { label: "בטל", run: () => store.undo() });
        setDescribe(false);
        setText("");
      }
    } catch (e) {
      toast((e as AIError).message);
    } finally {
      setBusy(false);
    }
  };

  const runCheck = async (f: FixedExpense) => {
    if (!ai) return;
    setCheck({ f, text: "" });
    try {
      const r = await marketCheck(ai, f, (t) => setCheck({ f, text: t }));
      setCheck({ f, text: r.text, sources: r.sources });
      await store.saveFixed(d.fixed.map((x) => (x.id === f.id ? { ...x, lastReviewed: todayStr() } : x)));
    } catch (e) {
      setCheck({ f, text: (e as AIError).message });
    }
  };

  return (
    <>
      <div className="stats" style={{ marginBottom: 22 }}>
        <div className="stat">
          <div className="stat-label">קבועות בחודש</div>
          <div className="stat-value money">{ils(total)}</div>
          <div className="stat-delta muted">{income ? `${Math.round((total / income) * 100)}% מההכנסה` : ""}</div>
        </div>
        <div className="stat">
          <div className="stat-label">בשנה</div>
          <div className="stat-value money">{ils(total * 12)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">לא הכרחיות</div>
          <div className="stat-value money">{ils(optional)}</div>
          <div className="stat-delta muted">{ils(optional * 12)} בשנה</div>
        </div>
        <div className="stat">
          <div className="stat-label">שולמו ב{monthName(month, false)}</div>
          <div className="stat-value num">
            {status.filter((s) => s.state === "paid").length}/{status.filter((s) => s.due).length}
          </div>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button className="btn accent" onClick={() => setDescribe(true)} disabled={!ai || ai.kind === "none"}>
          <Wand2 size={18} /> תאר במילים ו-Claude יסדר
        </button>
        <button
          className="btn"
          onClick={() => setEdit({ id: uid("f"), name: "", amount: 0, category: "telecom", kind: "bill", frequency: "monthly", essential: true, active: true })}
        >
          <Plus size={18} /> הוצאה קבועה
        </button>
      </div>

      {d.fixed.length === 0 ? (
        <div className="empty">
          <h2>עוד אין הוצאות קבועות</h2>
          <p>שכירות, חשמל, סלולר, ביטוחים, מנויים, הלוואות. הכי מהיר: לכתוב הכל בפסקה אחת, למשל „שכירות 4,800, פרטנר 59, נטפליקס 55, ביטוח בריאות 140, ארנונה 620 כל חודשיים”.</p>
        </div>
      ) : (
        <div className="list">
          {[...status]
            .sort((a, b) => monthlyEquivalent(b.fixed) - monthlyEquivalent(a.fixed))
            .map(({ fixed: f, state, paid }) => (
              <div key={f.id} className="li" onClick={() => setEdit(f)} role="button" tabIndex={0}>
                <span className="li-icon">
                  <CatIcon id={f.category} />
                </span>
                <div>
                  <div className="li-title">
                    {f.name} {!f.essential && <span className="chip plane" style={{ marginInlineStart: 6 }}>לא הכרחי</span>}
                  </div>
                  <div className="li-sub">
                    {KINDS[f.kind]} · {FREQ[f.frequency]}
                    {f.day ? ` · ב-${f.day} לחודש` : ""}
                    {f.endDate ? ` · עד ${monthName(f.endDate)}` : ""}
                    {f.lastReviewed ? ` · מחיר נבדק ${f.lastReviewed}` : " · מחיר לא נבדק"}
                  </div>
                </div>
                <div className="li-amt">
                  <Money v={f.amount} />
                  <div className="small">
                    {state === "paid" ? (
                      <span className="good">שולם {paid !== f.amount ? ils(paid) : ""}</span>
                    ) : state === "pending" ? (
                      <span className="muted">צפוי</span>
                    ) : (
                      <span className="muted">לא החודש</span>
                    )}
                  </div>
                  {ai?.webSearch && (
                    <button
                      className="btn sm ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        runCheck(f);
                      }}
                    >
                      <Search size={14} /> בדוק מחיר
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}

      {describe && (
        <Sheet title="ספר על ההוצאות הקבועות" onClose={() => setDescribe(false)}>
          <div className="stack">
            <p className="muted small">כתוב חופשי, כמו לחבר. סכומים, כל כמה זמן, ומה זה.</p>
            <textarea
              id="fx-text"
              className="textarea"
              style={{ minHeight: 160 }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="שכירות 4,800 בראשון לחודש, ועד בית 150, ארנונה 620 כל חודשיים, חשמל בערך 350 כל חודשיים, סלולר פרטנר 59, אינטרנט בזק 99, נטפליקס 55, ספוטיפיי 23, חדר כושר 229, ביטוח בריאות 140, הלוואה לרכב 1,100 עד מרץ 2028"
            />
            <button className="btn primary" onClick={parse} disabled={busy || !text.trim()}>
              <Sparkles size={18} /> {busy ? "מסדר…" : "סדר לי את זה"}
            </button>
          </div>
        </Sheet>
      )}

      {edit && <FixedEditor f={edit} onClose={() => setEdit(null)} />}

      {check && (
        <Sheet title={`בדיקת מחיר: ${check.f.name}`} onClose={() => setCheck(null)}>
          {check.text ? <Rich text={check.text} /> : <p className="muted">מחפש מחירים עדכניים…</p>}
          {!!check.sources?.length && (
            <div className="stack small" style={{ marginTop: 14, gap: 4 }}>
              <b>מקורות</b>
              {check.sources
                .filter((s) => /^https:\/\//.test(s.url))
                .map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                    {s.title || s.url}
                  </a>
                ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

function FixedEditor({ f, onClose }: { f: FixedExpense; onClose: () => void }) {
  const d = useData();
  const [v, setV] = useState<FixedExpense>(f);
  const up = (p: Partial<FixedExpense>) => setV((x) => ({ ...x, ...p }));
  const exists = d.fixed.some((x) => x.id === f.id);
  return (
    <Sheet title={exists ? "עריכת הוצאה קבועה" : "הוצאה קבועה חדשה"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.name || !v.amount) {
            toast("צריך שם וסכום");
            return;
          }
          store.saveFixed(exists ? d.fixed.map((x) => (x.id === v.id ? v : x)) : [...d.fixed, v]);
          onClose();
        }}
      >
        <div className="grid-2">
          <Field label="שם">
            <input id="fx-name" className="input" value={v.name} onChange={(e) => up({ name: e.target.value })} />
          </Field>
          <Field label="סכום לחיוב">
            <NumInput id="fx-amount" value={v.amount} onChange={(n) => up({ amount: n ?? 0 })} />
          </Field>
        </div>
        <div className="grid-2">
          <Field label="קטגוריה">
            <select id="fx-cat" className="select" value={v.category} onChange={(e) => up({ category: e.target.value })}>
              {CATEGORIES.filter((c) => c.kind === "expense" || c.kind === "investment").map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="סוג">
            <select id="fx-kind" className="select" value={v.kind} onChange={(e) => up({ kind: e.target.value as FixedExpense["kind"] })}>
              {Object.entries(KINDS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid-2">
          <Field label="תדירות">
            <select id="fx-freq" className="select" value={v.frequency} onChange={(e) => up({ frequency: e.target.value as FixedExpense["frequency"] })}>
              {Object.entries(FREQ).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="יום חיוב בחודש">
            <NumInput id="fx-day" value={v.day} onChange={(n) => up({ day: n })} />
          </Field>
        </div>
        <div className="grid-2">
          <Field label="ספק">
            <input id="fx-provider" className="input" value={v.provider ?? ""} onChange={(e) => up({ provider: e.target.value || undefined })} />
          </Field>
          <Field label="מסתיים (לחודש)">
            <input id="fx-end" type="month" className="input" value={v.endDate ?? ""} onChange={(e) => up({ endDate: e.target.value || undefined })} />
          </Field>
        </div>
        <Field label="איך זה מופיע בדף החיוב" hint="מילים מופרדות בפסיק — עוזר לזהות אוטומטית">
          <input id="fx-hints" className="input" value={(v.matchHints ?? []).join(", ")} onChange={(e) => up({ matchHints: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
        </Field>
        <div className="spread">
          <span>הכרחי</span>
          <Switch checked={v.essential} onChange={(x) => up({ essential: x })} label="הכרחי" />
        </div>
        <div className="spread">
          <span>פעיל</span>
          <Switch checked={v.active} onChange={(x) => up({ active: x })} label="פעיל" />
        </div>
        <div className="row">
          {exists && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                store.saveFixed(d.fixed.filter((x) => x.id !== v.id), "מחיקת הוצאה קבועה");
                toast("נמחק", { label: "בטל", run: () => store.undo() });
                onClose();
              }}
            >
              <Trash2 size={17} /> מחק
            </button>
          )}
          <span className="grow" />
          <button type="submit" className="btn primary">
            שמירה
          </button>
        </div>
      </form>
    </Sheet>
  );
}

// =====================================================================================

function Budget() {
  const d = useData();
  const [month] = useMonth();
  const lines = budgetLines(d, month);
  const [draft, setDraft] = useState<Record<string, number>>(d.budgets);
  const [editing, setEditing] = useState(false);
  const sugg = useMemo(() => suggestBudgets(d, month), [d, month]);
  const s = monthSummary(d, month);
  const totalBudget = Object.values(d.budgets).reduce((a, v) => a + v, 0);

  if (editing) {
    return (
      <div className="stack">
        <div className="spread">
          <p className="muted">תקציב חודשי לכל קטגוריה משתנה. השאר ריק לקטגוריה בלי תקרה.</p>
          <button className="btn" onClick={() => setDraft({ ...sugg })}>
            <Sparkles size={17} /> הצע לפי 3 חודשים
          </button>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>קטגוריה</th>
                <th>הצעה</th>
                <th>תקציב</th>
              </tr>
            </thead>
            <tbody>
              {EXPENSE_CATS.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <CatIcon id={c.id} size={16} />
                      {c.label}
                    </span>
                  </td>
                  <td className="money muted">{sugg[c.id] ? ils(sugg[c.id]) : "—"}</td>
                  <td style={{ width: 160 }}>
                    <NumInput id={`bg-${c.id}`} value={draft[c.id]} onChange={(n) => setDraft((x) => ({ ...x, [c.id]: n ?? 0 }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEditing(false)}>
            ביטול
          </button>
          <button
            className="btn primary"
            onClick={() => {
              const clean = Object.fromEntries(Object.entries(draft).filter(([, v]) => v > 0));
              store.saveBudgets(clean);
              setEditing(false);
            }}
          >
            שמירה · סה״כ {ils(Object.values(draft).reduce((a, v) => a + (v || 0), 0))}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="spread" style={{ marginBottom: 16 }}>
        <p>
          {lines.length ? (
            <>
              תקציב משתנה <Money v={totalBudget} /> · הוצא <Money v={lines.reduce((a, l) => a + l.spent, 0)} /> ב{monthName(month, false)}
            </>
          ) : (
            <span className="muted">אין תקציב. אפשר להתחיל מהצעה לפי ההיסטוריה שלך.</span>
          )}
        </p>
        <button
          className="btn accent"
          onClick={() => {
            setDraft(Object.keys(d.budgets).length ? d.budgets : sugg);
            setEditing(true);
          }}
        >
          <Pencil size={17} /> {lines.length ? "עריכה" : "בניית תקציב"}
        </button>
      </div>
      {lines.length > 0 && (
        <Bars
          rows={lines.map((l) => ({
            key: l.category,
            label: (
              <span className="row" style={{ gap: 8 }}>
                <CatIcon id={l.category} size={16} />
                {catLabel(l.category)}
              </span>
            ),
            value: l.spent,
            mark: l.limit,
            over: l.state === "over",
            soft: l.state === "ok" && l.ratio < 0.5,
            right: (
              <span>
                {ils(l.spent)} <span className="muted small">/ {ils(l.limit)}</span>
              </span>
            ),
          }))}
        />
      )}
      {lines.some((l) => l.state === "watch") && <p className="small muted" style={{ marginTop: 10 }}>„בדרך לחריגה” לפי הקצב עד היום.</p>}
      {s.count > 0 && !lines.length && Object.keys(sugg).length > 0 && (
        <div className="panel" style={{ marginTop: 16 }}>
          <h3>מה ההיסטוריה שלך אומרת</h3>
          <Bars rows={Object.entries(sugg).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, v]) => ({ key: c, label: catLabel(c), value: v, soft: true }))} />
        </div>
      )}
    </>
  );
}

// =====================================================================================

const GOAL_KINDS: Record<Goal["kind"], string> = { emergency: "כרית ביטחון", purchase: "קנייה", travel: "טיול", home: "דירה", freedom: "חופש כלכלי", portfolio: "תיק השקעות", other: "אחר" };

function Goals() {
  const d = useData();
  const [edit, setEdit] = useState<Goal | null>(null);
  const [add, setAdd] = useState<{ g: Goal; amount?: number } | null>(null);
  const now = currentMonth();
  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <button
          className="btn accent"
          onClick={() => setEdit({ id: uid("g"), name: "", target: 0, saved: 0, priority: 2, kind: "purchase", createdAt: Date.now() })}
        >
          <Plus size={18} /> יעד חדש
        </button>
      </div>
      {d.goals.length === 0 ? (
        <div className="empty">
          <h2>יעד אחד ברור שווה יותר מעשרה טיפים</h2>
          <p>כרית ביטחון, טיסה בקיץ, הון עצמי לדירה. היעד הופך „לא לקנות” ל„לקנות משהו אחר, חשוב יותר”.</p>
        </div>
      ) : (
        <div className="stack">
          {d.goals.map((g) => {
            const left = Math.max(0, g.target - g.saved);
            const months = g.deadline ? Math.max(1, monthDiff(now, g.deadline)) : null;
            const perMonth = months ? left / months : null;
            const share = g.target ? Math.min(1, g.saved / g.target) : 0;
            return (
              <div key={g.id} className="panel line">
                <div className="spread">
                  <div>
                    <b style={{ fontSize: 17 }}>{g.name}</b>
                    <div className="small muted">
                      {GOAL_KINDS[g.kind]}
                      {g.deadline ? ` · עד ${monthName(g.deadline)}` : ""}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn sm" onClick={() => setAdd({ g })}>
                      הפקדה
                    </button>
                    <button className="icon-btn" onClick={() => setEdit(g)} aria-label="עריכה">
                      <Pencil size={17} />
                    </button>
                  </div>
                </div>
                <div className="progress" style={{ margin: "12px 0 8px", height: 12 }}>
                  <i style={{ width: `${share * 100}%`, background: share >= 1 ? "var(--good)" : "var(--chart)" }} />
                </div>
                <div className="spread small">
                  <span>
                    <Money v={g.saved} /> מתוך <Money v={g.target} /> ({Math.round(share * 100)}%)
                  </span>
                  <span className="muted">{share >= 1 ? "הושג!" : perMonth ? <>צריך <Money v={perMonth} /> בחודש</> : <>חסר <Money v={left} /></>}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edit && (
        <Sheet title={d.goals.some((x) => x.id === edit.id) ? "עריכת יעד" : "יעד חדש"} onClose={() => setEdit(null)}>
          <GoalForm g={edit} onClose={() => setEdit(null)} />
        </Sheet>
      )}
      {add && (
        <Sheet title={`הפקדה ל${add.g.name}`} onClose={() => setAdd(null)}>
          <div className="stack">
            <NumInput id="goal-add" value={add.amount} onChange={(n) => setAdd({ ...add, amount: n })} placeholder="₪" />
            <button
              className="btn primary"
              onClick={() => {
                if (!add.amount) return;
                store.saveGoals(d.goals.map((x) => (x.id === add.g.id ? { ...x, saved: x.saved + add.amount! } : x)), "הפקדה ליעד");
                toast(`${ils(add.amount)} נוספו ל${add.g.name}`);
                setAdd(null);
              }}
            >
              הוסף
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function GoalForm({ g, onClose }: { g: Goal; onClose: () => void }) {
  const d = useData();
  const [v, setV] = useState(g);
  const up = (p: Partial<Goal>) => setV((x) => ({ ...x, ...p }));
  const exists = d.goals.some((x) => x.id === g.id);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.name || !v.target) return toast("צריך שם וסכום יעד");
        store.saveGoals(exists ? d.goals.map((x) => (x.id === v.id ? v : x)) : [...d.goals, v]);
        onClose();
      }}
    >
      <Field label="שם היעד">
        <input id="goal-name" className="input" value={v.name} onChange={(e) => up({ name: e.target.value })} placeholder="למשל: טיול ליפן" />
      </Field>
      <div className="grid-2">
        <Field label="סכום יעד">
          <NumInput id="goal-target" value={v.target} onChange={(n) => up({ target: n ?? 0 })} />
        </Field>
        <Field label="כבר נחסך">
          <NumInput id="goal-saved" value={v.saved} onChange={(n) => up({ saved: n ?? 0 })} />
        </Field>
      </div>
      <div className="grid-2">
        <Field label="עד מתי">
          <input id="goal-deadline" type="month" className="input" value={v.deadline ?? ""} onChange={(e) => up({ deadline: e.target.value || undefined })} />
        </Field>
        <Field label="סוג">
          <select id="goal-kind" className="select" value={v.kind} onChange={(e) => up({ kind: e.target.value as Goal["kind"] })}>
            {Object.entries(GOAL_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="row">
        {exists && (
          <button type="button" className="btn danger" onClick={() => (store.saveGoals(d.goals.filter((x) => x.id !== v.id), "מחיקת יעד"), onClose())}>
            מחק
          </button>
        )}
        <span className="grow" />
        <button className="btn primary">שמירה</button>
      </div>
    </form>
  );
}

// =====================================================================================

function Installments() {
  const d = useData();
  const plans = installmentPlans(d);
  const load = installmentLoad(plans, addMonths(currentMonth(), 1), 8);
  const total = plans.reduce((a, p) => a + p.remainingAmount, 0);
  if (!plans.length) {
    return (
      <div className="empty">
        <h2>אין עסקאות תשלומים פתוחות</h2>
        <p>כשמופיע בדף החיוב „תשלום 3 מתוך 12”, זה נכנס לכאן אוטומטית — כדי שתראה כמה מהחודשים הבאים כבר הוצאת.</p>
      </div>
    );
  }
  return (
    <div className="cols">
      <section>
        <div className="section-head">
          <h2>
            <Money v={total} /> כבר מחויבים
          </h2>
          <span className="small muted">{plans.length} עסקאות</span>
        </div>
        <div className="list">
          {plans.map((p, i) => (
            <div key={i} className="li" style={{ cursor: "default" }}>
              <span className="li-icon num" style={{ fontSize: 12 }}>
                {p.index}/{p.total}
              </span>
              <div>
                <div className="li-title">{p.merchant}</div>
                <div className="li-sub">
                  עוד {p.remaining} תשלומים · מסתיים ב{monthName(p.endMonth)}
                </div>
              </div>
              <div className="li-amt">
                <Money v={p.amount} />
                <div className="small muted">
                  נשאר <Money v={p.remainingAmount} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <div className="section-head">
          <h2>העומס בחודשים הבאים</h2>
        </div>
        <Bars rows={load.map((l) => ({ key: l.month, label: monthShort(l.month), value: l.amount }))} />
        <p className="small muted" style={{ marginTop: 10 }}>
          כסף שכבר יצא מהחודשים האלה עוד לפני שהגיעו. תשלומים הם הלוואה בתחפושת.
        </p>
      </section>
    </div>
  );
}
