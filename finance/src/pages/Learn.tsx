import { useMemo } from "react";
import { Check, X } from "lucide-react";
import { PRINCIPLES, ISRAEL_FACTS } from "../lib/knowledge";
import { useData } from "../lib/store";
import { standings } from "../lib/standing";
import { MoneyWaiting } from "../components/Soldier";

export default function Learn() {
  const d = useData();
  const st = useMemo(() => standings(d), [d]);
  const judged = Object.values(st).filter((x) => x.ok !== null);
  const ok = judged.filter((x) => x.ok).length;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>העקרונות שהיועץ שופט לפיהם</h1>
          <p>לא חוקים לקמצנים — כללים שמבדילים בין מי שהכסף עובד בשבילו לבין מי שעובד בשביל הכסף.{judged.length ? ` אצלך: ${ok} מתוך ${judged.length} מתקיימים.` : ""}</p>
        </div>
      </div>
      <MoneyWaiting />
      <div className="panel" style={{ marginBottom: 26 }}>
        <h3>מספרים שכדאי להכיר (ישראל, דצמבר 2026)</h3>
        <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 6, fontSize: 15 }}>
          {ISRAEL_FACTS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="small muted" style={{ marginTop: 10 }}>
          נתונים מאתרי בנק ישראל, ביטוח לאומי ואתרי השוואה כפי שפורסמו בסוף 2026. שווה לאמת לפני החלטה גדולה.
        </p>
      </div>
      <div>
        {PRINCIPLES.map((p) => (
          <article key={p.id} className="principle">
            <div>
              <h3 className="muted" style={{ fontWeight: 500 }}>
                {p.title}
              </h3>
              <p className="rule">{p.rule}</p>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <p>{p.body}</p>
              {p.israel && (
                <p className="small" style={{ background: "var(--plane-2)", padding: "8px 10px", borderRadius: 4 }}>
                  <b>בישראל: </b>
                  {p.israel}
                </p>
              )}
              {st[p.id] ? (
                <p className={`standing ${st[p.id].ok === true ? "ok" : st[p.id].ok === false ? "no" : ""}`}>
                  {st[p.id].ok === true ? <Check size={15} strokeWidth={2.5} /> : st[p.id].ok === false ? <X size={15} strokeWidth={2.5} /> : null}
                  <span>אצלך: {st[p.id].text}</span>
                </p>
              ) : (
                p.check && <p className="small muted">מה האפליקציה בודקת: {p.check}</p>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
