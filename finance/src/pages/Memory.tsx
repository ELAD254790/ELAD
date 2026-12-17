import { useMemo, useState } from "react";
import { Brain, Plus, Search, Trash2 } from "lucide-react";
import { store, useData } from "../lib/store";
import { allTxns } from "../lib/analytics";
import { CAT, catLabel, normalizeMerchant } from "../lib/categories";
import type { MerchantRule } from "../lib/types";
import { CatBadge, Field, Sheet, toast } from "../components/ui";
import { CatButton } from "../components/CategoryPicker";

/** Everything the app has learned about where you spend: one line per business. */
export default function Memory() {
  const d = useData();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ key: string; rule: MerchantRule; isNew?: boolean } | null>(null);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of allTxns(d)) {
      const k = normalizeMerchant(t.merchant);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  }, [d]);
  const rows = useMemo(() => {
    const n = normalizeMerchant(q);
    return Object.entries(d.rules)
      .filter(([k, r]) => !n || k.includes(n) || normalizeMerchant(catLabel(r.category)).includes(n) || normalizeMerchant(r.about ?? "").includes(n))
      .sort((a, b) => b[1].hits - a[1].hits || b[1].updatedAt - a[1].updatedAt);
  }, [d.rules, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>הזיכרון</h1>
          <p>
            {Object.keys(d.rules).length} בתי עסק שהמערכת כבר מכירה. מה שמופיע כאן מזוהה לבד — גם בסניף אחר ובכתיב אחר — ולא תישאל עליו שוב.
          </p>
        </div>
        <button className="btn accent" onClick={() => setEdit({ key: "", rule: { category: "groceries", hits: 1, updatedAt: Date.now() }, isNew: true })}>
          <Plus size={18} /> ללמד בית עסק
        </button>
      </div>
      <div style={{ position: "relative", marginBottom: 16 }}>
        <Search size={18} style={{ position: "absolute", insetInlineStart: 16, top: 15, color: "var(--muted)" }} />
        <input id="mem-q" className="input" style={{ paddingInlineStart: 44, borderRadius: 999 }} placeholder="חיפוש בית עסק או קטגוריה" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {rows.length === 0 ? (
        <div className="empty">
          <Brain size={34} />
          <h2>{q ? "לא נמצא" : "הזיכרון עוד ריק"}</h2>
          <p>כל פעם שאתה מאשר תנועות, מתקן קטגוריה או עונה על "מה זה?", בית העסק נשמר כאן ומזוהה לבד מהפעם הבאה.</p>
        </div>
      ) : (
        <div className="card-section">
          <div className="list">
            {rows.map(([k, r]) => (
              <button key={k} className="li" onClick={() => setEdit({ key: k, rule: r })}>
                <CatBadge id={r.category} />
                <div>
                  <div className="li-title">{r.name ?? k}</div>
                  <div className="li-sub">
                    {catLabel(r.category)}
                    {r.about ? ` · ${r.about}` : ""}
                    {counts.get(k) ? ` · ${counts.get(k)} תנועות` : ""}
                  </div>
                </div>
                <span className="small muted">{r.hits > 1 ? `אושר ${r.hits} פעמים` : "נלמד"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {edit && <RuleEditor initial={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RuleEditor({ initial, onClose }: { initial: { key: string; rule: MerchantRule; isNew?: boolean }; onClose: () => void }) {
  const [name, setName] = useState(initial.key);
  const [rule, setRule] = useState<MerchantRule>(initial.rule);
  const [aliases, setAliases] = useState((initial.rule.aliases ?? []).join(", "));
  return (
    <Sheet title={initial.isNew ? "ללמד בית עסק" : "עריכת זיכרון"} onClose={onClose}>
      <div className="stack">
        <Field label="שם בית העסק (כפי שמופיע בדף החיוב)">
          <input id="rule-name" className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={!initial.isNew} placeholder="למשל: מסעדת הדגים של שלמה" />
        </Field>
        <Field label="קטגוריה">
          <CatButton id={rule.category} onChange={(c) => setRule((r) => ({ ...r, category: c, necessity: CAT[c]?.necessity }))} />
        </Field>
        <Field label="מה זה? (לא חובה)" hint="עוזר ל-Claude להבין גם שורות דומות">
          <input id="rule-about" className="input" value={rule.about ?? ""} onChange={(e) => setRule((r) => ({ ...r, about: e.target.value || undefined }))} placeholder="למשל: המספרה הקבועה שלי" />
        </Field>
        <Field label="כתיבים נוספים (מופרד בפסיק)" hint="איך זה עוד מופיע בדפי חיוב, למשל באנגלית">
          <input id="rule-alias" className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="AVI HAIR, אבי עיצוב שיער" />
        </Field>
        <div className="row">
          {!initial.isNew && (
            <button
              className="btn danger"
              onClick={() => {
                store.setRule(initial.key, null);
                toast("נמחק מהזיכרון", { label: "בטל", run: () => store.undo() });
                onClose();
              }}
            >
              <Trash2 size={17} /> לשכוח
            </button>
          )}
          <span className="grow" />
          <button
            className="btn primary"
            onClick={() => {
              const key = normalizeMerchant(name);
              if (!key) return toast("צריך שם");
              const al = aliases.split(",").map((a) => a.trim()).filter(Boolean);
              store.setRule(key, { ...rule, aliases: al.length ? al : undefined });
              toast(`${name} → ${catLabel(rule.category)}. מעכשיו מזוהה לבד.`);
              onClose();
            }}
          >
            שמירה
          </button>
        </div>
      </div>
    </Sheet>
  );
}
