import { useMemo, useRef, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { store, useData } from "../lib/store";
import { useAI } from "../lib/services";
import { yearStats } from "../lib/analytics";
import { generateYear } from "../lib/ai";
import type { AIError } from "../lib/platform";
import type { Commitment, Tone } from "../lib/types";
import { currentMonth, ils, monthName, pct, uid } from "../lib/format";
import { catLabel } from "../lib/categories";
import { Money, Seg, toast } from "./ui";
import { TONE_INFO } from "../pages/Welcome";
import { Rich } from "./Rich";

export function YearReview() {
  const d = useData();
  const ai = useAI();
  const thisYear = currentMonth().slice(0, 4);
  const years = useMemo(() => [...new Set(Object.keys(d.months).map((m) => m.slice(0, 4)))].sort().reverse(), [d.months]);
  const [year, setYear] = useState(years[0] ?? thisYear);
  const [tone, setTone] = useState<Tone>(d.profile?.tone ?? "honest");
  const [busy, setBusy] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const y = useMemo(() => yearStats(d, year), [d, year]);
  const r = d.years[year];

  if (!y.months.length) {
    return (
      <div className="empty">
        <h2>אין עדיין נתונים לשנה</h2>
        <p>הסיכום השנתי נבנה מהחודשים שהזנת. כדאי להעלות גם כמה חודשים אחורה.</p>
      </div>
    );
  }

  const run = async () => {
    if (!ai) return;
    setBusy(true);
    ctl.current = new AbortController();
    try {
      await store.saveYear(await generateYear(ai, d, year, tone, { signal: ctl.current.signal }));
    } catch (e) {
      const ae = e as AIError;
      if (ae.code !== "cancelled") toast(ae.message);
    } finally {
      setBusy(false);
    }
  };

  const adopt = (res: NonNullable<typeof r>["resolutions"][number]) => {
    const next = `${Number(year) + 1}-01`;
    const c: Commitment = { id: uid("c"), text: res.text, category: res.category ?? undefined, targetAmount: res.monthlyTarget ?? undefined, month: next, status: "open", createdAt: Date.now() };
    store.saveCommitments([...d.commitments, c]);
    toast(`נוסף כהתחייבות ל${monthName(next, false)}`);
  };

  const cards: { label: string; value: React.ReactNode; sub?: string }[] = [
    { label: "נכנס", value: <Money v={y.income} />, sub: `${y.months.length} חודשים מתועדים` },
    { label: "יצא על החיים", value: <Money v={y.spend} />, sub: y.months.length ? `בממוצע ${ils(y.spend / y.months.length)} בחודש` : "" },
    { label: "נשאר בצד", value: <span className="num">{y.income ? pct(y.savingsRate) : "—"}</span>, sub: `הושקעו ${ils(y.invest)}` },
    ...(y.byCategory[0] ? [{ label: "הקטגוריה הכי יקרה", value: catLabel(y.byCategory[0][0]), sub: ils(y.byCategory[0][1]) }] : []),
    ...(y.mostVisited ? [{ label: "המקום שביקרת הכי הרבה", value: y.mostVisited.name, sub: `${y.mostVisited.count} פעמים · ${ils(y.mostVisited.total)}` }] : []),
    ...(y.biggest ? [{ label: "הקנייה הכי גדולה", value: y.biggest.merchant, sub: `${ils(y.biggest.amount)} · ${y.biggest.date.split("-").reverse().join(".")}` }] : []),
    ...(y.bestMonth ? [{ label: "החודש הכי טוב", value: monthName(y.bestMonth.month, false), sub: `חסכת ${pct(y.bestMonth.rate)}` }] : []),
    ...(y.deliveryCount ? [{ label: "הזמנות משלוח", value: <span className="num">{y.deliveryCount}</span>, sub: "פעמים שמישהו אחר בישל" }] : []),
    ...(y.regret ? [{ label: "״חבל על הכסף״", value: <Money v={y.regret} />, sub: "לפי הדירוגים שלך" }] : []),
  ];

  return (
    <>
      <div className="row wrap" style={{ marginBottom: 18 }}>
        {years.length > 1 && <Seg value={year} onChange={setYear} options={years.map((x) => ({ v: x, l: x }))} label="שנה" />}
        <Seg<Tone> value={tone} onChange={setTone} label="טון" options={(Object.keys(TONE_INFO) as Tone[]).map((t) => ({ v: t, l: TONE_INFO[t].name }))} />
        <button className={`btn ${r ? "" : "accent"}`} onClick={run} disabled={busy || !ai || ai.kind === "none"}>
          {r ? <RotateCcw size={17} /> : <Sparkles size={17} />} {busy ? "כותב…" : r ? "כתוב מחדש" : "כתוב לי מכתב שנתי"}
        </button>
        {busy && (
          <button className="btn ghost" onClick={() => ctl.current?.abort()}>
            עצור
          </button>
        )}
      </div>

      <div className="wrapped">
        {cards.map((c) => (
          <div key={c.label} className="wrapped-card">
            <span className="small muted">{c.label}</span>
            <b>{c.value}</b>
            {c.sub && <span className="small muted">{c.sub}</span>}
          </div>
        ))}
      </div>

      {r && (
        <div className="cols section">
          <section>
            <div className="section-head">
              <h2>{r.title}</h2>
              <span className="vchip v-protect">{r.grade}</span>
            </div>
            <div style={{ fontSize: 17, lineHeight: 1.7, maxWidth: "70ch" }}>
              <Rich text={r.letter} />
            </div>
          </section>
          <aside className="stack">
            {r.highlights.length > 0 && (
              <div className="panel">
                <h3>מה הלך טוב</h3>
                <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 6 }}>
                  {r.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
            {r.lowlights.length > 0 && (
              <div className="panel">
                <h3>מה פחות</h3>
                <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 6 }}>
                  {r.lowlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
            {r.resolutions.length > 0 && (
              <div className="panel line">
                <h3>שלוש החלטות ל-{Number(year) + 1}</h3>
                <div className="stack" style={{ gap: 8 }}>
                  {r.resolutions.map((res, i) => (
                    <div key={i} className="spread">
                      <span className="small">{res.text}</span>
                      <button className="btn sm" onClick={() => adopt(res)} disabled={d.commitments.some((c) => c.text === res.text)}>
                        אמץ
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
