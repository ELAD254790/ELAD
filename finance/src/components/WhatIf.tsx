import { useMemo, useState } from "react";
import { useData } from "../lib/store";
import { baseline, futureValue, hourlyRate } from "../lib/analytics";
import { currentMonth, ils, monthDiff } from "../lib/format";
import { CAT, catLabel } from "../lib/categories";
import { CatIcon, Money } from "./ui";

/** Drag a slider per category and see what the change is worth over time. */
export function WhatIf() {
  const d = useData();
  const base = useMemo(() => baseline(d, currentMonth(), 3), [d]);
  const cats = useMemo(
    () =>
      Object.entries(base.byCategory)
        .filter(([c, v]) => v >= 80 && CAT[c]?.kind === "expense" && c !== "housing" && c !== "taxes" && c !== "debt")
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
    [base],
  );
  const [cut, setCut] = useState<Record<string, number>>({});
  const [rate, setRate] = useState(5);
  const monthly = cats.reduce((a, [c, v]) => a + (v * (cut[c] ?? 0)) / 100, 0);
  const yearly = monthly * 12;
  const in10 = futureValue(0, monthly, rate / 100, 10);
  const in20 = futureValue(0, monthly, rate / 100, 20);
  const hourly = hourlyRate(d);
  const goal = d.goals.find((g) => g.saved < g.target);
  const goalLeft = goal ? goal.target - goal.saved : 0;
  const baseSave = Math.max(0, base.income - base.spend);
  const monthsNow = goal && baseSave > 0 ? goalLeft / baseSave : null;
  const monthsNew = goal && baseSave + monthly > 0 ? goalLeft / (baseSave + monthly) : null;
  const deadlineMonths = goal?.deadline ? monthDiff(currentMonth(), goal.deadline) : null;

  if (!cats.length) {
    return (
      <div className="empty">
        <h2>צריך קודם קצת היסטוריה</h2>
        <p>אחרי חודש-חודשיים של תנועות אפשר יהיה לשחק כאן עם קיצוצים ולראות כמה כל אחד שווה.</p>
      </div>
    );
  }

  return (
    <div className="cols">
      <section>
        <div className="section-head">
          <h2>מה אם הייתי מוריד…</h2>
          <button className="btn ghost sm" onClick={() => setCut({})}>
            איפוס
          </button>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          {cats.map(([c, v]) => {
            const pct = cut[c] ?? 0;
            return (
              <div key={c}>
                <div className="spread small" style={{ marginBottom: 4 }}>
                  <span className="row" style={{ gap: 8 }}>
                    <CatIcon id={c} size={16} />
                    <b>{catLabel(c)}</b>
                    <span className="muted">
                      <Money v={v} /> בחודש
                    </span>
                  </span>
                  <span className={pct ? "good" : "muted"}>
                    {pct ? (
                      <>
                        −{pct}% = <Money v={(v * pct) / 100} />
                      </>
                    ) : (
                      "בלי שינוי"
                    )}
                  </span>
                </div>
                <input
                  id={`wi-${c}`}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  aria-label={`קיצוץ ב${catLabel(c)}`}
                  onChange={(e) => setCut((x) => ({ ...x, [c]: Number(e.target.value) }))}
                  style={{ width: "100%" }}
                />
              </div>
            );
          })}
        </div>
      </section>
      <aside className="stack">
        <div className="hero-figure" style={{ minHeight: 0 }}>
          <span className="label">חוזר אליך</span>
          <div className="big money" style={{ fontSize: "clamp(44px,6vw,64px)" }}>
            {ils(monthly)}
          </div>
          <span className="label">
            בחודש · <span className="money">{ils(yearly)}</span> בשנה
            {hourly > 0 && monthly > 0 && <> · {Math.round(yearly / hourly)} שעות עבודה בשנה</>}
          </span>
        </div>
        <div className="panel">
          <div className="spread">
            <span>אם מושקע, בעוד 10 שנים</span>
            <b className="money">{ils(in10)}</b>
          </div>
          <div className="spread" style={{ marginTop: 6 }}>
            <span>בעוד 20 שנים</span>
            <b className="money">{ils(in20)}</b>
          </div>
          <label className="field" style={{ marginTop: 12 }}>
            <span>תשואה ריאלית: {rate}%</span>
            <input id="wi-rate" type="range" min={1} max={9} step={0.5} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
          </label>
        </div>
        {goal && monthsNow !== null && monthsNew !== null && monthly > 0 && (
          <div className="panel line">
            <b>{goal.name}</b>
            <p className="small" style={{ marginTop: 6 }}>
              בקצב החיסכון של היום: עוד כ-{Math.ceil(monthsNow)} חודשים. עם השינוי: כ-{Math.ceil(monthsNew)} חודשים —{" "}
              <b className="good">{(() => {
                const m = Math.max(0, Math.round(monthsNow - monthsNew));
                return m === 0 ? "כמעט באותו זמן" : m === 1 ? "חודש אחד מוקדם יותר" : `${m} חודשים מוקדם יותר`;
              })()}</b>.
              {deadlineMonths !== null && (monthsNew <= deadlineMonths ? " בזמן ליעד שהצבת." : " עדיין אחרי היעד שהצבת.")}
            </p>
          </div>
        )}
        <p className="small muted">לפי ממוצע 3 החודשים האחרונים. דיור, מיסים והחזרי חובות לא נכללים — אותם משנים במשא ומתן, לא בסליידר.</p>
      </aside>
    </div>
  );
}
