import { useMemo, useState } from "react";
import { Bike, Coffee, Flame, Gauge, PiggyBank, ShoppingBag, Sofa, Trophy, Utensils, X } from "lucide-react";
import { store, useData } from "../lib/store";
import { challengeStats, CHALLENGES, evaluate, startChallenge, suggestChallenges, windowFor, type ChallengeDef, type ChallengeState, type Suggestion } from "../lib/challenges";
import { ils, parseDate, todayStr } from "../lib/format";
import { go, setIntent } from "../lib/services";
import type { ChallengeType } from "../lib/types";
import { NumInput, toast } from "./ui";

const ICONS: Record<ChallengeDef["icon"], typeof Bike> = { bike: Bike, sofa: Sofa, utensils: Utensils, bag: ShoppingBag, coffee: Coffee, piggy: PiggyBank, gauge: Gauge };
const dm = (s: string) => {
  const x = parseDate(s);
  return `${x.getDate()}/${x.getMonth() + 1}`;
};

export function ChallengeIcon({ def, size = 22 }: { def: ChallengeDef; size?: number }) {
  const I = ICONS[def.icon];
  return (
    <span className="chal-ico">
      <I size={size} />
    </span>
  );
}

const PILL: Record<ChallengeState["status"], { t: string; c: string }> = {
  upcoming: { t: "בקרוב", c: "edge" },
  active: { t: "פעיל", c: "ok" },
  won: { t: "ניצחון", c: "ok" },
  lost: { t: "נשבר", c: "over" },
  quit: { t: "הופסק", c: "edge" },
};

/** Day-by-day dots for short challenges: clean, slipped, still ahead. */
function Days({ s }: { s: ChallengeState }) {
  if (s.days > 14) return null;
  const today = todayStr();
  const slipDays = new Set(s.slips.map((t) => t.date));
  return (
    <div className="chal-days" aria-hidden>
      {Array.from({ length: s.days }, (_, i) => {
        const x = parseDate(s.c.start);
        x.setDate(x.getDate() + i);
        const ds = todayStr(x);
        const cls = slipDays.has(ds) ? "slip" : ds < today || (ds === today && s.status !== "upcoming") ? "clean" : "ahead";
        return <i key={i} className={cls} title={dm(ds)} />;
      })}
    </div>
  );
}

function ActiveCard({ s, onQuit }: { s: ChallengeState; onQuit: () => void }) {
  const share = s.def.mode === "zero" ? s.timeShare : Math.min(1, s.spent / Math.max(1, s.c.target ?? 1));
  const barColor = s.def.mode === "save" ? "var(--save)" : s.def.mode === "cap" ? (share > 0.85 ? "var(--bad)" : share > 0.6 ? "var(--want)" : "var(--good)") : "var(--good)";
  return (
    <div className={`chal ${s.status === "won" ? "done" : s.status === "lost" ? "failed" : ""}`}>
      <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
        <ChallengeIcon def={s.def} />
        <div style={{ flex: 1 }}>
          <div className="row" style={{ gap: 8 }}>
            <b>{s.def.title}</b>
            <span className={`status-pill ${PILL[s.status].c}`}>{PILL[s.status].t}</span>
          </div>
          <div className="small muted">
            {dm(s.c.start)}–{dm(s.c.end)}
            {s.c.target ? ` · ${s.def.mode === "save" ? "יעד" : "תקרה"} ${ils(s.c.target)}` : ""}
          </div>
        </div>
        {(s.status === "active" || s.status === "upcoming") && (
          <button className="btn ghost sm icon" onClick={onQuit} aria-label="הפסק אתגר" title="הפסק">
            <X size={16} />
          </button>
        )}
      </div>
      <p style={{ margin: 0 }}>{s.line}</p>
      <Days s={s} />
      {s.days > 14 && (
        <div className="progress">
          <i style={{ width: `${Math.round(share * 100)}%`, background: barColor }} />
        </div>
      )}
      {s.gained > 0 && s.status !== "lost" && (
        <div className="small good">
          <b>{ils(s.gained)}</b> {s.def.mode === "save" ? "עברו לחיסכון" : "נשארו אצלך לעומת שבוע/חודש רגיל"}
        </div>
      )}
    </div>
  );
}

