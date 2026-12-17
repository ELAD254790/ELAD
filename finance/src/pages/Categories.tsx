import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { store, useData } from "../lib/store";
import { go, setIntent, takeIntent } from "../lib/services";
import { allTxns, monthSummary, monthsWithData, spendValue } from "../lib/analytics";
import { CAT, CATEGORIES, catColor, catLabel, normalizeMerchant } from "../lib/categories";
import { addMonths, currentMonth, ils, monthShort, pct } from "../lib/format";
import { critique, TIER_INFO } from "../lib/critique";
import { searchCategories } from "../components/CategoryPicker";
import { CatBadge, Money, NumInput, toast } from "../components/ui";
import { Bars, SparkArea } from "../charts/charts";
import { merchantHit, merchantIndex } from "../lib/memory";
import { TxnRow } from "../components/TxnRow";

export default function Categories() {
  const d = useData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const i = takeIntent();
    if (i?.type === "category") setOpen(i.id);
  }, []);
  const cur = currentMonth();
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonths(cur, -(5 - i))), [cur]);
  const stats = useMemo(() => {
    const sums = months.map((m) => monthSummary(d, m));
    const withData = sums.filter((s) => s.count > 0).length || 1;
    const out: Record<string, { now: number; avg: number; vals: number[] }> = {};
    for (const c of CATEGORIES.filter((x) => x.kind === "expense")) {
      const vals = sums.map((s) => Math.max(0, s.byCategory[c.id] ?? 0));
      out[c.id] = { now: vals[vals.length - 1], avg: vals.reduce((a, v) => a + v, 0) / withData, vals };
    }
    return out;
  }, [d, months]);
  const merchants = useMemo(() => merchantIndex(d, allTxns(d)), [d]);
  const list = useMemo(() => {
    const found = searchCategories(q, CATEGORIES.filter((c) => c.kind === "expense"), merchants);
    return found.sort((a, b) => (q ? 0 : stats[b.id].avg - stats[a.id].avg));
  }, [q, stats, merchants]);

  if (open) return <CategoryDetail id={open} onBack={() => setOpen(null)} />;

  const active = list.filter((c) => stats[c.id].avg > 0 || q);
  const idle = list.filter((c) => !(stats[c.id].avg > 0 || q));
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>קטגוריות</h1>
          <p>חפש קטגוריה לפי שם, לפי מה שנכנס בה, או לפי בית עסק — ולחץ כדי לראות הכל עליה.</p>
        </div>
      </div>
      <div style={{ position: "relative", marginBottom: 18 }}>
        <Search size={19} style={{ position: "absolute", insetInlineStart: 18, top: 16, color: "var(--muted)" }} />
        <input
          id="cats-q"
          className="input"
          style={{ paddingInlineStart: 48, borderRadius: 999, minHeight: 52, boxShadow: "var(--shadow)" }}
          placeholder="חיפוש: אוכל, דלק, נטפליקס, ארנונה, מתנות…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div className="cat-grid">
        {active.map((c) => {
          const st = stats[c.id];
          const budget = d.budgets[c.id];
          const hit = q ? merchantHit(q, merchants[c.id]) : null;
          // last complete month against the months before it (the current month is still partial)
          const before = st.vals.slice(0, -2).filter((v) => v > 0);
          const beforeAvg = before.length >= 2 ? before.reduce((a, v) => a + v, 0) / before.length : 0;
          const trend = beforeAvg > 0 ? st.vals[st.vals.length - 2] / beforeAvg - 1 : null;
          return (
            <button key={c.id} className="cat-tile" style={{ ["--c" as string]: catColor(c.id) }} onClick={() => setOpen(c.id)}>
              <div className="row" style={{ gap: 10 }}>
                <CatBadge id={c.id} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{c.label}</b>
                  <div className="small muted ellipsis">{hit ? <>נמצא דרך <b style={{ color: "var(--ink)" }}>{hit}</b></> : c.hint}</div>
                </div>
                {trend !== null && Math.abs(trend) >= 0.1 && (
                  <span className={`trend-chip ${trend > 0 ? "up" : "down"}`} title="החודש שעבר מול החודשים שלפניו">
                    {trend > 0 ? "▲" : "▼"} {pct(Math.abs(trend))}
                  </span>
                )}
              </div>
              <div className="spread" style={{ alignItems: "baseline" }}>
                <span className="amt money">{ils(st.now)}</span>
                <span className="small muted">ממוצע {ils(st.avg)}</span>
              </div>
              <div className="tile-spark">
                <SparkArea values={st.vals} color={catColor(c.id)} />
              </div>
              {budget ? (
                <div className="progress">
                  <i style={{ width: `${Math.min(100, (st.now / budget) * 100)}%`, background: st.now > budget ? "var(--bad)" : catColor(c.id) }} />
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
      {idle.length > 0 && (
        <>
          <h3 style={{ margin: "26px 0 10px" }} className="muted">
            עוד בלי הוצאות
          </h3>
          <div className="row wrap" style={{ gap: 8 }}>
            {idle.map((c) => (
              <button key={c.id} className="chip" onClick={() => setOpen(c.id)}>
                <CatBadge id={c.id} small /> {c.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CategoryDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const d = useData();
  const cur = currentMonth();
  const months = Array.from({ length: 12 }, (_, i) => addMonths(cur, -(11 - i)));
  const vals = months.map((m) => Math.max(0, monthSummary(d, m).byCategory[id] ?? 0));
  const have = monthsWithData(d).filter((m) => months.includes(m)).length || 1;
  const total = vals.reduce((a, v) => a + v, 0);
  const avg = total / have;
  const txns = allTxns(d).filter((t) => t.category === id);
  const merchants = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    for (const t of txns) {
      if (t.date.slice(0, 7) < months[0]) continue;
      const k = normalizeMerchant(t.merchant);
      const e = map.get(k) ?? { name: t.merchant, total: 0, count: 0 };
      e.total += spendValue(t);
      e.count++;
      map.set(k, e);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 8);
  }, [txns, months]);
  const crit = useMemo(() => critique(d).items.find((x) => x.category === id), [d, id]);
  const [budget, setBudget] = useState<number | undefined>(d.budgets[id]);
  const income = monthSummary(d, cur).income || d.profile?.expectedNetIncome || 0;
  return (
    <div className="page">
      <button className="btn ghost sm" onClick={onBack} style={{ marginBottom: 10 }}>
        <ArrowRight size={16} /> כל הקטגוריות
      </button>
      <div className="page-head">
        <div className="row" style={{ gap: 14 }}>
          <CatBadge id={id} />
          <div>
            <h1>{catLabel(id)}</h1>
            <p>{CAT[id]?.hint}</p>
          </div>
        </div>
        <button
          className="btn"
          onClick={() => {
            setIntent({ type: "filter", category: id });
            go("activity");
          }}
        >
          כל התנועות
        </button>
      </div>
      <div className="stats" style={{ marginBottom: 18 }}>
        <div className="stat">
          <div className="stat-label">החודש</div>
          <div className="stat-value money">{ils(vals[vals.length - 1])}</div>
        </div>
        <div className="stat">
          <div className="stat-label">ממוצע לחודש</div>
          <div className="stat-value money">{ils(avg)}</div>
          {income > 0 && <div className="stat-delta muted">{pct(avg / income, 1)} מההכנסה</div>}
        </div>
        <div className="stat">
          <div className="stat-label">12 חודשים</div>
          <div className="stat-value money">{ils(total)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">תנועות</div>
          <div className="stat-value num">{txns.length}</div>
          {txns.length > 0 && <div className="stat-delta muted">ממוצע {ils(txns.reduce((a, t) => a + t.amount, 0) / txns.length)}</div>}
        </div>
      </div>
      <div className="cols">
        <section className="card-section">
          <div className="section-head">
            <h2>12 החודשים האחרונים</h2>
          </div>
          <Bars rows={months.map((m, i) => ({ key: m, label: monthShort(m), value: vals[i], color: catColor(id), mark: d.budgets[id] }))} />
          {merchants.length > 0 && (
            <>
              <h3 style={{ margin: "22px 0 10px" }}>איפה</h3>
              <Bars rows={merchants.map((m) => ({ key: m.name, label: m.name, value: m.total, color: catColor(id), right: <span>{ils(m.total)} <span className="small muted">×{m.count}</span></span> }))} />
            </>
          )}
        </section>
        <aside className="stack">
          {crit && (
            <div className="card-section">
              <span className={`vchip v-${crit.tier}`}>{TIER_INFO[crit.tier].label}</span>
              <h3 style={{ margin: "10px 0 8px" }}>{crit.headline}</h3>
              <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 4, fontSize: 14.5 }}>
                {crit.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              {crit.tips.length > 0 && (
                <>
                  <b style={{ display: "block", margin: "12px 0 4px" }}>מה לעשות</b>
                  <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 4, fontSize: 14.5 }}>
                    {crit.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <div className="card-section">
            <h3>תקציב חודשי</h3>
            <div className="row">
              <NumInput id="cat-budget" value={budget} onChange={setBudget} placeholder={avg ? `ממוצע ${Math.round(avg)}` : "₪"} />
              <button
                className="btn primary"
                onClick={() => {
                  const next = { ...d.budgets };
                  if (budget && budget > 0) next[id] = budget;
                  else delete next[id];
                  store.saveBudgets(next);
                  toast(budget ? `תקציב ${catLabel(id)}: ${ils(budget)}` : "התקציב הוסר");
                }}
              >
                שמירה
              </button>
            </div>
          </div>
        </aside>
      </div>
      {txns.length > 0 && (
        <section className="section card-section">
          <div className="section-head">
            <h2>תנועות אחרונות</h2>
            <span className="small muted">
              <Money v={txns.slice(0, 12).reduce((a, t) => a + spendValue(t), 0)} />
            </span>
          </div>
          <div className="list">
            {txns.slice(0, 12).map((t) => (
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
        </section>
      )}
    </div>
  );
}
