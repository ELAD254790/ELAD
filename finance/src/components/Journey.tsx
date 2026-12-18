import { useMemo, useState } from "react";
import { Flag, Mountain, Pencil, Rocket, TrendingUp } from "lucide-react";
import { store, useData } from "../lib/store";
import { DEFAULT_RATE, goalFromWords, journey, newPortfolioGoal, portfolioGoal, wantsPortfolio, type Journey } from "../lib/journey";
import { dischargeExtras, dischargeMoney } from "../lib/soldier";
import { currentMonth, ils, ilsShort, monthName, todayStr } from "../lib/format";
import { go } from "../lib/services";
import { TrendLine } from "../charts/charts";
import { Field, NumInput, Seg, Sheet, toast } from "./ui";
import { useCountUp } from "./Meters";

const etaText = (j: Journey) => {
  if (j.current >= j.target) return "הגעת! 🎉";
  if (j.eta === null) return j.monthly > 0 ? "יותר מ-60 שנה בקצב הזה" : "בלי השקעה חודשית — לא מגיעים";
  const y = Math.floor(j.monthsLeft! / 12);
  const m = j.monthsLeft! % 12;
  const span = y ? `${y} שנים${m ? ` ו-${m} חודשים` : ""}` : `${m} חודשים`;
  return `${monthName(j.eta)} · בעוד ${span}${j.ageAt ? ` · בגיל ${j.ageAt}` : ""}`;
};

const soonerText = (n: number) => (n === Infinity ? "הופך את היעד לאפשרי" : n >= 12 ? `${Math.floor(n / 12)} שנים${n % 12 ? ` ו-${n % 12} חו׳` : ""} מוקדם יותר` : `${n} חודשים מוקדם יותר`);

function useJourney() {
  const d = useData();
  const g = portfolioGoal(d);
  return useMemo(() => (g ? journey(d, g, dischargeExtras(d)) : null), [d, g]);
}

/** Home: the one goal the person named, as a road with a date on it. */
export function JourneyCard() {
  const d = useData();
  const j = useJourney();
  const shown = useCountUp(j?.current ?? 0);
  if (!j) return <GoalPrompt />;
  const top = j.levers[0];
  return (
    <button className="gauge-card journey-card" onClick={() => go("wealth")} aria-label="המסע ליעד — פרטים">
      <div className="spread">
        <div>
          <span className="eyebrow">
            <Mountain size={14} /> המסע ל-{ilsShort(j.target)}
          </span>
          <b className="num journey-big">{ils(shown)}</b>
        </div>
        <span className="journey-pct num">{Math.round(j.share * 100)}%</span>
      </div>
      <div className="journey-track" aria-hidden>
        <i style={{ width: `${Math.max(2, j.share * 100)}%` }} />
        {j.milestones.slice(0, -1).map((m) => (
          <span key={m.value} className={m.reached ? "on" : ""} style={{ insetInlineStart: `${(m.value / j.target) * 100}%` }} />
        ))}
      </div>
      <p className="small" style={{ margin: 0 }}>
        <Flag size={13} style={{ verticalAlign: "-2px" }} /> {etaText(j)}
      </p>
      {top && (
        <p className="small muted" style={{ margin: 0 }}>
          <Rocket size={13} style={{ verticalAlign: "-2px" }} /> {top.label} ({ils(top.monthly)}/חודש) — {soonerText(top.monthsSooner)}
        </p>
      )}
      {d.goals.length > 0 && j.monthlyFrom === "none" && <p className="small muted" style={{ margin: 0 }}>עוד לא ראיתי השקעה חודשית — הגדר כמה אתה מתכנן להשקיע.</p>}
    </button>
  );
}

/** When the person wrote a money goal in their own words but has no journey yet: offer to make it one. */
export function GoalPrompt({ inline }: { inline?: boolean }) {
  const d = useData();
  const words = d.profile?.painPoints ?? "";
  const fromWords = goalFromWords(words);
  const [open, setOpen] = useState(false);
  if (!inline && !(fromWords && wantsPortfolio(words))) return null;
  return (
    <>
      <div className="gauge-card journey-card prompt">
        <span className="eyebrow">
          <Mountain size={14} /> {fromWords ? `כתבת: "${words.trim().slice(0, 60)}"` : "יעד הון"}
        </span>
        <b>{fromWords ? `בוא נשים תאריך על ה-${ilsShort(fromWords)}` : "לאן הכסף שאתה משקיע הולך?"}</b>
        <p className="small muted" style={{ margin: 0 }}>
          כמה יש לך היום, באיזה קצב אתה משקיע, ומתי תגיע — ומה מקרב את התאריך.
        </p>
        <button className="btn accent sm" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>
          <Rocket size={15} /> להתחיל את המסע
        </button>
      </div>
      {open && <GoalSetup initialTarget={fromWords ?? 100_000} onClose={() => setOpen(false)} />}
    </>
  );
}

