import type { AppData } from "../lib/types";
import { monthSummary, spendValue } from "../lib/analytics";
import { catLabel } from "../lib/categories";
import { ils, monthShort, pct } from "../lib/format";
import { Bars } from "../charts/charts";

/** Where the money comes from, and what the payslips say. */
export function IncomeSection({ d, months }: { d: AppData; months: string[] }) {
  const rows = months.map((m) => ({ m, s: monthSummary(d, m) })).filter((x) => x.s.income > 0);
  const slips = months.map((m) => ({ m, p: d.months[m]?.payslip })).filter((x) => x.p && (x.p.gross || x.p.net));
  if (!rows.length && !slips.length) return null;
  const sources: Record<string, number> = {};
  for (const r of rows) for (const [c, v] of Object.entries(r.s.incomeBy)) sources[c] = (sources[c] ?? 0) + v;
  const last = slips[slips.length - 1]?.p;
  const checks: string[] = [];
  if (last?.gross) {
    const g = last.gross;
    if (last.pensionEmployee !== undefined && last.pensionEmployee / g < 0.055) checks.push(`הפרשת העובד לפנסיה נראית ${pct(last.pensionEmployee / g, 1)} מהברוטו — המינימום לרוב 6% מהשכר המבוטח. כדאי לוודא.`);
    if (last.pensionEmployer !== undefined && last.pensionEmployer / g < 0.06) checks.push(`הפרשת המעסיק לתגמולים נראית ${pct(last.pensionEmployer / g, 1)} — המינימום 6.5%.`);
    if (!last.hishtalmutEmployer) checks.push("אין הפרשת מעסיק לקרן השתלמות. זו הטבה ששווה עד 7.5% מהשכר — שווה לבקש במשא ומתן הבא.");
    if (last.incomeTax !== undefined) checks.push(`שיעור מס הכנסה אפקטיבי: ${pct(last.incomeTax / g, 1)} מהברוטו.`);
    if (last.creditPoints !== undefined && last.creditPoints <= 2.25) checks.push(`${last.creditPoints} נקודות זיכוי — זה הבסיס לתושב (לאישה 2.75). תואר, שחרור משירות, ילדים או יישוב מזכה מוסיפים נקודות (כל אחת ₪242 בחודש).`);
  }
  return (
    <section className="section">
      <div className="section-head">
        <h2>הכנסות ותלושים</h2>
        <span className="small muted">{rows.length} חודשים עם הכנסה</span>
      </div>
      <div className="cols even">
        <div>
          <Bars rows={rows.map((r) => ({ key: r.m, label: monthShort(r.m), value: r.s.income }))} />
          {Object.keys(sources).length > 1 && (
            <p className="small muted" style={{ marginTop: 10 }}>
              {Object.entries(sources)
                .sort((a, b) => b[1] - a[1])
                .map(([c, v]) => `${catLabel(c)} ${ils(v)}`)
                .join(" · ")}
            </p>
          )}
        </div>
        <div>
          {slips.length ? (
            <>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>חודש</th>
                      <th>ברוטו</th>
                      <th>נטו</th>
                      <th>מס</th>
                      <th>פנסיה</th>
                      <th>השתלמות</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slips.map(({ m, p }) => (
                      <tr key={m}>
                        <td>{monthShort(m)}</td>
                        <td className="money">{p!.gross ? ils(p!.gross) : "—"}</td>
                        <td className="money">{p!.net ? ils(p!.net) : "—"}</td>
                        <td className="money">{p!.incomeTax !== undefined ? ils(p!.incomeTax) : "—"}</td>
                        <td className="money">{ils((p!.pensionEmployee ?? 0) + (p!.pensionEmployer ?? 0) + (p!.severance ?? 0))}</td>
                        <td className="money">{ils((p!.hishtalmutEmployee ?? 0) + (p!.hishtalmutEmployer ?? 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(checks.length > 0 || (last?.notes?.length ?? 0) > 0) && (
                <ul style={{ margin: "12px 0 0", paddingInlineStart: 18, display: "grid", gap: 6, fontSize: 14.5 }}>
                  {[...checks, ...(last?.notes ?? [])].map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="muted small">העלה צילום של תלוש השכר בדף ההוספה — תקבל כאן מעקב ברוטו/נטו, הפרשות פנסיה והשתלמות, ובדיקת נקודות זיכוי.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Trips, events and projects: what each one really cost. */
export function TagsSection({ d }: { d: AppData }) {
  const groups = new Map<string, { total: number; count: number; from: string; to: string }>();
  for (const m of Object.values(d.months))
    for (const t of m.txns) {
      if (!t.tags?.length || (t.kind !== "expense" && t.kind !== "refund")) continue;
      for (const tg of t.tags) {
        const g = groups.get(tg) ?? { total: 0, count: 0, from: t.date, to: t.date };
        g.total += spendValue(t);
        g.count++;
        if (t.date < g.from) g.from = t.date;
        if (t.date > g.to) g.to = t.date;
        groups.set(tg, g);
      }
    }
  if (!groups.size) return null;
  const rows = [...groups.entries()].sort((a, b) => b[1].total - a[1].total);
  return (
    <section className="section">
      <div className="section-head">
        <h2>טיולים, אירועים ופרויקטים</h2>
        <span className="small muted">לפי תגיות</span>
      </div>
      <div className="list">
        {rows.map(([tg, g]) => (
          <div key={tg} className="li" style={{ cursor: "default", gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <div>
              <div className="li-title">#{tg}</div>
              <div className="li-sub">
                {g.count} תנועות · {g.from.split("-").reverse().slice(0, 2).join(".")}–{g.to.split("-").reverse().slice(0, 2).join(".")}
              </div>
            </div>
            <div className="li-amt money">{ils(g.total)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
