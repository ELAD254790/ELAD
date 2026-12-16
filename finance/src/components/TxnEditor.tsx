import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Necessity, Txn, TxnKind, Worth } from "../lib/types";
import { catsForKind, CAT } from "../lib/categories";
import { Field, NumInput, Seg, Sheet } from "./ui";
import { useData } from "../lib/store";
import { hourlyRate } from "../lib/analytics";

export const KIND_LABEL: Record<TxnKind, string> = {
  expense: "הוצאה",
  income: "הכנסה",
  refund: "זיכוי",
  transfer: "העברה פנימית",
  investment: "חיסכון/השקעה",
};

export const NEC_LABEL: Record<Necessity, string> = { need: "צורך", want: "רצון", save: "חיסכון" };
export const WORTH_LABEL: Record<Worth, string> = { worth: "היה שווה", meh: "ככה ככה", regret: "חבל על הכסף" };

type Editable = Pick<Txn, "date" | "amount" | "kind" | "merchant" | "category" | "necessity" | "note" | "installment" | "worth" | "fixedId" | "payment" | "share" | "tags">;

export function TxnEditor<T extends Editable>({
  value,
  onSave,
  onDelete,
  onClose,
  title = "עריכת תנועה",
  onAsk,
}: {
  value: T;
  onSave: (v: T) => void;
  onDelete?: () => void;
  onClose: () => void;
  title?: string;
  onAsk?: (question: string) => void;
}) {
  const d = useData();
  const [v, setV] = useState<T>(value);
  const up = (patch: Partial<Editable>) => setV((x) => ({ ...x, ...patch }));
  const cats = catsForKind(v.kind);
  const hourly = hourlyRate(d);
  const allTags = [...new Set(Object.values(d.months).flatMap((m) => m.txns.flatMap((t) => t.tags ?? [])))].sort();
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(v);
        }}
      >
        <Seg<TxnKind>
          value={v.kind}
          label="סוג"
          onChange={(k) => {
            const ok = catsForKind(k).some((c) => c.id === v.category);
            up({ kind: k, category: ok ? v.category : catsForKind(k)[0].id });
          }}
          options={(Object.keys(KIND_LABEL) as TxnKind[]).map((k) => ({ v: k, l: KIND_LABEL[k] }))}
        />
        <div className="grid-2">
          <Field label="סכום (₪)">
            <NumInput id="te-amount" value={v.amount} onChange={(n) => up({ amount: Math.abs(n ?? 0) })} />
          </Field>
          <Field label="תאריך">
            <input id="te-date" type="date" className="input" value={v.date} onChange={(e) => up({ date: e.target.value })} />
          </Field>
        </div>
        {hourly > 0 && v.kind === "expense" && v.amount > 0 && (
          <p className="small muted">
            זה <b className="num">{(v.amount / hourly).toFixed(1)}</b> שעות עבודה שלך.
          </p>
        )}
        <Field label="בית עסק / תיאור">
          <input id="te-merchant" className="input" value={v.merchant} onChange={(e) => up({ merchant: e.target.value })} />
        </Field>
        <Field label="קטגוריה">
          <select
            id="te-cat"
            className="select"
            value={v.category}
            onChange={(e) => up({ category: e.target.value, necessity: CAT[e.target.value]?.necessity })}
          >
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        {(v.kind === "expense" || v.kind === "refund") && (
          <div className="grid-2">
            <Field label="סוג הוצאה">
              <Seg<Necessity>
                value={v.necessity ?? CAT[v.category]?.necessity ?? "want"}
                onChange={(n) => up({ necessity: n })}
                options={[
                  { v: "need", l: "צורך" },
                  { v: "want", l: "רצון" },
                ]}
              />
            </Field>
            <Field label="תשלומים">
              <div className="row" style={{ gap: 6 }}>
                <NumInput id="te-inst-i" value={v.installment?.index} placeholder="מס׳" onChange={(n) => up({ installment: n ? { index: n, total: v.installment?.total ?? n } : null })} />
                <span className="muted">מתוך</span>
                <NumInput id="te-inst-t" value={v.installment?.total} placeholder="סה״כ" onChange={(n) => up({ installment: n ? { index: v.installment?.index ?? 1, total: n } : null })} />
              </div>
            </Field>
          </div>
        )}
        {v.kind === "expense" && (
          <Field label={`החלק שלי${v.share !== undefined && v.share < 1 ? ` · ₪${Math.round(v.amount * v.share)}` : ""}`}>
            <Seg<string>
              value={v.share === undefined ? "1" : String(v.share)}
              onChange={(x) => up({ share: x === "1" ? undefined : Number(x) })}
              options={[
                { v: "1", l: "הכל שלי" },
                { v: "0.5", l: "חצי" },
                { v: "0.33", l: "שליש" },
                { v: "0.25", l: "רבע" },
              ]}
            />
          </Field>
        )}
        {v.kind === "expense" && (
          <Field label="היה שווה את זה?">
            <Seg<Worth | "none">
              value={v.worth ?? "none"}
              onChange={(w) => up({ worth: w === "none" ? undefined : w })}
              options={[
                { v: "worth", l: "היה שווה" },
                { v: "meh", l: "ככה ככה" },
                { v: "regret", l: "חבל" },
                { v: "none", l: "לא דירגתי" },
              ]}
            />
          </Field>
        )}
        <Field label="תגית (טיול, אירוע, פרויקט)" hint="למשל: יוון 2026 · חתונה של דנה · שיפוץ. מופרד בפסיק">
          <input
            id="te-tags"
            className="input"
            list="te-tag-list"
            value={(v.tags ?? []).join(", ")}
            onChange={(e) => {
              const tags = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
              up({ tags: tags.length ? tags : undefined });
            }}
          />
          <datalist id="te-tag-list">
            {allTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="הערה">
          <textarea id="te-note" className="textarea" style={{ minHeight: 70 }} value={v.note ?? ""} onChange={(e) => up({ note: e.target.value || undefined })} placeholder="על מה זה היה? (עוזר ליועץ להבין)" />
        </Field>
        {d.fixed.length > 0 && v.kind !== "income" && (
          <Field label="שייך להוצאה קבועה">
            <select id="te-fixed" className="select" value={v.fixedId ?? ""} onChange={(e) => up({ fixedId: e.target.value || undefined })}>
              <option value="">— לא —</option>
              {d.fixed
                .filter((f) => f.active)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        {onAsk && v.kind === "expense" && (
          <button
            type="button"
            className="btn ghost sm"
            style={{ justifySelf: "start" }}
            onClick={() => onAsk(`הוצאתי ${v.amount} ש״ח ב${v.merchant} (${v.date}${v.note ? `, ${v.note}` : ""}). זה היה הגיוני? כמה אני מוציא שם בדרך כלל, ומה היית עושה במקומי?`)}
          >
            שאל את היועץ על ההוצאה הזו
          </button>
        )}
        <div className="row" style={{ marginTop: 6 }}>
          {onDelete && (
            <button type="button" className="btn danger" onClick={onDelete}>
              <Trash2 size={17} /> מחק
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            ביטול
          </button>
          <button type="submit" className="btn primary">
            שמירה
          </button>
        </div>
      </form>
    </Sheet>
  );
}
