import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import type { AppData } from "../lib/types";
import { upcomingBills } from "../lib/analytics";
import { HE_DAYS, ils, parseDate, todayStr } from "../lib/format";
import { CatBadge } from "./ui";

/** The next 30 days, bill by bill — so nothing on the statement is a surprise. */
export function UpcomingBills({ d, days = 30, limit }: { d: AppData; days?: number; limit?: number }) {
  const items = useMemo(() => upcomingBills(d, todayStr(), days), [d, days]);
  const out = items.filter((i) => i.kind !== "income").reduce((a, i) => a + i.amount, 0);
  const shown = limit ? items.slice(0, limit) : items;
  const today = todayStr();
  return (
    <div className="card-section">
      <div className="section-head">
        <h2>
          <CalendarClock size={19} /> חיובים ב-{days} הימים הקרובים
        </h2>
        <span className="small muted">{items.length ? `${ils(out)} יוצאים` : ""}</span>
      </div>
      {items.length ? (
        <div className="timeline">
          {shown.map((i, k) => {
            const dt = parseDate(i.date);
            const inDays = Math.round((dt.getTime() - parseDate(today).getTime()) / 86400000);
            return (
              <div key={k} className={`tl-row ${i.kind}`}>
                <div className="tl-date">
                  {dt.getDate()}/{dt.getMonth() + 1}
                  <small>{inDays === 0 ? "היום" : inDays === 1 ? "מחר" : `יום ${HE_DAYS[dt.getDay()].replace("יום ", "")}`}</small>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <CatBadge id={i.category} small />
                  <div>
                    <b>{i.name}</b>
                    <div className="small muted">
                      {i.kind === "installment" ? i.note : i.kind === "income" ? "הכנסה צפויה" : i.note ?? "הוצאה קבועה"}
                      {inDays > 1 ? ` · בעוד ${inDays} ימים` : ""}
                    </div>
                  </div>
                </div>
                <b className={`money ${i.kind === "income" ? "good" : ""}`}>
                  {i.kind === "income" ? "+" : "−"}
                  {ils(i.amount)}
                </b>
              </div>
            );
          })}
          {limit && items.length > limit && <p className="small muted">ועוד {items.length - limit}…</p>}
        </div>
      ) : (
        <p className="small muted">אין חיובים ידועים בתקופה הזו. כשתגדיר הוצאות קבועות עם יום חיוב (או שהן יופיעו בדף חשבון), הן יופיעו כאן.</p>
      )}
    </div>
  );
}
