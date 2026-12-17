import { useMemo, useState } from "react";
import { Copy, CreditCard, Sparkles } from "lucide-react";
import { store, useData } from "../lib/store";
import { scanDuplicates, type DupGroup } from "../lib/dupes";
import { ils, parseDate } from "../lib/format";
import type { Txn } from "../lib/types";
import { CatBadge, Sheet, toast } from "./ui";

const TYPE: Record<DupGroup["type"], { title: string; blurb: string }> = {
  same: { title: "אותה עסקה נשמרה פעמיים", blurb: "אותו תאריך, אותו סכום, אותו בית עסק — משתי העלאות שונות. נשאר עותק אחד." },
  near: { title: "כנראה אותה עסקה משני מקורות", blurb: "אותו סכום ובית עסק, יום-יומיים הפרש (למשל תאריך עסקה מול תאריך חיוב). כדאי להציץ לפני שמסירים." },
  card: { title: "חיוב כרטיס שכבר מפורט", blurb: "שורה בעו״ש שבה הכרטיס גובה על קניות שכבר נספרו אחת-אחת. היא לא הוצאה נוספת." },
};

const dm = (s: string) => {
  const x = parseDate(s);
  return `${x.getDate()}.${x.getMonth() + 1}`;
};

function Row({ t, tag }: { t: Txn; tag: "keep" | "drop" }) {
  return (
    <div className={`dup-row ${tag === "drop" ? "gone" : ""}`}>
      <CatBadge id={t.category} small />
      <span className="ellipsis">
        <b>{t.merchant}</b> <span className="muted small">· {dm(t.date)}</span>
      </span>
      <span className="row" style={{ gap: 8 }}>
        <b className="num">{ils(t.amount)}</b>
        <span className={`dup-tag ${tag}`}>{tag === "keep" ? "נשאר" : "יוסר"}</span>
      </span>
    </div>
  );
}

function Group({ g, onRemove, onIgnore }: { g: DupGroup; onRemove: () => void; onIgnore: () => void }) {
  return (
    <div className={`dup-group ${g.sure ? "sure" : ""}`}>
      {g.keep && <Row t={g.keep} tag="keep" />}
      {g.remove.map((t) => (
        <Row key={t.id} t={t} tag="drop" />
      ))}
      <div className="small muted">{g.reason}</div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm" onClick={onRemove}>
          הסר את הכפילות
        </button>
        <button className="btn ghost sm" onClick={onIgnore}>
          זו לא כפילות
        </button>
      </div>
    </div>
  );
}

/** Find what is counted twice and clean it up — sure ones in one tap, doubtful ones one by one. */
export function DupCleaner({ onClose }: { onClose: () => void }) {
  const d = useData();
  const groups = useMemo(() => scanDuplicates(d), [d]);
  const [more, setMore] = useState<Record<string, boolean>>({});
  const sure = groups.filter((g) => g.sure);
  const total = groups.reduce((a, g) => a + g.amount, 0);
  const removeAll = async () => {
    const n = sure.reduce((a, g) => a + g.remove.length, 0);
    await store.removeDuplicates(sure);
    toast(`הוסרו ${n} כפילויות · ${ils(sure.reduce((a, g) => a + g.amount, 0))} כבר לא נספרים פעמיים`, { label: "בטל", run: () => store.undo() });
  };
  const ignore = (g: DupGroup) => store.saveSettings({ dupIgnore: [...(d.settings.dupIgnore ?? []), g.key] });
  return (
    <Sheet title="כפילויות" onClose={onClose} wide>
      {groups.length === 0 ? (
        <div className="empty" style={{ padding: 24 }}>
          <Sparkles size={26} />
          <h2>אין כפילויות</h2>
          <p>כל תנועה נספרת פעם אחת. מעכשיו כל העלאה נבדקת מול מה שכבר שמור — גם בשמירה עצמה.</p>
        </div>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          <div className="banner info">
            <Copy size={18} />
            <span>
              <b>
                {groups.length === 1 ? "כפילות אחת" : `${groups.length} כפילויות`}{total > 0 ? ` · ${ils(total)} בהוצאות נספרו פעמיים` : ""}.
              </b>{" "}
              {sure.length === groups.length ? "כולן ודאיות." : `${sure.length} ודאיות, ${groups.length - sure.length} כדאי לבדוק.`} מה שהוסר אפשר להחזיר עם "בטל".
            </span>
          </div>
          {sure.length > 0 && (
            <button className="btn primary" onClick={removeAll} style={{ justifySelf: "start" }}>
              <Sparkles size={17} /> הסר את כל {sure.length === 1 ? "הכפילות הוודאית" : `${sure.length} הכפילויות הוודאיות`}
            </button>
          )}
          {(["same", "card", "near"] as const).map((type) => {
            const list = groups.filter((g) => g.type === type);
            if (!list.length) return null;
            const shown = more[type] ? list : list.slice(0, 6);
            return (
              <section key={type} className="stack" style={{ gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
                    {type === "card" ? <CreditCard size={18} /> : <Copy size={18} />} {TYPE[type].title} ({list.length})
                  </h3>
                  <p className="small muted" style={{ margin: "2px 0 0" }}>
                    {TYPE[type].blurb}
                  </p>
                </div>
                {shown.map((g) => (
                  <Group key={g.key} g={g} onRemove={() => store.removeDuplicates([g])} onIgnore={() => ignore(g)} />
                ))}
                {list.length > shown.length && (
                  <button className="btn ghost sm" style={{ justifySelf: "start" }} onClick={() => setMore({ ...more, [type]: true })}>
                    הצג את כל {list.length}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}

/** A one-line nudge wherever totals are shown, when something is counted twice. */
export function DupBanner({ onOpen }: { onOpen: () => void }) {
  const d = useData();
  const groups = useMemo(() => scanDuplicates(d), [d]);
  if (!groups.length) return null;
  const total = groups.reduce((a, g) => a + g.amount, 0);
  return (
    <div className="banner dup-banner" style={{ marginBottom: 14 }}>
      <span>
        <Copy size={17} style={{ verticalAlign: "-3px" }} /> <b>{groups.length === 1 ? "כפילות אחת" : `${groups.length} כפילויות`}</b>{total > 0 ? ` — ${ils(total)} בהוצאות נספרו פעמיים` : ""}
      </span>
      <button className="btn sm primary" onClick={onOpen}>
        לסדר
      </button>
    </div>
  );
}
