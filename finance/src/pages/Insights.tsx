import { useMemo, useState } from "react";
import { useData } from "../lib/store";
import { go, setIntent, useMonth } from "../lib/services";
import { gradeFor, healthScore, monthSummary, monthsWithData, weekdaySpend, monthTxns, allTxns, hourlyRate } from "../lib/analytics";
import { addMonths, currentMonth, HE_DAYS, ils, ilsShort, monthName, monthShort, pct } from "../lib/format";
import { catLabel, normalizeMerchant } from "../lib/categories";
import { Bars, Heatmap, MonthColumns, Ring, Spark } from "../charts/charts";
import { CatIcon, Seg } from "../components/ui";
import { MonthNav } from "../components/MonthNav";
import { IncomeSection, TagsSection } from "../components/IncomeSection";
import { Achievements } from "../components/Fun";
import { TimeMetrics } from "../components/Meters";

export default function Insights() {
  const d = useData();
  const [month, setMonth] = useMonth();
  const [span, setSpan] = useState<"6" | "12">("6");
  const n = Number(span);
  const months = useMemo(() => Array.from({ length: n }, (_, i) => addMonths(month, -(n - 1 - i))), [month, n]);
  const sums = useMemo(() => months.map((m) => ({ m, s: monthSummary(d, m) })), [d, months]);
  const withData = sums.filter((x) => x.s.count > 0);
  const health = useMemo(() => healthScore(d, month), [d, month]);
  const s = monthSummary(d, month);
  const hourly = hourlyRate(d);

  const catTrends = useMemo(() => {
    const cats = new Set<string>();
    for (const x of sums) Object.keys(x.s.byCategory).forEach((c) => cats.add(c));
    return [...cats]
      .map((c) => {
        const vals = sums.filter((x) => x.s.count > 0).map((x) => Math.max(0, x.s.byCategory[c] ?? 0));
        const active = withData.length || 1;
        const avg = vals.reduce((a, v) => a + v, 0) / active;
        return { c, vals, avg, now: s.byCategory[c] ?? 0, total: vals.reduce((a, v) => a + v, 0) };
      })
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [sums, s, withData.length]);

  const merchants = useMemo(() => {
    const first = months[0];
    const map = new Map<string, { name: string; total: number; count: number; cat: string }>();
    for (const t of allTxns(d)) {
      const m = t.date.slice(0, 7);
      if (m < first || m > month || t.kind !== "expense") continue;
      const k = normalizeMerchant(t.merchant);
      const e = map.get(k) ?? { name: t.merchant, total: 0, count: 0, cat: t.category };
      e.total += t.amount;
      e.count++;
      map.set(k, e);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 12);
  }, [d, months, month]);

  const week = weekdaySpend(monthTxns(d, month));
  const weekAll = weekdaySpend(allTxns(d).filter((t) => t.date.slice(0, 7) >= months[0] && t.date.slice(0, 7) <= month));
  const weekendShare = weekAll.reduce((a, v) => a + v, 0) > 0 ? (weekAll[5] + weekAll[6]) / weekAll.reduce((a, v) => a + v, 0) : 0;

  const avgSpend = withData.length ? withData.reduce((a, x) => a + x.s.spend, 0) / withData.length : 0;
  const avgIncome = withData.length ? withData.reduce((a, x) => a + x.s.income, 0) / withData.length : 0;
  const totalInvest = withData.reduce((a, x) => a + x.s.invest, 0);

  if (!monthsWithData(d).length) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>ניתוח</h1>
        </div>
        <div className="empty">
          <h2>אין עדיין מה לנתח</h2>
          <p>אחרי חודש אחד של נתונים יופיעו כאן מגמות, הרגלים לפי ימים, בתי העסק שהכי עולים לך וציון בריאות פיננסית.</p>
          <a className="btn accent" href="#add">
            הוסף צילומי מסך
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            {avgIncome > 0
              ? `בממוצע נשארים לך ${ils(avgIncome - avgSpend)} בחודש`
              : `הוצאה ממוצעת: ${ils(avgSpend)} בחודש`}
          </h1>
          <p>
            {withData.length} חודשים עם נתונים · הוצאה ממוצעת {ils(avgSpend)} · הושקעו {ils(totalInvest)}
          </p>
        </div>
        <div className="row wrap">
          <Seg value={span} onChange={setSpan} options={[{ v: "6", l: "6 חודשים" }, { v: "12", l: "שנה" }]} label="טווח" />
          <MonthNav />
        </div>
      </div>

      <section style={{ marginBottom: 26 }}>
        <div className="section-head">
          <h2>מדדים לאורך זמן</h2>
          <span className="small muted">{span === "12" ? "12 חודשים אחרונים" : "6 חודשים אחרונים"}</span>
        </div>
        <TimeMetrics d={d} months={Number(span)} />
      </section>

      <div className="cols">
        <section>
          <div className="section-head">
            <h2>הכנסה מול לאן הלך הכסף</h2>
            <span className="small muted">לחץ על חודש כדי לבחור אותו</span>
          </div>
          <MonthColumns
            data={sums.map((x) => ({ month: x.m, need: x.s.byNecessity.need, want: x.s.byNecessity.want, save: x.s.invest, income: x.s.income }))}
            onPick={setMonth}
            active={month}
          />
          <div className="legend">
            <span>
              <i className="swatch" style={{ background: "var(--need)" }} /> צרכים
            </span>
            <span>
              <i className="swatch" style={{ background: "var(--want)" }} /> רצונות
            </span>
            <span>
              <i className="swatch" style={{ background: "var(--save)" }} /> חיסכון והשקעה
            </span>
            <span>
              <i className="swatch" style={{ background: "var(--ink)", height: 3 }} /> הכנסה
            </span>
          </div>
          <div className="scroll" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>חודש</th>
                  <th>הכנסה</th>
                  <th>הוצאה</th>
                  <th>השקעה</th>
                  <th>שיעור חיסכון</th>
                </tr>
              </thead>
              <tbody>
                {[...sums].reverse().map(({ m, s: x }) =>
                  x.count ? (
                    <tr key={m} style={m === month ? { background: "var(--plane-2)" } : undefined}>
                      <td>{monthShort(m)} {m.slice(2, 4)}</td>
                      <td className="money">{ils(x.income)}</td>
                      <td className="money">{ils(x.spend)}</td>
                      <td className="money">{ils(x.invest)}</td>
                      <td className={`num ${x.income ? (x.savingsRate >= (d.profile?.savingsTarget ?? 15) / 100 ? "good" : x.savingsRate < 0 ? "bad" : "") : "muted"}`}>
                        {x.income ? pct(x.savingsRate) : "—"}
                      </td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <div className="section-head">
            <h2>בריאות פיננסית</h2>
            <span className="small muted">{monthName(month)}</span>
          </div>
          <div className="row" style={{ gap: 18, marginBottom: 14 }}>
            <Ring value={health.score} sub={gradeFor(health.score)} />
            <p className="small" style={{ color: "var(--ink-2)" }}>
              ציון משוקלל של חיסכון, כרית ביטחון, קבועות, חובות, השקעה ומעקב. הוא מבוסס רק על מה שהזנת — חשבונות ויעדים מחדדים אותו.
            </p>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            {health.parts.map((p) => (
              <div key={p.key}>
                <div className="spread small">
                  <b>{p.label}</b>
                  <span className="muted">{p.value}</span>
                </div>
                <div className="progress" style={{ margin: "6px 0" }}>
                  <i style={{ width: `${p.score}%`, background: p.score < 40 ? "var(--bad)" : p.score < 70 ? "var(--want)" : "var(--chart)" }} />
                </div>
                <p className="small muted">{p.tip}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <IncomeSection d={d} months={months} />
      <TagsSection d={d} />

      <section className="section">
        <div className="section-head">
          <h2>קטגוריות לאורך זמן</h2>
          <span className="small muted">{monthName(months[0], false)}–{monthName(month, false)}</span>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>קטגוריה</th>
                <th>מגמה</th>
                <th>ממוצע</th>
                <th>{monthName(month, false)}</th>
                <th>בשנה</th>
                {hourly > 0 && <th>שעות עבודה בחודש</th>}
              </tr>
            </thead>
            <tbody>
              {catTrends.map((x) => (
                <tr
                  key={x.c}
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setIntent({ type: "filter", category: x.c });
                    go("activity");
                  }}
                >
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <CatIcon id={x.c} size={16} />
                      {catLabel(x.c)}
                    </span>
                  </td>
                  <td>
                    <Spark values={x.vals} />
                  </td>
                  <td className="money">{ils(x.avg)}</td>
                  <td className={`money ${x.now > x.avg * 1.25 && x.now - x.avg > 100 ? "bad" : ""}`}>{ils(x.now)}</td>
                  <td className="money muted">{ilsShort(x.avg * 12)}</td>
                  {hourly > 0 && <td className="num muted">{(x.avg / hourly).toFixed(0)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="cols even section">
        <section>
          <div className="section-head">
            <h2>איפה הכסף הכי הרבה</h2>
            <span className="small muted">{n} חודשים</span>
          </div>
          <Bars
            rows={merchants.map((m) => ({
              key: m.name,
              label: (
                <span className="row" style={{ gap: 8 }}>
                  <CatIcon id={m.cat} size={15} />
                  {m.name}
                </span>
              ),
              value: m.total,
              right: (
                <span>
                  {ilsShort(m.total)} <span className="muted small">×{m.count}</span>
                </span>
              ),
            }))}
          />
        </section>
        <section>
          <div className="section-head">
            <h2>לפי ימים בשבוע</h2>
            <span className="small muted">סוף שבוע: {pct(weekendShare)} מההוצאות המשתנות</span>
          </div>
          <Bars rows={HE_DAYS.map((name, i) => ({ key: name, label: `יום ${name}`, value: weekAll[i], soft: i < 5, right: ilsShort(weekAll[i]) }))} />
          <h3 style={{ margin: "22px 0 10px" }}>כל יום ב{monthName(month, false)}</h3>
          <Heatmap
            month={month}
            daily={s.daily}
            onDay={(date) => {
              setIntent({ type: "filter", date });
              go("activity");
            }}
          />
          {week.some((v) => v > 0) && <p className="small muted" style={{ marginTop: 8 }}>כהה יותר = יום יקר יותר. לחץ על יום לפירוט.</p>}
        </section>
      </div>
      <Achievements d={d} />
      {month !== currentMonth() && <p className="small muted section">מוצג: {monthName(month)}</p>}
    </div>
  );
}
