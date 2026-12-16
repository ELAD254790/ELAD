import { useMemo, useState } from "react";
import { ThumbsDown, ThumbsUp, Meh } from "lucide-react";
import type { Txn, Worth } from "../lib/types";
import { store, useData } from "../lib/store";
import { CAT, catLabel } from "../lib/categories";
import { CatIcon, Money } from "./ui";
import { shortDate } from "../lib/format";

/** Rate purchases "was it worth it?" — the signal behind value-based advice. */
export function WorthQuick({ txns, limit = 8, title = "היה שווה את זה?" }: { txns?: Txn[]; limit?: number; title?: string }) {
  const d = useData();
  const [done, setDone] = useState<Record<string, Worth>>({});
  const pool = useMemo(() => {
    const ids = txns ? new Set(txns.map((t) => t.id)) : null;
    const live = Object.values(d.months)
      .flatMap((m) => m.txns)
      .filter((t) => (ids ? ids.has(t.id) : true));
    return live
      .filter((t) => t.kind === "expense" && !t.worth && !t.fixedId && t.amount >= 30 && (!t.installment || t.installment.index <= 1) && (t.necessity ?? CAT[t.category]?.necessity) !== "need")
      .sort((a, b) => b.amount - a.amount)
      .slice(0, limit);
  }, [d.months, txns, limit]);
  const left = pool.filter((t) => !done[t.id]);
  if (!pool.length) return null;
  const rate = (t: Txn, w: Worth) => {
    setDone((x) => ({ ...x, [t.id]: w }));
    store.upsertTxns([{ ...t, worth: w }]);
  };
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        <span className="small muted">{left.length ? `${left.length} לדירוג` : "תודה — זה נכנס לניתוח"}</span>
      </div>
      <p className="muted small" style={{ marginBottom: 10 }}>
        שתי שניות לכל הוצאה. ככה היועץ יודע מה לחתוך ועל מה להגן.
      </p>
      <div className="list">
        {pool.map((t) => (
          <div key={t.id} className="li" style={{ cursor: "default", opacity: done[t.id] ? 0.5 : 1 }}>
            <span className="li-icon">
              <CatIcon id={t.category} />
            </span>
            <div>
              <div className="li-title">{t.merchant}</div>
              <div className="li-sub">
                {catLabel(t.category)} · <span className="num">{shortDate(t.date)}</span> · <Money v={t.amount} />
              </div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button className={`icon-btn ${done[t.id] === "worth" ? "on" : ""}`} onClick={() => rate(t, "worth")} aria-label="היה שווה" title="היה שווה">
                <ThumbsUp size={18} />
              </button>
              <button className={`icon-btn ${done[t.id] === "meh" ? "on" : ""}`} onClick={() => rate(t, "meh")} aria-label="ככה ככה" title="ככה ככה">
                <Meh size={18} />
              </button>
              <button className={`icon-btn ${done[t.id] === "regret" ? "on" : ""}`} onClick={() => rate(t, "regret")} aria-label="חבל על הכסף" title="חבל על הכסף">
                <ThumbsDown size={18} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
