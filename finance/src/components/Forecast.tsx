import { forecastMonth } from "../lib/analytics";
import type { AppData } from "../lib/types";
import { addMonths, currentMonth, ils, monthName } from "../lib/format";
import { Money } from "./ui";

/** Next month, before it starts: a waterfall from income to what is really free. */
export function ForecastCard({ d, month = addMonths(currentMonth(), 1), compact }: { d: AppData; month?: string; compact?: boolean }) {
  const f = forecastMonth(d, month);
  if (f.income <= 0) return null;
  const rows = [
    { label: "הכנסה צפויה", v: f.income, tone: "in" },
    { label: "הוצאות קבועות", v: -f.fixed, tone: "out" },
    { label: "תשלומים שכבר התחייבת", v: -f.installments, tone: "out" },
    { label: "יעד חיסכון", v: -f.savingsGoal, tone: "save" },
    { label: "הוצאות משתנות רגילות שלך", v: -f.variable, tone: "out" },
  ].filter((r) => Math.abs(r.v) >= 1);
  const max = f.income;
  return (
    <section className={compact ? "panel line" : ""}>
      <div className="spread" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>{monthName(month)} במספרים, מראש</h3>
        <span className={`small ${f.left < 0 ? "bad" : "good"}`}>
          {f.left >= 0 ? (
            <>
              מרווח: <Money v={f.left} />
            </>
          ) : (
            <>
              חסרים <Money v={-f.left} />
            </>
          )}
        </span>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        {rows.map((r) => (
          <div key={r.label} className="bar-row" style={{ gridTemplateColumns: "minmax(110px,12em) minmax(0,1fr) auto" }}>
            <span>{r.label}</span>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${(Math.abs(r.v) / max) * 100}%`,
                  background: r.tone === "in" ? "var(--chart)" : r.tone === "save" ? "var(--save)" : "var(--want)",
                }}
              />
            </div>
            <span className="money">{ils(r.v, { sign: r.v > 0 })}</span>
          </div>
        ))}
      </div>
      {!compact && f.fixedItems.length > 0 && (
        <p className="small muted" style={{ marginTop: 10 }}>
          קבועות שיירדו: {f.fixedItems.slice(0, 6).map((x) => `${x.name} ${ils(x.amount)}`).join(" · ")}
          {f.fixedItems.length > 6 ? " ועוד" : ""}
        </p>
      )}
      <p className="small muted" style={{ marginTop: 6 }}>
        המשתנות לפי ממוצע 3 החודשים האחרונים. {f.left < 0 ? "כדי לסגור את הפער: לקצץ במשתנות או להוריד קבועה." : "המרווח הוא מה שאפשר להקדיש ליעד או לחיסכון נוסף."}
      </p>
    </section>
  );
}
