import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { store, useStore } from "../lib/store";
import type { Profile, Tone } from "../lib/types";
import { Brand, Field, NumInput, Seg } from "../components/ui";
import { ServiceFields } from "../components/Soldier";

export const TONE_INFO: Record<Tone, { name: string; desc: string; sample: string }> = {
  gentle: { name: "מאמן תומך", desc: "אמת, אבל בעדינות ועם עידוד", sample: "חודש לא רע בכלל. יש מקום לשפר במשלוחים — בוא ננסה להוריד קצת." },
  honest: { name: "חבר כן", desc: "ישר ולעניין, בלי ייפוי", sample: "₪1,240 על וולט זה יותר מהחשמל, המים והאינטרנט ביחד. זה לא 'פינוק', זה הרגל." },
  brutal: { name: "בלי רחמים", desc: "צלייה מלאה, מגובה במספרים", sample: "שילמת ₪59 על ספוטיפיי, נטפליקס ודיסני כדי לראות בעיקר את הטלפון. נחתוך שניים." },
};

export default function Welcome() {
  const { data } = useStore();
  const [step, setStep] = useState(0);
  const [p, setP] = useState<Profile>(
    data.profile ?? {
      name: "",
      household: 1,
      savingsTarget: 20,
      tone: "honest",
      values: "",
      painPoints: "",
      employment: "employee",
      onboarded: false,
      createdAt: Date.now(),
    },
  );
  const up = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));
  const finish = async () => {
    await store.saveProfile({ ...p, onboarded: true });
    location.hash = "add";
  };

  return (
    <div className="welcome">
      <section className="welcome-art">
        <div className="brand" style={{ padding: 0, color: "inherit" }}>
          <Brand size={34} />
          <span style={{ fontSize: 24 }}>מצפן</span>
        </div>
        <div>
          <h1 style={{ fontSize: "clamp(34px,5vw,58px)", maxWidth: "14ch" }}>מצלמים את המסך. מקבלים את האמת.</h1>
          <p style={{ marginTop: 16, opacity: 0.8, maxWidth: "46ch", fontSize: 17 }}>
            צילום מסך מהבנק או מהאשראי, שתי מילים על מה הוצאת — ו-Claude הופך את זה לתמונה מלאה של הכסף שלך, עם ביקורת כנה על מה לחתוך ומה דווקא לשמור.
          </p>
        </div>
        <ol style={{ margin: 0, paddingInlineStart: 20, display: "grid", gap: 8, opacity: 0.9 }}>
          <li>מעלים צילומי מסך או מכתיבים בקול</li>
          <li>מאשרים בלחיצה — המערכת לומדת את התיקונים שלך</li>
          <li>מקבלים גרפים, תחזית ודוח חודשי בלי הנחות</li>
        </ol>
      </section>

      <section className="welcome-form">
        {step === 0 && (
          <>
            <div>
              <p className="muted small">שלב 1 מתוך 3</p>
              <h2 style={{ fontSize: 30 }}>קצת עליך</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                זה נשאר אצלך. משמש רק כדי שהביקורת תהיה מדויקת.
              </p>
            </div>
            <Field label="איך לקרוא לך?">
              <input id="w-name" className="input" value={p.name} onChange={(e) => up({ name: e.target.value })} placeholder="שם פרטי" />
            </Field>
            <div className="grid-2">
              <Field label="הכנסה נטו בחודש (בערך)">
                <NumInput id="w-income" value={p.expectedNetIncome} onChange={(v) => up({ expectedNetIncome: v })} placeholder="₪" />
              </Field>
              <Field label="גיל">
                <NumInput id="w-age" value={p.age} onChange={(v) => up({ age: v })} />
              </Field>
            </div>
            <div className="grid-2">
              <Field label="נפשות במשק הבית">
                <NumInput id="w-house" value={p.household} onChange={(v) => up({ household: v ?? 1 })} />
              </Field>
              <Field label="שעות עבודה בחודש" hint="למחיר בשעות חיים. ברירת מחדל 182">
                <NumInput id="w-hours" value={p.hoursPerMonth} onChange={(v) => up({ hoursPerMonth: v })} placeholder="182" />
              </Field>
            </div>
            <Field label="איך היועץ יפנה אליך?">
              <Seg
                value={p.address ?? "m"}
                onChange={(v) => up({ address: v })}
                options={[
                  { v: "m", l: "בלשון זכר" },
                  { v: "f", l: "בלשון נקבה" },
                ]}
              />
            </Field>
            <Field label="תעסוקה">
              <Seg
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
            <button className="btn primary" onClick={() => setStep(1)}>
              המשך <ArrowLeft size={18} />
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <p className="muted small">שלב 2 מתוך 3</p>
              <h2 style={{ fontSize: 30 }}>בשביל מה הכסף?</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                הוצאה טובה היא הוצאה על מה שחשוב לך. ככה היועץ יודע מה לחתוך — ומה להגן עליו.
              </p>
            </div>
            <Field label="על מה אתה אוהב להוציא ולא מוכן לוותר?">
              <textarea id="w-values" className="textarea" value={p.values} onChange={(e) => up({ values: e.target.value })} placeholder="למשל: טיולים בחו״ל פעמיים בשנה, ארוחות עם חברים, ציוד צילום…" />
            </Field>
            <Field label="מה היית רוצה לשנות או להשיג?">
              <textarea
                id="w-pain"
                className="textarea"
                value={p.painPoints ?? ""}
                onChange={(e) => up({ painPoints: e.target.value })}
                placeholder="למשל: לצאת מהמינוס, לחסוך ₪50,000 לדירה תוך שנתיים, להפסיק להזמין משלוחים כל ערב…"
              />
            </Field>
            <Field label={`יעד חיסכון: ${p.savingsTarget}% מההכנסה`}>
              <input id="w-target" type="range" min={0} max={50} step={1} value={p.savingsTarget} onChange={(e) => up({ savingsTarget: Number(e.target.value) })} />
            </Field>
            <div className="row">
              <button className="btn" onClick={() => setStep(0)}>
                חזרה
              </button>
              <button className="btn primary grow" onClick={() => setStep(2)}>
                המשך <ArrowLeft size={18} />
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <p className="muted small">שלב 3 מתוך 3</p>
              <h2 style={{ fontSize: 30 }}>כמה כנות אתה רוצה?</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                אפשר לשנות בכל רגע.
              </p>
            </div>
            <div className="tone-cards">
              {(Object.keys(TONE_INFO) as Tone[]).map((t) => (
                <button key={t} className="tone" aria-pressed={p.tone === t} onClick={() => up({ tone: t })}>
                  <b>{TONE_INFO[t].name}</b>
                  <span>{TONE_INFO[t].desc}</span>
                </button>
              ))}
            </div>
            <div className="panel" style={{ fontSize: 15 }}>
              <span className="muted small">דוגמה: </span>
              {TONE_INFO[p.tone].sample}
            </div>
            <div className="row">
              <button className="btn" onClick={() => setStep(1)}>
                חזרה
              </button>
              <button className="btn accent grow" onClick={finish}>
                יאללה, מתחילים
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
