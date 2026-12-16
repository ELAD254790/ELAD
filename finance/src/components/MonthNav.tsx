import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, currentMonth, monthName } from "../lib/format";
import { useMonth } from "../lib/services";

export function MonthNav({ value, onChange }: { value?: string; onChange?: (m: string) => void } = {}) {
  const [gm, gset] = useMonth();
  const m = value ?? gm;
  const setM = onChange ?? gset;
  const cur = currentMonth();
  return (
    <div className="row" style={{ gap: 2 }}>
      <button className="icon-btn" onClick={() => setM(addMonths(m, -1))} aria-label="חודש קודם">
        <ChevronRight size={20} />
      </button>
      <button className="btn ghost sm" style={{ minWidth: 118, fontSize: 15.5 }} onClick={() => setM(cur)} title="חזרה לחודש הנוכחי">
        {monthName(m)}
      </button>
      <button className="icon-btn" onClick={() => setM(addMonths(m, 1))} disabled={m >= cur} aria-label="חודש הבא">
        <ChevronLeft size={20} />
      </button>
    </div>
  );
}
