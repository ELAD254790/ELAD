import { Award, Flame, Sun } from "lucide-react";
import type { AppData } from "../lib/types";
import { achievements, closeStreak, noSpendDays } from "../lib/fun";

export function FunRow({ d }: { d: AppData }) {
  const ns = noSpendDays(d);
  const streak = closeStreak(d);
  const ach = achievements(d);
  const earned = ach.filter((a) => a.earned).length;
  return (
    <div className="fun-row">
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