function SuggestionCard({ s, onStart }: { s: Suggestion; onStart: (target?: number) => void }) {
  const [target, setTarget] = useState<number | undefined>(s.target);
  return (
    <div className="chal suggest">
      <div className="row" style={{ gap: 12 }}>
        <ChallengeIcon def={s.def} />
        <div style={{ flex: 1 }}>
          <b>{s.def.title}</b>
          <div className="small muted">
            {dm(s.start)}–{dm(s.end)}
          </div>
        </div>
        <span className="save-badge">≈ {ils(s.saving)}</span>
      </div>
      <p className="small" style={{ margin: 0, color: "var(--ink-2)" }}>
        {s.def.blurb}
      </p>
      {s.def.mode !== "zero" && (
        <label className="small row" style={{ gap: 8 }}>
          <span className="muted">{s.def.mode === "save" ? "כמה להעביר" : "תקרה"}</span>
          <span style={{ width: 120 }}>
            <NumInput value={target} onChange={setTarget} />
          </span>
          {s.def.mode === "cap" && s.baseline > 0 && <span className="muted">בדרך כלל {ils(s.baseline)}</span>}
        </label>
      )}
      <button className="btn primary" onClick={() => onStart(target)}>
        <Flame size={17} /> מתחילים
      </button>
    </div>
  );
}

export function ChallengesPanel() {
  const d = useData();
  const stats = useMemo(() => challengeStats(d), [d]);
  const sugg = useMemo(() => suggestChallenges(d), [d]);
  const past = stats.states.filter((s) => !stats.active.includes(s)).sort((a, b) => b.c.end.localeCompare(a.c.end));
  const start = (s: Suggestion, target?: number) => {
    store.saveChallenges([...d.challenges, startChallenge(s, target)]);
    toast(`האתגר "${s.def.title}" התחיל. ההתקדמות נבדקת לבד מהתנועות שתזין.`);
  };
  const quit = (id: string) => store.saveChallenges(d.challenges.map((c) => (c.id === id ? { ...c, quit: true } : c)));
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="chal-hero">
        <div>
          <span className="eyebrow">אתגרים</span>
          <h2>ניסויים קצרים, כסף אמיתי</h2>
          <p>כל אתגר נמדד לבד מהתנועות שאתה מזין — לא צריך לסמן כלום. כשמצליחים, רואים כמה כסף זה השאיר אצלך.</p>
        </div>
        <div className="chal-score">
          <div>
            <b className="num">{stats.won}</b>
            <span>ניצחונות</span>
          </div>
          <div>
            <b className="num">{ils(stats.gained)}</b>
            <span>נשארו אצלך</span>
          </div>
          <div>
            <b className="num">{stats.active.length}</b>
            <span>פעילים</span>
          </div>
        </div>
      </div>

      {stats.active.length > 0 && (
        <section>
          <div className="section-head">
            <h2>עכשיו</h2>
          </div>
          <div className="chal-grid">
            {stats.active.map((s) => (
              <ActiveCard key={s.c.id} s={s} onQuit={() => quit(s.c.id)} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>{stats.active.length ? "עוד אתגרים שמתאימים לך" : "אתגרים שמתאימים לך"}</h2>
          <span className="small muted">לפי ההרגלים שלך ב-3 החודשים האחרונים</span>
        </div>
        {sugg.length ? (
          <div className="chal-grid">
            {sugg.map((s) => (
              <SuggestionCard key={s.def.type} s={s} onStart={(t) => start(s, t)} />
            ))}
          </div>
        ) : (
          <p className="muted">כשיהיו קצת יותר תנועות, יופיעו כאן אתגרים שמבוססים על ההרגלים שלך.</p>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <div className="section-head">
            <h2>
              <Trophy size={18} /> היסטוריה
            </h2>
            <span className="small muted">
              {stats.won} מתוך {stats.tried} הצליחו
            </span>
          </div>
          <div className="chal-grid">
            {past.slice(0, 9).map((s) => (
              <ActiveCard key={s.c.id} s={s} onQuit={() => {}} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Which challenge fits a category the critique flagged. */
export const CHALLENGE_FOR: Partial<Record<string, ChallengeType>> = {
  delivery: "no_delivery_week",
  dining: "dining_cap_month",
  shopping: "no_shopping_10",
  clothing: "no_shopping_10",
  entertainment: "no_spend_weekend",
};

export function startByType(type: ChallengeType): boolean {
  const d = store.state.data;
  const def = CHALLENGES[type];
  const s = suggestChallenges(d).find((x) => x.def.type === type) ?? { def, ...windowFor(def), baseline: 0, saving: 0 };
  store.saveChallenges([...d.challenges, startChallenge(s)]);
  toast(`האתגר "${def.title}" התחיל — רואים אותו בתכנון ← אתגרים.`, { label: "לאתגרים", run: () => { setIntent({ type: "plan-tab", tab: "challenges" }); go("plan"); } });
  return true;
}

export { evaluate };
