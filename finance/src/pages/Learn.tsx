import { PRINCIPLES, ISRAEL_FACTS } from "../lib/knowledge";

export default function Learn() {
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>העקרונות שהיועץ שופט לפיהם</h1>
          <p>לא חוקים לקמצנים — כללים שמבדילים בין מי שהכסף עובד בשבילו לבין מי שעובד בשביל הכסף.</p>
        </div>
      </div>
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
              {p.check && <p className="small muted">מה האפליקציה בודקת: {p.check}</p>}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
