import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Search, Shapes, Trash2, Tags, X, Sparkles } from "lucide-react";
import { useAI } from "../lib/services";
import { suggestCategories, type CatSuggestion } from "../lib/ai";
import type { AIError } from "../lib/platform";
import { store, useData } from "../lib/store";
import { go, setIntent, takeIntent, useMonth } from "../lib/services";
import { allTxns, spendValue } from "../lib/analytics";
import { brandForms, CATEGORIES, catLabel, CAT, normalizeMerchant } from "../lib/categories";
import { dayLabel, ils, monthName, monthOf } from "../lib/format";
import { saveFile } from "../lib/platform";
import type { Txn, TxnKind } from "../lib/types";
import { TxnRow } from "../components/TxnRow";
import { TxnEditor, KIND_LABEL } from "../components/TxnEditor";
import { MonthNav } from "../components/MonthNav";
import { CatBadge, Money, Sheet, toast } from "../components/ui";
import { CategoryPicker, searchCategories } from "../components/CategoryPicker";
import { merchantIndex } from "../lib/memory";
import { DupBanner, DupCleaner } from "../components/DupCleaner";

export default function Activity() {
  const d = useData();
  const [month] = useMonth();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [pickCat, setPickCat] = useState(false);
  const [kind, setKind] = useState<TxnKind | "">("");
  const [scope, setScope] = useState<"month" | "all">("month");
  const [day, setDay] = useState("");
  const [tag, setTag] = useState("");
  const [editing, setEditing] = useState<Txn | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [recat, setRecat] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const ai = useAI();
  const [sugBusy, setSugBusy] = useState(false);
  const [sugs, setSugs] = useState<CatSuggestion[] | null>(null);
  const [dupOpen, setDupOpen] = useState(false);

  useEffect(() => {
    const i = takeIntent();
    if (i?.type === "dups") setDupOpen(true);
    if (i?.type === "filter") {
      if (i.category) setCat(i.category);
      if (i.date) setDay(i.date);
    }
    if (i?.type === "edit-txn") {
      const t = allTxns(store.get().data).find((x) => x.id === i.id);
      if (t) setEditing(t);
    }
  }, []);

  const list = useMemo(() => {
    const needle = normalizeMerchant(q);
    const forms = brandForms(q);
    return allTxns(d).filter((t) => {
      if (scope === "month" && monthOf(t.date) !== month) return false;
      if (day && t.date !== day) return false;
      if (cat && t.category !== cat) return false;
      if (kind && t.kind !== kind) return false;
      if (tag && !(t.tags ?? []).includes(tag)) return false;
      if (needle) {
        const hay = normalizeMerchant(`${t.merchant} ${t.note ?? ""} ${t.raw ?? ""} ${catLabel(t.category)}`);
        if (!forms.some((f) => hay.includes(f)) && !String(t.amount).includes(q.trim())) return false;
      }
      return true;
    });
  }, [d, q, cat, kind, scope, month, day, tag]);
  const tags = useMemo(() => [...new Set(allTxns(d).flatMap((t) => t.tags ?? []))].sort(), [d]);
  const merchants = useMemo(() => merchantIndex(d, allTxns(d)), [d]);
  const catHits = useMemo(() => (q.trim().length >= 2 && !cat ? searchCategories(q, CATEGORIES, merchants).slice(0, 4) : []), [q, cat, merchants]);

  const groups = useMemo(() => {
    const g = new Map<string, Txn[]>();
    for (const t of list) g.set(t.date, [...(g.get(t.date) ?? []), t]);
    return [...g.entries()];
  }, [list]);

  const total = list.reduce((a, t) => a + spendValue(t), 0);
  const income = list.reduce((a, t) => a + (t.kind === "income" ? t.amount : 0), 0);

  const unsorted = list.filter((t) => t.kind === "expense" && (t.category === "other" || (t.category === "transfers" && !t.note)));
  const askClaude = async () => {
    if (!ai) return;
    setSugBusy(true);
    try {
      const res = await suggestCategories(ai, d, unsorted);
      const changed = res.filter((r) => unsorted.find((t) => t.id === r.id)?.category !== r.category);
      if (!changed.length) toast("Claude לא מצא סיווג טוב יותר — כדאי להוסיף הערה לתנועות האלה");
      else setSugs(changed);
    } catch (e) {
      toast((e as AIError).message);
    } finally {
      setSugBusy(false);
    }
  };

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const exportCsv = async () => {
    const rows = [["תאריך", "בית עסק", "סכום", "סוג", "קטגוריה", "הערה", "תשלומים"]];
    for (const t of list) rows.push([t.date, t.merchant, String(t.amount), KIND_LABEL[t.kind], catLabel(t.category), t.note ?? "", t.installment ? `${t.installment.index}/${t.installment.total}` : ""]);
    const csv = "\ufeff" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const r = await saveFile(`matzpen-${scope === "month" ? month : "all"}.csv`, csv);
    if (r === "unavailable") toast("הורדה לא זמינה כאן");
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>תנועות</h1>
          <p>
            {list.length} תנועות · הוצאות <Money v={total} />
            {income > 0 && (
              <>
                {" "}
                · הכנסות <Money v={income} />
              </>
            )}
          </p>
        </div>
        {scope === "month" && <MonthNav />}
      </div>

      <DupBanner onOpen={() => setDupOpen(true)} />
      {dupOpen && <DupCleaner onClose={() => setDupOpen(false)} />}
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <div style={{ position: "relative", flex: "1 1 240px" }}>
          <Search size={18} style={{ position: "absolute", insetInlineStart: 12, top: 14, color: "var(--muted)" }} />
          <input id="act-q" className="input" style={{ paddingInlineStart: 38 }} placeholder="חיפוש: בית עסק, קטגוריה, הערה, סכום" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button id="act-cat" type="button" className="cat-btn" style={{ flex: "0 1 auto" }} onClick={() => setPickCat(true)} aria-label="סינון לפי קטגוריה">
          {cat ? <CatBadge id={cat} small /> : <Shapes size={17} />}
          <span>{cat ? catLabel(cat) : "כל הקטגוריות"}</span>
          <ChevronDown size={15} />
        </button>
        {pickCat && (
          <CategoryPicker
            everything
            title="סינון לפי קטגוריה"
            value={cat}
            onClose={() => setPickCat(false)}
            onClear={() => {
              setCat("");
              setPickCat(false);
            }}
            onPick={(c) => {
              setCat(c);
              setPickCat(false);
            }}
          />
        )}
        <select id="act-kind" className="select" style={{ width: "auto", flex: "0 1 150px" }} value={kind} onChange={(e) => setKind(e.target.value as TxnKind | "")} aria-label="סוג">
          <option value="">כל הסוגים</option>
          {(Object.keys(KIND_LABEL) as TxnKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <div className="seg">
          <button aria-pressed={scope === "month"} onClick={() => setScope("month")}>
            {monthName(month, false)}
          </button>
          <button aria-pressed={scope === "all"} onClick={() => setScope("all")}>
            הכל
          </button>
        </div>
        {unsorted.length > 0 && ai && ai.kind !== "none" && (
          <button className="btn" onClick={askClaude} disabled={sugBusy}>
            <Sparkles size={17} /> {sugBusy ? "חושב…" : `סווג ${unsorted.length} עם Claude`}
          </button>
        )}
        <button
          className={`btn ${selecting ? "primary" : "ghost"}`}
          onClick={() => {
            setSelecting(!selecting);
            setSel(new Set());
          }}
        >
          {selecting ? "סיום בחירה" : "בחירה"}
        </button>
        <button className="btn ghost" onClick={exportCsv} title="ייצוא ל-CSV">
          <Download size={18} /> CSV
        </button>
      </div>
      {catHits.length > 0 && (
        <div className="row wrap cat-hits" style={{ marginBottom: 10, gap: 6 }}>
          <span className="small muted">קטגוריות שמתאימות:</span>
          {catHits.map((c) => (
            <button
              key={c.id}
              className="chip"
              onClick={() => {
                setCat(c.id);
                setQ("");
              }}
            >
              <CatBadge id={c.id} small /> {c.label}
            </button>
          ))}
        </div>
      )}
      {tags.length > 0 && (
        <div className="row wrap" style={{ marginBottom: 10, gap: 6 }}>
          {tags.map((tg) => (
            <button
              key={tg}
              className={`chip ${tag === tg ? "solid" : ""}`}
              onClick={() => {
                setTag(tag === tg ? "" : tg);
                if (tag !== tg) setScope("all");
              }}
            >
              #{tg}
            </button>
          ))}
        </div>
      )}
      {(cat || day || kind) && (
        <div className="row wrap" style={{ marginBottom: 10 }}>
          {cat && (
            <button className="chip solid" onClick={() => setCat("")}>
              {catLabel(cat)} <X size={13} />
            </button>
          )}
          {day && (
            <button className="chip solid" onClick={() => setDay("")}>
              {dayLabel(day)} <X size={13} />
            </button>
          )}
          {kind && (
            <button className="chip solid" onClick={() => setKind("")}>
              {KIND_LABEL[kind]} <X size={13} />
            </button>
          )}
        </div>
      )}

      {sel.size > 0 && (
        <div className="banner" style={{ marginBottom: 12, position: "sticky", top: 70, zIndex: 10 }}>
          <span>{sel.size} נבחרו</span>
          <div className="row">
            <button className="btn sm" onClick={() => setRecat(true)}>
              <Tags size={16} /> שינוי קטגוריה
            </button>
            <button
              className="btn sm danger"
              onClick={async () => {
                await store.deleteTxns([...sel]);
                toast(`נמחקו ${sel.size}`, { label: "בטל", run: () => store.undo() });
                setSel(new Set());
                setSelecting(false);
              }}
            >
              <Trash2 size={16} /> מחיקה
            </button>
            <button className="btn sm ghost" onClick={() => setSel(new Set(list.map((t) => t.id)))}>
              הכל ({list.length})
            </button>
            <button className="btn sm ghost" onClick={() => setSel(new Set())}>
              ניקוי
            </button>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="empty">
          <h2>{q || cat || kind ? "אין התאמות" : "אין תנועות"}</h2>
          {!q && !cat && !kind && (
            <a className="btn accent" href="#add">
              הוסף צילומי מסך
            </a>
          )}
        </div>
      ) : (
        <div className="list">
          {groups.map(([date, ts]) => {
            const dayTotal = ts.reduce((a, t) => a + spendValue(t), 0);
            return (
              <div key={date}>
                <div className="day-head">
                  <span>{dayLabel(date)}</span>
                  <span className="money">{dayTotal ? ils(-dayTotal) : ""}</span>
                </div>
                {ts.map((t) => (
                  <TxnRow
                    key={t.id}
                    t={t}
                    onClick={() => (selecting ? toggle(t.id) : setEditing(t))}
                    selected={sel.has(t.id)}
                    onSelect={selecting ? () => toggle(t.id) : undefined}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <TxnEditor
          value={editing}
          onAsk={(q) => {
            setIntent({ type: "ask", text: q });
            go("advisor");
          }}
          onClose={() => setEditing(null)}
          onDelete={async () => {
            await store.deleteTxns([editing.id]);
            toast("נמחק", { label: "בטל", run: () => store.undo() });
            setEditing(null);
          }}
          onSave={async (v) => {
            const changedCat = v.category !== editing.category || v.necessity !== editing.necessity;
            await store.upsertTxns([v], "עריכת תנועה");
            if (changedCat && (v.kind === "expense" || v.kind === "refund")) {
              await store.learn([{ merchant: v.merchant, category: v.category, necessity: v.necessity }]);
              const same = allTxns(store.get().data).filter((t) => t.id !== v.id && normalizeMerchant(t.merchant) === normalizeMerchant(v.merchant) && t.category !== v.category);
              if (same.length) {
                toast(`לעדכן גם ${same.length} תנועות נוספות מ${v.merchant}?`, {
                  label: "עדכן הכל",
                  run: () => store.upsertTxns(same.map((t) => ({ ...t, category: v.category, necessity: v.necessity })), "סיווג מחדש"),
                }, 9000);
              }
            }
            setEditing(null);
          }}
        />
      )}

      {sugs && (
        <Sheet title="הצעות סיווג" onClose={() => setSugs(null)}>
          <div className="list">
            {sugs.map((sg) => {
              const t = allTxns(d).find((x) => x.id === sg.id);
              if (!t) return null;
              return (
                <div key={sg.id} className="li" style={{ cursor: "default", gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <div>
                    <div className="li-title">
                      {t.merchant} · <Money v={t.amount} />
                    </div>
                    <div className="li-sub">
                      {catLabel(t.category)} ← <b>{catLabel(sg.category)}</b>
                      {sg.why ? ` · ${sg.why}` : ""}
                    </div>
                  </div>
                  <button className="icon-btn" aria-label="הסר הצעה" onClick={() => setSugs((x) => x!.filter((y) => y.id !== sg.id))}>
                    <X size={16} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <span className="grow" />
            <button
              className="btn primary"
              onClick={async () => {
                const all = allTxns(d);
                const upd = sugs
                  .map((sg) => {
                    const t = all.find((x) => x.id === sg.id);
                    return t ? { ...t, category: sg.category, necessity: sg.necessity ?? CAT[sg.category]?.necessity } : null;
                  })
                  .filter(Boolean) as Txn[];
                await store.upsertTxns(upd, "סיווג עם Claude");
                await store.learn(upd.map((t) => ({ merchant: t.merchant, category: t.category, necessity: t.necessity })));
                setSugs(null);
                toast(`${upd.length} תנועות סווגו`, { label: "בטל", run: () => store.undo() });
              }}
            >
              החל {sugs.length} הצעות
            </button>
          </div>
        </Sheet>
      )}

      {recat && (
        <Sheet title={`קטגוריה ל-${sel.size} תנועות`} onClose={() => setRecat(false)}>
          <div className="row wrap">
            {CATEGORIES.filter((c) => c.kind === "expense").map((c) => (
              <button
                key={c.id}
                className="chip"
                onClick={async () => {
                  const ts = allTxns(d).filter((t) => sel.has(t.id));
                  await store.upsertTxns(ts.map((t) => ({ ...t, category: c.id, necessity: CAT[c.id].necessity })), "סיווג מחדש");
                  await store.learn(ts.filter((t) => t.kind === "expense").map((t) => ({ merchant: t.merchant, category: c.id, necessity: CAT[c.id].necessity })));
                  setRecat(false);
                  setSel(new Set());
                  setSelecting(false);
                  toast("עודכן", { label: "בטל", run: () => store.undo() });
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
