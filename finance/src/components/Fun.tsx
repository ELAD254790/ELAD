import { Award, Flame, Sun, Trophy } from "lucide-react";
import type { AppData } from "../lib/types";
import { achievements, closeStreak, noSpendDays } from "../lib/fun";
import { challengeStats } from "../lib/challenges";
import { go, setIntent } from "../lib/services";

export function FunRow({ d }: { d: AppData }) {
  const ns = noSpendDays(d);
  const streak = closeStreak(d);
  const ach = achievements(d);
  const earned = ach.filter((a) => a.earned).length;
  const ch = challengeStats(d);
  const live = ch.active.find((s) => s.status === "active") ?? ch.active[0];
  const openChallenges = () => {
    setIntent({ type: "plan-tab", tab: "challenges" });
    go("plan");
  };
  return (
    <div className="fun-row">
      <button type="button" className={live ? "live" : ""} onClick={openChallenges}>
        <Trophy size={18} />
        <span>{live ? <><b>{live.def.title}</b> · {live.line}</> : ch.won ? <><b className="num">{ch.won}</b> אתגרים הושלמו · בחר את הבא</> : "נסה אתגר: שבוע בלי משלוחים, סופ״ש בלי הוצאות…"}</span>
      </button>
      <div>
        <Sun size={18} />
        <span>
          <b className="num">{ns.days}</b> ימים בלי הוצאות משתנות החודש
        </span>
      </div>
      <div>
        <Flame size={18} />
        <span>{streak === 1 ? "חודש אחד סגור — המשך את הרצף" : streak ? <>רצף של <b className="num">{streak}</b> חודשים סגורים</> : "סגור את החודש עם דוח כדי להתחיל רצף"}</span>
      </div>
      <a href="#insights" style={{ textDecoration: "none" }}>
        <Award size={18} />
        <span>
          <b className="num">{earned}</b>/{ach.length} הישגים
        </span>
      </a>
    </div>
  );
}

export function Achievements({ d }: { d: AppData }) {
  const ach = achievements(d);
  return (
    <section className="section">
      <div className="section-head">
        <h2>הישגים</h2>
        <span className="small muted">
          {ach.filter((a) => a.earned).length} מתוך {ach.length}
        </span>
      </div>
      <div className="ach-grid">
        {ach.map((a) => (
          <div key={a.id} className={`ach ${a.earned ? "on" : ""}`} title={a.hint}>
            <Award size={22} />
            <b>{a.title}</b>
            <span className="small">{a.hint}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