function GoalSetup({ initialTarget, onClose }: { initialTarget: number; onClose: () => void }) {
  const d = useData();
  const existing = portfolioGoal(d);
  const [target, setTarget] = useState<number | undefined>(existing?.target ?? initialTarget);
  const [saved, setSaved] = useState<number | undefined>(existing ? existing.saved : undefined);
  const [monthly, setMonthly] = useState<number | undefined>(existing?.monthly);
  const [rate, setRate] = useState(String(Math.round((existing?.rate ?? DEFAULT_RATE) * 100)));
  const save = () => {
    if (!target || target <= 0) return toast("צריך סכום יעד");
    const base = existing ?? newPortfolioGoal(target, saved ?? 0);
    const g = { ...base, target, name: `תיק השקעות של ${target.toLocaleString("he-IL")} ₪`, saved: saved ?? 0, savedAt: saved !== existing?.saved || !existing ? todayStr() : base.savedAt, monthly, rate: Number(rate) / 100 };
    store.saveGoals(existing ? d.goals.map((x) => (x.id === g.id ? g : x)) : [g, ...d.goals], existing ? "עדכון היעד" : "יעד חדש");
    toast(existing ? "היעד עודכן" : "המסע התחיל. מעכשיו כל השקעה שתזין מתקדמת אותך לבד.");
    onClose();
  };
  return (
    <Sheet title={existing ? "עריכת המסע" : "המסע ליעד"} onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <Field label="היעד (₪)">
          <NumInput id="j-target" value={target} onChange={setTarget} />
        </Field>
        <Field label="כמה יש בתיק היום (₪)" hint="כל השקעה שתזין מעכשיו תתווסף לבד. אם אין עדיין — 0.">
          <NumInput id="j-saved" value={saved} onChange={setSaved} placeholder="0" />
        </Field>
        <Field label="כמה אתה מתכוון להשקיע בחודש (₪)" hint="ריק = לפי מה שאתה משקיע בפועל">
          <NumInput id="j-monthly" value={monthly} onChange={setMonthly} placeholder="לפי מה שבפועל" />
        </Field>
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>תשואה שנתית משוערת (לא מובטחת)</div>
          <Seg value={rate} onChange={setRate} options={[{ v: "4", l: "4% זהיר" }, { v: "6", l: "6% מדד רחב" }, { v: "8", l: "8% אופטימי" }]} />
        </div>
        <button className="btn primary" onClick={save}>
          שמירה
        </button>
      </div>
    </Sheet>
  );
}

