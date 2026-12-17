import { useEffect, useMemo, useRef, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { AppData } from "../lib/types";
import { gradeFor, indexSeries, monthSummary, overUnder, statusOf } from "../lib/analytics";
import { addMonths, currentMonth, ils, monthName, monthShort } from "../lib/format";
import { Gauge, OverUnder, TrendLine } from "../charts/charts";

/** Counts a number up from where it was — makes the big figures feel alive. */
export function useCountUp(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - (1 - k) ** 3;
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

const STATUS_TEXT = {
  ok: { pill: "בסדר", tone: "ok" },
  edge: { pill: "על הגבול", tone: "edge" },
  over: { pill: "חורג", tone: "over" },
} as const;

/** "Am I fine or overspending?" — one gauge and one sentence. */
export function StatusCard({ d, month }: { d: AppData; month: string }) {
  const ou = overUnder(d, month);
  if (!ou) {
    return (
      <div className="gauge-card">
        <Gauge value={0} size={132} />
        <div>
          <h3>מד החריגה</h3>
          <p>כשתהיה הכנסה והוצאות לחודש, כאן תראה אם אתה בתוך התוכנית או חורג ממנה — ובכמה.</p>
        </div>
      </div>
    );
  }
  const level = statusOf(ou.ratio);
  const st = STATUS_TEXT[level];
  const p = Math.round(Math.abs(ou.ratio) * 100);
  const text =
    level === "ok"
      ? `${ou.partial ? "הקצב שלך" : "הוצאת"} ${p}% מתחת לתוכנית${ou.amount ? ` — ${ils(Math.abs(ou.amount))} ${ou.partial ? "פחות מהצפוי עד היום" : "שנשארו לך"}` : ""}.`
      : level === "edge"
        ? `בדיוק על הקו${ou.ratio > 0 ? ` (${p}% מעל)` : ""}. עוד כמה הוצאות לא מתוכננות וזה הופך לחריגה.`
        : `${ou.partial ? "בקצב הנוכחי אתה" : "הוצאת"} ${p}% מעל התוכנית — ${ils(Math.abs(ou.amount))} ${ou.partial ? "יותר מהצפוי עד היום" : "יותר מהמתוכנן"}.`;
  return (
    <div className="gauge-card">
      <Gauge value={ou.ratio} size={132} />
      <div>
        <span className={`status-pill ${st.tone}`}>{st.pill}</span>
        <h3>{ou.partial ? `${monthName(month, false)} עד היום` : monthName(month)}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

/** The Matzpen index: the health score month by month. */
export function IndexCard({ d, months = 6 }: { d: AppData; months?: number }) {
  const cur = currentMonth();
  const list = useMemo(() => Array.from({ length: months }, (_, i) => addMonths(cur, -(months - 1 - i))), [cur, months]);
  const series = useMemo(() => indexSeries(d, list), [d, list]);
  const have = series.filter((x) => x.score !== null);
  const now = have[have.length - 1]?.score ?? null;
  const before = have.length > 1 ? have[have.length - 2].score : null;
  const shown = useCountUp(now ?? 0);
  return (
    <div className="gauge-card" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
      <div className="spread">
        <div>
          <h3 style={{ margin: 0 }}>מדד מצפן</h3>
          <p className="small muted">ציון הבריאות הפיננסית שלך, חודש אחרי חודש</p>
        </div>
        <div style={{ textAlign: "end" }}>
          <b className="num" style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.03em" }}>
            {now === null ? "—" : Math.round(shown)}
          </b>
          {now !== null && <span className="muted small"> · {gradeFor(now)}</span>}
          {now !== null && before !== null && now !== before && (
            <div className={`small ${now > before ? "good" : "bad"}`} style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "flex-end" }}>
              {now > before ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
              {now > before ? "+" : "−"}
              {Math.abs(now - before)} מהחודש הקודם
            </div>
          )}
        </div>
      </div>
      {have.length > 1 ? (
        <TrendLine points={series.map((x) => ({ label: monthShort(x.month), value: x.score }))} height={110} />
      ) : (
        <p className="small muted">אחרי חודשיים של נתונים יופיע כאן הגרף.</p>
      )}
    </div>
  );
}

/** Over/under plan for each of the last months. */
export function OverUnderCard({ d, months = 6 }: { d: AppData; months?: number }) {
  const cur = currentMonth();
  const list = Array.from({ length: months }, (_, i) => addMonths(cur, -(months - 1 - i)));
  const pts = list.map((m) => {
    const ou = overUnder(d, m);
    return { label: monthShort(m), value: ou ? ou.ratio : null, amount: ou?.amount };
  });
  const have = pts.filter((p) => p.value !== null);
  const overs = have.filter((p) => (p.value ?? 0) > 0.08).length;
  return (
    <div>
      <OverUnder points={pts} />
      <p className="small muted" style={{ marginTop: 6 }}>
        ירוק = הוצאת פחות מהתוכנית (הכנסה פחות יעד החיסכון). אדום = חרגת. {have.length ? `חרגת ב-${overs} מתוך ${have.length} חודשים.` : ""}
      </p>
    </div>
  );
}

/** Four metrics over time, side by side: the index, over/under plan, savings rate and spending. */
export function TimeMetrics({ d, months = 6 }: { d: AppData; months?: number }) {
  const cur = currentMonth();
  const list = useMemo(() => Array.from({ length: months }, (_, i) => addMonths(cur, -(months - 1 - i))), [cur, months]);
  const sums = useMemo(() => list.map((m) => ({ m, s: monthSummary(d, m) })), [d, list]);
  const target = (d.profile?.savingsTarget ?? 15) / 100;
  const rate = sums.map(({ m, s }) => ({ label: monthShort(m), value: s.income > 0 && (m !== cur || s.count > 0) ? s.savingsRate * 100 : null }));
  const rateVals = rate.filter((p) => p.value !== null).map((p) => p.value!);
  const spend = sums.map(({ m, s }) => ({ label: monthShort(m), value: s.count ? s.spend : null }));
  const spendVals = spend.filter((p) => p.value !== null).map((p) => p.value!);
  const spendMax = Math.max(1000, ...spendVals) * 1.15;
  const done = sums.filter(({ m, s }) => m !== cur && s.count > 0);
  const avgRate = done.filter((x) => x.s.income > 0).reduce((a, x, _, arr) => a + x.s.savingsRate / arr.length, 0);
  const lastTwo = done.slice(-2).map((x) => x.s.spend);
  const spendDelta = lastTwo.length === 2 && lastTwo[0] > 0 ? lastTwo[1] / lastTwo[0] - 1 : null;
  return (
    <div className="metrics-grid">
      <IndexCard d={d} months={months} />
      <div className="gauge-card metric">
        <div>
          <h3>מעל או מתחת לתוכנית</h3>
          <p className="small muted">כל חודש: כמה הוצאת לעומת מה שהתוכנית מרשה</p>
        </div>
        <OverUnderCard d={d} months={months} />
      </div>
      <div className="gauge-card metric">
        <div className="spread">
          <div>
            <h3>שיעור חיסכון</h3>
            <p className="small muted">כמה מההכנסה נשאר אצלך</p>
          </div>
          <b className="num metric-big">{done.length ? `${Math.round(avgRate * 100)}%` : "—"}</b>
        </div>
        {rateVals.length > 1 ? (
          <TrendLine
            points={rate}
            height={130}
            min={Math.min(0, Math.floor(Math.min(...rateVals) / 10) * 10)}
            max={Math.max(target * 100 + 10, Math.ceil(Math.max(...rateVals) / 10) * 10)}
            fmt={(v) => `${Math.round(v)}%`}
            goal={{ value: target * 100, label: `יעד ${Math.round(target * 100)}%` }}
            color="var(--save)"
          />
        ) : (
          <p className="small muted">יופיע אחרי חודשיים עם הכנסה.</p>
        )}
      </div>
      <div className="gauge-card metric">
        <div className="spread">
          <div>
            <h3>הוצאה חודשית</h3>
            <p className="small muted">{spendDelta === null ? "המגמה לאורך החודשים" : spendDelta > 0 ? `עלתה ${Math.round(spendDelta * 100)}% בחודש האחרון` : `ירדה ${Math.round(-spendDelta * 100)}% בחודש האחרון`}</p>
          </div>
          {spendDelta !== null && Math.abs(spendDelta) >= 0.02 && <span className={`trend-chip ${spendDelta > 0 ? "up" : "down"}`}>{spendDelta > 0 ? "▲" : "▼"} {Math.round(Math.abs(spendDelta) * 100)}%</span>}
        </div>
        {spendVals.length > 1 ? (
          <TrendLine points={spend} height={130} max={spendMax} fmt={(v) => ils(v)} color="var(--want)" />
        ) : (
          <p className="small muted">יופיע אחרי חודשיים של נתונים.</p>
        )}
      </div>
    </div>
  );
}
