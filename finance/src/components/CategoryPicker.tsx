import { useMemo, useState } from "react";
import { ChevronDown, Search, Shapes } from "lucide-react";
import { brandForms, CATEGORIES, catLabel, catsForKind, normalizeMerchant, type Category } from "../lib/categories";
import type { TxnKind } from "../lib/types";
import { CatBadge, Sheet } from "./ui";
import { merchantHit, merchantIndex } from "../lib/memory";
import { useData } from "../lib/store";
import { allTxns } from "../lib/analytics";

/** Search categories by name, by what goes in them, or by a typical business ("וולט", "ארנונה"). */
export function searchCategories(q: string, pool: Category[] = CATEGORIES, merchants?: Record<string, string[]>): Category[] {
  const n = normalizeMerchant(q);
  if (!n) return pool;
  const score = (c: Category) => {
    const label = normalizeMerchant(c.label);
    if (label.startsWith(n)) return 5;
    if (label.includes(n)) return 4;
    if (merchantHit(q, merchants?.[c.id])) return 3;
    if (normalizeMerchant(c.hint).includes(n)) return 2;
    const forms = brandForms(q);
    if (
      c.keywords.some((k) => {
        const kk = normalizeMerchant(k);
        if (kk.length < 2) return false;
        return forms.some((f) => kk.includes(f) || (f.length >= 3 && kk.length >= 3 && f.includes(kk)));
      })
    )
      return 1;
    return 0;
  };
  return pool
    .map((c) => [c, score(c)] as const)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);
}

export function CategoryPicker({
  kind,
  value,
  onPick,
  onClose,
  title = "בחר קטגוריה",
  everything,
  onClear,
}: {
  kind?: TxnKind;
  value?: string;
  onPick: (id: string) => void;
  onClose: () => void;
  title?: string;
  /** offer every category, income ones included (for filtering) */
  everything?: boolean;
  /** show a "כל הקטגוריות" choice first */
  onClear?: () => void;
}) {
  const d = useData();
  const [q, setQ] = useState("");
  const pool = everything ? CATEGORIES : kind ? catsForKind(kind) : CATEGORIES.filter((c) => c.kind === "expense");
  const merchants = useMemo(() => merchantIndex(d, allTxns(d)), [d]);
  const list = useMemo(() => searchCategories(q, pool, merchants), [q, pool, merchants]);
  return (
    <Sheet title={title} onClose={onClose}>
      <div style={{ position: "relative", marginBottom: 12 }}>
        <Search size={18} style={{ position: "absolute", insetInlineStart: 14, top: 15, color: "var(--muted)" }} />
        <input
          id="cat-search"
          className="input"
          style={{ paddingInlineStart: 42, borderRadius: 999 }}
          placeholder="חיפוש: מסעדות, דלק, וולט, ארנונה…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && list[0]) onPick(list[0].id);
          }}
          autoComplete="off"
        />
      </div>
      <div className="picker-grid">
        {onClear && !q && (
          <button className={`picker-item ${!value ? "on" : ""}`} onClick={onClear}>
            <span className="cat-badge sm" style={{ ["--c" as string]: "var(--muted)" }}>
              <Shapes size={15} />
            </span>
            <span>
              <b>כל הקטגוריות</b>
              <small>בלי סינון</small>
            </span>
          </button>
        )}
        {list.map((c) => (
          <button key={c.id} className={`picker-item ${c.id === value ? "on" : ""}`} onClick={() => onPick(c.id)}>
            <CatBadge id={c.id} small />
            <span>
              <b>{c.label}</b>
              <small>{c.hint}</small>
            </span>
          </button>
        ))}
        {!list.length && <p className="muted">לא נמצאה קטגוריה. נסה מילה אחרת.</p>}
      </div>
    </Sheet>
  );
}

/** A compact button that shows the category and opens the picker. */
export function CatButton({ id, kind, onChange, compact }: { id: string; kind?: TxnKind; onChange: (id: string) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`cat-btn ${compact ? "compact" : ""}`} onClick={() => setOpen(true)} aria-label={`קטגוריה: ${catLabel(id)}`}>
        <CatBadge id={id} small />
        <span>{catLabel(id)}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <CategoryPicker
          kind={kind}
          value={id}
          onClose={() => setOpen(false)}
          onPick={(c) => {
            onChange(c);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
