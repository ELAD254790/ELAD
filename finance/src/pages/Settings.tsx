import { useEffect, useRef, useState } from "react";
import { Copy, Download, Upload, Trash2 } from "lucide-react";
import { DupCleaner } from "../components/DupCleaner";
import { store, useStore } from "../lib/store";
import { useAI } from "../lib/services";
import { saveFile, hasClaude, openDesktop } from "../lib/platform";
import type { Profile, Tone } from "../lib/types";
import { catLabel, CATEGORIES } from "../lib/categories";
import { Field, NumInput, Seg, Sheet, Switch, toast } from "../components/ui";
import { TONE_INFO } from "./Welcome";
import { AppDownload } from "../components/AppDownload";
import { ServiceFields } from "../components/Soldier";

export default function Settings() {
  const s = useStore();
  const d = s.data;
  const ai = useAI();
  const [p, setP] = useState<Profile>(d.profile!);
  const [key, setKey] = useState(d.settings.apiKey ?? "");
  const [wipe, setWipe] = useState(false);
  const [wipeText, setWipeText] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [dupOpen, setDupOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const up = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));
  const dirty = JSON.stringify(p) !== JSON.stringify(d.profile);
  const rules = Object.entries(d.rules).sort((a, b) => b[1].hits - a[1].hits);
  const txCount = Object.values(d.months).reduce((a, m) => a + m.txns.length, 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>הגדרות והורדה</h1>
          <p>
            {txCount} תנועות · {Object.keys(d.months).length} חודשים · {d.fixed.length} קבועות · {rules.length} חוקי סיווג
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 24 }}>
        <AppDownload install={<DesktopInstall />} />
      </div>

      <div className="cols">
        <section className="stack">
          <div className="section-head">
            <h2>פרופיל</h2>
          </div>
          <div className="grid-2">
            <Field label="שם">
              <input id="st-name" className="input" value={p.name} onChange={(e) => up({ name: e.target.value })} />
            </Field>
            <Field label="הכנסה נטו צפויה">
              <NumInput id="st-income" value={p.expectedNetIncome} onChange={(v) => up({ expectedNetIncome: v })} />
            </Field>
          </div>
          <div className="grid-3">
            <Field label="גיל">
              <NumInput id="st-age" value={p.age} onChange={(v) => up({ age: v })} />
            </Field>
            <Field label="נפשות">
              <NumInput id="st-house" value={p.household} onChange={(v) => up({ household: v ?? 1 })} />
            </Field>
            <Field label="יום משכורת">
              <NumInput id="st-payday" value={p.payday} onChange={(v) => up({ payday: v })} />
            </Field>
          </div>
          <Field label="שעות עבודה בחודש">
            <NumInput id="st-hours" value={p.hoursPerMonth} onChange={(v) => up({ hoursPerMonth: v })} placeholder="182" />
          </Field>
          <Field label={`יעד חיסכון: ${p.savingsTarget}%`}>
            <input id="st-target" type="range" min={0} max={60} value={p.savingsTarget} onChange={(e) => up({ savingsTarget: Number(e.target.value) })} />
          </Field>
          <Field label="על מה אתה אוהב להוציא">
            <textarea id="st-values" className="textarea" value={p.values} onChange={(e) => up({ values: e.target.value })} />
          </Field>
          <Field label="מה אתה רוצה לשנות">
            <textarea id="st-pain" className="textarea" value={p.painPoints ?? ""} onChange={(e) => up({ painPoints: e.target.value })} />
          </Field>
          <Field label="תעסוקה">
            <Seg<Profile["employment"]>
              value={p.employment}
              onChange={(v) => up({ employment: v })}
              options={[
                { v: "employee", l: "שכיר" },
                { v: "self", l: "עצמאי" },
                { v: "both", l: "גם וגם" },
                { v: "student", l: "סטודנט" },
                { v: "soldier", l: "בשירות סדיר" },
                { v: "other", l: "אחר" },
              ]}
            />
          </Field>
          {p.employment === "soldier" && <ServiceFields value={p.service ?? {}} onChange={(service) => up({ service })} />}
          <Field label="פנייה">
            <Seg
              value={p.address ?? "m"}
              onChange={(v) => up({ address: v })}
              options={[
                { v: "m", l: "בלשון זכר" },
                { v: "f", l: "בלשון נקבה" },
              ]}
            />
          </Field>
          <Field label="טון היועץ">
            <Seg<Tone> value={p.tone} onChange={(t) => up({ tone: t })} options={(Object.keys(TONE_INFO) as Tone[]).map((t) => ({ v: t, l: TONE_INFO[t].name }))} />
          </Field>
          <button
            className="btn primary"
            disabled={!dirty}
            onClick={async () => {
              await store.saveProfile(p);
              toast("נשמר");
            }}
          >
            שמירת פרופיל
          </button>
        </section>

        <section className="stack">
          <div className="section-head">
            <h2>Claude והאחסון</h2>
          </div>
          <div className="panel small stack" style={{ gap: 6 }}>
            <div className="spread">
              <span>אחסון</span>
              <b>{s.storeKind === "claude" ? "חשבון Claude (מסונכרן בין מכשירים)" : "הדפדפן הזה בלבד"}</b>
            </div>
            <div className="spread">
              <span>AI</span>
              <b>{ai?.kind === "claude" ? "Claude (דרך החשבון שלך)" : ai?.kind === "api" ? "מפתח API" : "לא מחובר"}</b>
            </div>
            {ai?.kind === "claude" && (
              <div className="spread">
                <span>תמונות בבקשה אחת</span>
                <b className="num">{ai.maxImages}</b>
              </div>
            )}
          </div>
          <Field label="דיוק קריאת צילומים">
            <Seg
              value={d.settings.accuracy}
              onChange={(v) => store.saveSettings({ accuracy: v })}
              options={[
                { v: "complex", l: "מקסימלי" },
                { v: "default", l: "מאוזן" },
                { v: "quick", l: "מהיר" },
              ]}
            />
          </Field>
          <div className="spread">
            <span>הסתר סכומים (למצבים ציבוריים)</span>
            <Switch checked={d.settings.hideAmounts} onChange={(v) => store.saveSettings({ hideAmounts: v })} label="הסתר סכומים" />
          </div>
          {!hasClaude() && (
            <Field label="מפתח Anthropic API (רק מחוץ ל-Claude)" hint="נשמר רק בדפדפן הזה. בתוך Claude אין צורך במפתח.">
              <div className="row">
                <input id="st-key" className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" />
                <button
                  className="btn"
                  onClick={() => {
                    store.saveSettings({ apiKey: key.trim() || undefined });
                    toast(key ? "המפתח נשמר בדפדפן" : "המפתח נמחק");
                  }}
                >
                  שמור
                </button>
              </div>
            </Field>
          )}


          <div className="section-head" style={{ marginTop: 16 }}>
            <h2>גיבוי</h2>
          </div>
          <div className="row wrap">
            <button className="btn" onClick={() => setDupOpen(true)}>
              <Copy size={17} /> בדיקת כפילויות
            </button>
            {dupOpen && <DupCleaner onClose={() => setDupOpen(false)} />}
            <button
              className="btn"
              onClick={async () => {
                const r = await saveFile(`matzpen-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportJson());
                if (r === "unavailable") toast("הורדה לא זמינה כאן — השתמש בהעתקה");
              }}
            >
              <Download size={17} /> הורדת גיבוי
            </button>
            <button
              className="btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(store.exportJson());
                  toast("הגיבוי הועתק ללוח");
                } catch {
                  toast("ההעתקה נחסמה");
                }
              }}
            >
              העתקת גיבוי
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={17} /> שחזור מקובץ
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  await store.importJson(await f.text(), "merge");
                  toast("הגיבוי שוחזר (מוזג עם הקיים)", { label: "בטל", run: () => store.undo() });
                } catch (err) {
                  toast((err as Error).message);
                }
              }}
            />
          </div>

          <div className="section-head" style={{ marginTop: 16 }}>
            <h2>מה המערכת למדה</h2>
            <button className="btn ghost sm" onClick={() => setRulesOpen(true)}>
              {rules.length} חוקים
            </button>
          </div>
          <p className="small muted">כל פעם שאתה מתקן קטגוריה, נשמר חוק לבית העסק. החוקים גוברים על הניחוש של Claude בפעם הבאה.</p>

          <div className="section-head" style={{ marginTop: 16 }}>
            <h2>אזור מסוכן</h2>
          </div>
          <button className="btn danger" onClick={() => setWipe(true)}>
            <Trash2 size={17} /> מחיקת כל הנתונים
          </button>
        </section>
      </div>

      {rulesOpen && (
        <Sheet title="חוקי סיווג" onClose={() => setRulesOpen(false)}>
          {rules.length === 0 ? (
            <p className="muted">עוד אין.</p>
          ) : (
            <div className="list">
              {rules.map(([k, r]) => (
                <div key={k} className="li" style={{ gridTemplateColumns: "minmax(0,1fr) auto auto", cursor: "default" }}>
                  <div>
                    <div className="li-title">{k}</div>
                    <div className="li-sub">
                      {catLabel(r.category)} · {r.hits} פעמים
                    </div>
                  </div>
                  <select
                    className="select"
                    style={{ width: "auto", minHeight: 36 }}
                    value={r.category}
                    aria-label="קטגוריה"
                    onChange={(e) => store.learn([{ merchant: k, category: e.target.value }])}
                  >
                    {CATEGORIES.filter((c) => c.kind === "expense").map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button className="icon-btn" onClick={() => store.forgetRule(k)} aria-label="מחק חוק">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      )}

      {wipe && (
        <Sheet title="מחיקת כל הנתונים" onClose={() => setWipe(false)}>
          <div className="stack">
            <p>כל התנועות, הדוחות, החשבונות והחוקים יימחקו. מומלץ להוריד גיבוי קודם. כדי לאשר, כתוב <b>מחק</b>.</p>
            <input id="st-wipe" className="input" value={wipeText} onChange={(e) => setWipeText(e.target.value)} />
            <button
              className="btn danger"
              disabled={wipeText.trim() !== "מחק"}
              onClick={async () => {
                await store.wipe();
                setWipe(false);
                location.hash = "home";
              }}
            >
              מחק הכל
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Offer "install as an app" where the Claude desktop app allows it. */
function DesktopInstall() {
  const [desk, setDesk] = useState<{ install: { state(): Promise<string>; request(): Promise<string>; open?: () => Promise<string> } } | null>(null);
  const [state, setState] = useState<string>("unavailable");
  useEffect(() => {
    let alive = true;
    openDesktop().then(async (d) => {
      if (!alive || !d?.install || d.fs !== undefined || d.app?.dock) return; // already inside the app
      setDesk(d);
      setState(await d.install.state().catch(() => "unavailable"));
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!desk || (state !== "available" && !(state === "installed" && desk.install.open))) return null;
  return (
    <div className="panel line" style={{ marginTop: 16 }}>
      <b>אפליקציה במחשב</b>
      <p className="small muted" style={{ margin: "4px 0 10px" }}>
        חלון משלה ואייקון משלה, בלי לחפש את הקישור. הנתונים אותם נתונים.
      </p>
      <button
        className="btn"
        onClick={() =>
          (state === "installed" && desk.install.open ? desk.install.open() : desk.install.request())
            .then((r) => setState(r === "installed" ? "installed" : state))
            .catch(() => toast("ההתקנה לא זמינה כאן"))
        }
      >
        {state === "installed" ? "פתח את האפליקציה" : "התקן כאפליקציה במחשב"}
      </button>
    </div>
  );
}
