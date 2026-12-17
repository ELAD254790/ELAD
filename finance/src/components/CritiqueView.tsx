import { useMemo, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { useData } from "../lib/store";
import { critique, TIER_INFO, windowLabel, type Tier } from "../lib/critique";
import { futureValue } from "../lib/analytics";
import { ils, monthName, pct } from "../lib/format";
import { CatBadge, Money } from "./ui";
import { Donut } from "../charts/charts";
import { StatusCard } from "./Meters";
import { currentMonth, todayStr } from "../lib/format";
import { CHALLENGE_FOR, startByType } from "./Challenges";
import { CHALLENGES } from "../lib/challenges";
import { go, setIntent } from "../lib/services";
import { Flame } from "lucide-react";
import type { ChallengeType } from "../lib/types";

/** Turn a verdict into an experiment: one tap starts the matching challenge. */
function ChallengeCta({ type }: { type: ChallengeType }) {
  const d = useData();
  const running = d.challenges.some((c) => c.type === type && !c.quit && c.end >= todayStr());
  return (
    <div className="crit-cta">
      <span className="small">
        <b>לנסות בפועל:</b> {CHALLENGES[type].title}
      </span>
      {running ? (
        <button
          className="btn sm"
          onClick={() => {
            setIntent({ type: "plan-tab", tab: "challenges" });
            go("plan");
          }}
        >
          האתגר כבר רץ ←
        </button>
      ) : (
        <button className="btn sm primary" onClick={() => startByType(type)}>
          <Flame size={15} /> התחל אתגר
        </button>
      )}
    </div>
  );
}

const TIERS: Tier[] = ["must", "should", "can", "protect", "keep"];
const TIER_COLOR: Record<Tier, string> = { must: "#ff5a4e", should: "#ff8a3d", can: "#f5b82e", protect: "#22b573", keep: "#a9b8b0" };

/** The always-on critique: every category judged, with the full reasoning and what to do. */
export function CritiqueView({ onDeeper }: { onDeeper: () => void }) {
  const d = useData();
  const c = useMemo(() => critique(d), [d]);
  const [open, setOpen] = useState<string | null>(null);
  if (!c.items.length) {
    return (
      <div className="empty">
        <h2>אין עדיין מה לבקר</h2>
        <p>אחרי שתוסיף הוצאות של חודש, כאן תקבל ביקורת מלאה על כל קטגוריה: מה חייב לרדת, מה כדאי לצמצם, ממה אפשר לוותר אם צריך — ועל מה דווקא לא לוותר.</p>
        <a className="btn accent" href="#add">
          הוסף הוצאות
        </a>
      </div>
    );
  }
  const freed = c.totals.must + c.totals.should;
  const counts = Object.fromEntries(TIERS.map((t) => [t, c.items.filter((i) => i.tier === t).length])) as Record<Tier, number>;
  return (
    <>
      <div className="hero" style={{ marginBottom: 8 }}>
        <div className="hero-figure">
          <span className="label">
            ביקורת על {windowLabel(c, (m) => monthName(m, false))} · {c.items.length} קטגוריות נבדקו
          </span>
          <div>
            <div className="big money" style={{ fontSize: "clamp(44px,7vw,72px)" }}>
              {ils(freed)}
            </div>
            <p style={{ marginTop: 10, opacity: 0.9 }}>בחודש אפשר לפנות בצעדים שבחובה ובמומלץ — {ils(freed * 12)} בשנה, וכ-{ils(futureValue(0, freed, 0.05, 10))} בעוד 10 שנים אם מושקע.</p>
          </div>
          <p style={{ opacity: 0.85, fontSize: 15 }}>{c.summary}</p>
        </div>
        <div className="hero-side">
          <StatusCard d={d} month={currentMonth()} />
          <div className="gauge-card">
            <Donut
              size={132}
              parts={TIERS.filter((t) => counts[t]).map((t) => ({ key: t, value: counts[t], color: TIER_COLOR[t], label: TIER_INFO[t].label }))}
              center={String(c.items.length)}
              sub="קטגוריות"
            />
            <div className="stack" style={{ gap: 6 }}>
              {TIERS.filter((t) => counts[t]).map((t) => (
                <div key={t} className="spread small">
                  <span className="row" style={{ gap: 8 }}>
                    <i className="dot" style={{ background: TIER_COLOR[t] }} />
                    {TIER_INFO[t].label}
                  </span>
                  <b>{counts[t]}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {TIERS.map((t) => {
        const items = c.items.filter((i) => i.tier === t);
        if (!items.length) return null;
        return (
          <section key={t}>
            <div className="tier-head">
              <span className={`vchip v-${t}`}>{TIER_INFO[t].label}</span>
              <h2>{TIER_INFO[t].title}</h2>
              {c.totals[t] > 0 && (
                <span className="small muted" style={{ marginInlineStart: "auto" }}>
                  עד <Money v={c.totals[t]} /> בחודש
                </span>
              )}
            </div>
            <p className="small muted" style={{ marginBottom: 10 }}>
              {TIER_INFO[t].blurb}
            </p>
            <div className="stack" style={{ gap: 10 }}>
              {items.map((it) => {
                const isOpen = open === it.category || (open === null && t === "must");
                return (
                  <div key={it.category} className="crit">
                    <button className="crit-head" onClick={() => setOpen(isOpen ? "__none" : it.category)} aria-expanded={isOpen}>
                      <CatBadge id={it.category} />
                      <span>
                        <b style={{ display: "block" }}>{it.headline}</b>
                        <span className="small muted">
                          {ils(it.monthly)} בחודש{it.share ? ` · ${pct(it.share, it.share < 0.1 ? 1 : 0)} מההכנסה` : ""}
                        </span>
                      </span>
                      <span className="row" style={{ gap: 6 }}>
                        {it.saving > 0 && (
                          <span className="small good" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                            <Money v={it.saving} sign />
                          </span>
                        )}
                        <ChevronDown size={18} style={{ transform: isOpen ? "rotate(180deg)" : undefined, transition: "transform .2s" }} />
                      </span>
                    </button>
                    {isOpen && (
                      <div className="crit-body">
                        <div>
                          <b>למה</b>
                          <ul>
                            {it.reasons.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                        {it.tips.length > 0 && t !== "protect" && (
                          <div>
                            <b>{t === "keep" ? "אם בכל זאת רוצים לייעל" : "מה לעשות"}</b>
                            <ul>
                              {it.tips.map((x, i) => (
                                <li key={i}>{x}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {it.saving > 0 && (
                          <p className="small">
                            <b className="good">החיסכון: </b>
                            {ils(it.saving)} בחודש · {ils(it.saving * 12)} בשנה · כ-{ils(futureValue(0, it.saving, 0.05, 10))} בעוד 10 שנים אם מושקע.
                          </p>
                        )}
                        {(t === "must" || t === "should" || t === "can") && CHALLENGE_FOR[it.category] && (
                          <ChallengeCta type={CHALLENGE_FOR[it.category]!} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="panel tint section" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px" }}>
          <b>רוצה ביקורת עמוקה יותר?</b>
          <p className="small muted">הביקורת כאן מחושבת מהמספרים לבד. Claude עובר על כל תנועה, מזהה דפוסים, ומשווה למה שכתבת שחשוב לך.</p>
        </div>
        <button className="btn primary" onClick={onDeeper}>
          <Sparkles size={17} /> דוח מלא מ-Claude
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        הקווים המנחים הם אחוזים מקובלים מההכנסה נטו למשק בית של אדם אחד בישראל (מותאמים למספר הנפשות בסופר ובבית). הם נקודת השוואה, לא חוק.
      </p>
    </>
  );
}
