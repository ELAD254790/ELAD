import type { Txn } from "../lib/types";
import { catLabel } from "../lib/categories";
import { CatIcon, Money } from "./ui";
import { ThumbsDown, ThumbsUp, Repeat } from "lucide-react";

export function TxnRow({ t, onClick, selected, onSelect }: { t: Txn; onClick?: () => void; selected?: boolean; onSelect?: () => void }) {
  const sign = t.kind === "income" || t.kind === "refund" ? 1 : t.kind === "transfer" ? 0 : -1;
  return (
    <div className="li" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick?.()} style={selected ? { background: "var(--plane-2)" } : undefined}>
      {onSelect ? (
        <button
          className="check"
          role="checkbox"
          aria-checked={!!selected}
          aria-label="בחר"
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
        >
          {selected && "✓"}
        </button>
      ) : (
        <span className="li-icon">
          <CatIcon id={t.category} />
        </span>
      )}
      <div>
        <div className="li-title">
          {t.merchant}
          {t.worth === "regret" && <ThumbsDown size={13} style={{ marginInlineStart: 6, color: "var(--bad)", verticalAlign: "-1px" }} />}
          {t.worth === "worth" && <ThumbsUp size={13} style={{ marginInlineStart: 6, color: "var(--good)", verticalAlign: "-1px" }} />}
        </div>
        <div className="li-sub">
          {catLabel(t.category)}
          {t.fixedId && (
            <>
              {" "}
              · <Repeat size={11} style={{ verticalAlign: "-1px" }} /> קבועה
            </>
          )}
          {t.installment && t.installment.total > 1 && ` · תשלום ${t.installment.index}/${t.installment.total}`}
          {t.share !== undefined && t.share < 1 && ` · החלק שלי ${Math.round(t.share * 100)}%`}
          {t.tags?.length ? ` · #${t.tags.join(" #")}` : ""}
          {t.note && ` · ${t.note}`}
        </div>
      </div>
      <div className="li-amt">
        <Money v={sign === 0 ? t.amount : sign * t.amount} className={sign > 0 ? "good" : sign === 0 ? "muted" : ""} />
      </div>
    </div>
  );
}
