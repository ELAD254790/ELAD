import { Check } from "lucide-react";
import type { AppData } from "../lib/types";
import { addMonths, currentMonth, monthName, parseDate, todayStr } from "../lib/format";
import { monthSummary } from "../lib/analytics";

interface Step {
  id: string;
  label: string;
  done: boolean;
  href: string;
  cta: string;
}

/** The monthly ritual: close last month properly, start this one with a plan. */
export function monthCloseSteps(d: AppData): { prev: string; steps: Step[] } {
  const cur = currentMonth();
  const prev = addMonths(cur, -1);
  const txns = d.months[prev]?.txns ?? [];
  const lastDate = txns.reduce((a, t) => (t.date > a ? t.date : a), "");
  const s = monthSummary(d, prev);
  const balancesFresh = d.accounts.length > 0 && d.accounts.some((a) => (a.history ?? []).some((h) => h.date >= `${cur}-01`));
  const steps: Step[] = [
    { id: "txns", label: `כל ההוצאות של ${monthName(prev, false)} בפנים`, done: txns.length > 0 && lastDate >= `${prev}-25`, href: "#add", cta: "הוסף דפי חיוב" },
    { id: "income", label: "המשכורת נרשמה", done: s.income > 0, href: "#add", cta: "הוסף הכנסה" },
    { id: "balances", label: "יתרות החשבונות עודכנו", done: balancesFresh, href: "#wealth", cta: "עדכן יתרות" },
    { id: "report", label: "הדוח החודשי הופק", done: !!d.reports[prev], href: "#advisor", cta: "הפק דוח" },
    { id: "commit", label: `התחייבות אחת ל${monthName(cur, false)}`, done: d.commitments.some((c) => c.month === cur), href: "#advisor", cta: "בחר התחייבות" },
  ];
  return { prev, steps };
}

export function MonthClose({ d }: { d: AppData }) {
  const day = parseDate(todayStr()).getDate();
  const { prev, steps } = monthCloseSteps(d);
  const hasPrev = (d.months[prev]?.txns.length ?? 0) > 0 || Object.keys(d.months).length > 0;
  const doneCount = steps.filter((s) => s.done).length;
  if (day > 14 || !hasPrev || doneCount === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <section className="panel line" style={{ marginBottom: 22 }}>
      <div className="spread" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>סגירת {monthName(prev, false)}</h3>
          <p className="small muted">
            {doneCount} מתוך {steps.length} · עשר דקות שמחזיקות את כל החודש
          </p>
        </div>
        <a className="btn accent sm" href={next.href}>
          {next.cta}
        </a>
      </div>
      <div className="progress" style={{ marginBottom: 12 }}>
        <i style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <div className="close-steps">
        {steps.map((s) => (
          <a key={s.id} href={s.href} className={`close-step ${s.done ? "done" : ""}`}>
            <span className="close-dot">{s.done && <Check size={13} strokeWidth={3} />}</span>
            {s.label}
          </a>
        ))}
      </div>
    </section>
  );
}

/** First steps for a new user. */
export function GettingStarted({ d }: { d: AppData }) {
  const months = Object.values(d.months).filter((m) => m.txns.length).length;
  const steps = [
    { id: "txns", label: "להעלות את דף החיוב של החודש", done: months > 0, href: "#add" },
    { id: "fixed", label: "לתאר את ההוצאות הקבועות", done: d.fixed.length > 0, href: "#plan" },
    { id: "accounts", label: "להוסיף חשבונות וחיסכונות", done: d.accounts.length > 0, href: "#wealth" },
    { id: "goal", label: "להגדיר יעד אחד", done: d.goals.length > 0, href: "#plan" },
    { id: "history", label: "להוסיף גם 2–3 חודשים אחורה (להשוואה)", done: months >= 3, href: "#add" },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length || months >= 3) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <section className="panel line" style={{ marginBottom: 22 }}>
      <div className="spread" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>מתחילים</h3>
          <p className="small muted">
            {doneCount} מתוך {steps.length} · כל צעד מחדד את הניתוח
          </p>
        </div>
        <a className="btn accent sm" href={next.href}>
          {next.label}
        </a>
      </div>
      <div className="progress" style={{ marginBottom: 12 }}>
        <i style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <div className="close-steps">
        {steps.map((s) => (
          <a key={s.id} href={s.href} className={`close-step ${s.done ? "done" : ""}`}>
            <span className="close-dot">{s.done && <Check size={13} strokeWidth={3} />}</span>
            {s.label}
          </a>
        ))}
      </div>
    </section>
  );
}
