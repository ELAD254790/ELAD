import { useState } from "react";
import { Plus } from "lucide-react";
import { store, useData } from "../lib/store";
import { parseQuick } from "../lib/quick";
import { go, setIntent } from "../lib/services";
import { catLabel } from "../lib/categories";
import { ils } from "../lib/format";
import { toast } from "./ui";

/** One line, one expense, saved at once: "45 פלאפל". Longer stories go to Claude. */
export function QuickAdd() {
  const d = useData();
  const [text, setText] = useState("");
  const submit = async () => {
    const r = parseQuick(text, d);
    if (r.kind === "none") {
      toast("כתוב סכום ועל מה, למשל: 45 פלאפל");
      return;
    }
    if (r.kind === "ai") {
      setIntent({ type: "prefill", text });
      go("add");
      return;
    }
    await store.upsertTxns([r.txn], "הוספה מהירה");
    setText("");
    toast(`${r.txn.merchant} · ${ils(r.txn.amount)} · ${catLabel(r.txn.category)}`, {
      label: "בטל",
      run: () => store.undo(),
    });
  };
  return (
    <form
      className="quick"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="sr" htmlFor="quick-add">
        הוספה מהירה
      </label>
      <input id="quick-add" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="הוספה מהירה: 45 פלאפל · דלק 230 אתמול" autoComplete="off" enterKeyHint="done" />
      <button className="btn primary" aria-label="הוסף" disabled={!text.trim()}>
        <Plus size={18} />
      </button>
    </form>
  );
}