/** Wealth: the full road — numbers, the projected path, milestones and what brings the date closer. */
export function JourneyPanel() {
  const d = useData();
  const j = useJourney();
  const [edit, setEdit] = useState(false);
  if (!j) {
    return (
      <section className="section">
        <GoalPrompt inline />
      </section>
    );
  }
  const extras = dischargeExtras(d);
  // the discharge grant as a lever: how much sooner if it goes into the portfolio when it arrives
  const money = dischargeMoney(d.profile);
  const grant =
    money?.grantBy && money.grantBy >= currentMonth() && money.grant > 0
      ? (() => {
          const withGrant = journey(d, { ...j.goal, includeGrant: true }, [{ amount: money.grant, month: money.grantBy!, label: "מענק השחרור" }]);
          const base = j.goal.includeGrant ? journey(d, { ...j.goal, includeGrant: false }, []) : j;
          const sooner = base.monthsLeft !== null && withGrant.monthsLeft !== null ? base.monthsLeft - withGrant.monthsLeft : 0;
          return { amount: money.grant, month: money.grantBy!, sooner };
        })()
      : null;
  return (
    <section className="section journey-panel">
      <div className="journey-hero">
        <div>
          <span className="eyebrow">
            <Mountain size={14} /> המסע ל-{ils(j.target)}
          </span>
          <h2 className="num">{ils(j.current)}</h2>
          <p>
            {Math.round(j.share * 100)}% מהדרך
            {j.from === "goal" && j.since > 0 ? ` · כולל ${ils(j.since)} שהשקעת מאז העדכון האחרון` : ""}
            {j.from === "accounts" ? " · לפי חשבונות ההשקעה שלך" : ""}
          </p>
          <p className="journey-eta">
            <Flag size={16} /> {etaText(j)}
          </p>
          <p className="small" style={{ opacity: 0.8 }}>
            בקצב של {ils(j.monthly)} בחודש ({j.monthlyFrom === "plan" ? "לפי התוכנית שלך" : j.monthlyFrom === "history" ? (j.paceMonths <= 1 ? "לפי חודש אחד בלבד — יתחדד עם הזמן" : `לפי ${j.paceMonths} החודשים האחרונים`) : "לא נמצאה השקעה"}) ובתשואה של {Math.round(j.rate * 100)}% בשנה
            {extras.length ? ` · כולל ${extras.map((e) => e.label).join(", ")}` : ""}.
          </p>
          <button className="btn sm" onClick={() => setEdit(true)}>
            <Pencil size={14} /> עדכון סכום / קצב
          </button>
        </div>
        <div className="journey-miles">
          {j.milestones.map((m) => (
            <div key={m.value} className={m.reached ? "on" : ""}>
              <b className="num">{ilsShort(m.value)}</b>
              <span>{m.reached ? "✓ הושג" : m.eta ? monthName(m.eta) : "—"}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="cols even" style={{ marginTop: 16 }}>
        <div className="card-section">
          <div className="section-head">
            <h2>
              <TrendingUp size={18} /> הדרך, שנה אחרי שנה
            </h2>
          </div>
          <TrendLine points={j.path.map((p) => ({ label: p.label, value: p.value }))} max={Math.max(j.target * 1.1, ...j.path.map((p) => p.value))} height={180} fmt={(v) => ils(v)} goal={{ value: j.target, label: `יעד ${ilsShort(j.target)}` }} />
          <p className="small muted">חישוב בריבית דריבית חודשית. תשואה אמיתית משתנה משנה לשנה; זה סדר גודל, לא הבטחה.</p>
        </div>
        <div className="card-section">
          <div className="section-head">
            <h2>
              <Rocket size={18} /> מה מקרב את התאריך
            </h2>
          </div>
          {grant && (
            <div className="lever grant">
              <div>
                <b>{j.goal.includeGrant ? "מענק השחרור נכלל במסע" : "להשקיע את מענק השחרור"}</b>
                <div className="small muted">
                  {ils(grant.amount)} עד {monthName(grant.month)}
                  {!j.goal.includeGrant && grant.sooner > 0 ? ` — ${soonerText(grant.sooner)}` : ""}
                </div>
              </div>
              <button className="btn sm" onClick={() => store.saveGoals(d.goals.map((x) => (x.id === j.goal.id ? { ...x, includeGrant: !x.includeGrant } : x)), "מענק השחרור במסע")}>
                {j.goal.includeGrant ? "להוציא מהחישוב" : "לכלול במסע"}
              </button>
            </div>
          )}
          {j.levers.length ? (
            <div className="stack" style={{ gap: 10 }}>
              {j.levers.map((l) => (
                <div key={l.label} className="lever">
                  <div>
                    <b>{l.label}</b>
                    <div className="small muted">{ils(l.monthly)} בחודש שעוברים להשקעה</div>
                  </div>
                  <span className="lever-gain">{soonerText(l.monthsSooner)}</span>
                </div>
              ))}
              <p className="small muted">החיסכון לפי הביקורת על ההוצאות שלך. כל שקל שלא יוצא — ועובר להשקעה — מקצר את הדרך.</p>
            </div>
          ) : (
            <p className="muted">אין כרגע שינוי בהוצאות שמקרב את התאריך באופן משמעותי. מה שנשאר: להגדיל הכנסה או להשקיע את מה שנשאר בסוף החודש.</p>
          )}
        </div>
      </div>
      {edit && <GoalSetup initialTarget={j.target} onClose={() => setEdit(false)} />}
    </section>
  );
}
