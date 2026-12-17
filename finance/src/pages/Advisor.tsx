import { useEffect, useMemo, useRef, useState } from "react";
import { Send, Sparkles, RotateCcw, Mic, Check, X, Trash2, ShoppingBag, MessageCircle, FileText, CalendarDays, Gavel } from "lucide-react";
import { YearReview } from "../components/YearReview";
import { CritiqueView } from "../components/CritiqueView";
import { Rich } from "../components/Rich";
import { store, useData } from "../lib/store";
import { takeIntent, useAI, useDictation, useMonth } from "../lib/services";
import { chatRules, chatTools, generateReport, judgePurchase, type PurchaseVerdict } from "../lib/ai";
import { AIError, type Turn } from "../lib/platform";
import { addMonths, currentMonth, ils, monthName, uid } from "../lib/format";
import { catLabel } from "../lib/categories";
import { futureValue, hourlyRate, monthSummary, safeToSpend, checkCommitment } from "../lib/analytics";
import type { Commitment, CutItem, MonthReport, Tone } from "../lib/types";
import { Field, Money, NumInput, Seg, toast } from "../components/ui";
import { Ring } from "../charts/charts";
import { MonthNav } from "../components/MonthNav";
import { TONE_INFO } from "./Welcome";

type Tab = "critique" | "report" | "chat" | "buy" | "year";

export default function Advisor() {
  const [ask] = useState(() => {
    const i = takeIntent();
    return i?.type === "ask" ? i.text : null;
  });
  const [tab, setTab] = useState<Tab>(ask ? "chat" : "critique");
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>ביקורת ויועץ</h1>
          <p>מה חייב לרדת, מה כדאי לצמצם, ממה אפשר לוותר — ועל מה לא לוותר. עם ההסבר המלא לכל דבר.</p>
        </div>
        <Seg<Tab>
          value={tab}
          onChange={setTab}
          label="מצב"
          options={[
            { v: "critique", l: <span className="row" style={{ gap: 6 }}><Gavel size={16} />ביקורת</span> },
            { v: "report", l: <span className="row" style={{ gap: 6 }}><FileText size={16} />דוח Claude</span> },
            { v: "chat", l: <span className="row" style={{ gap: 6 }}><MessageCircle size={16} />שאל</span> },
            { v: "buy", l: <span className="row" style={{ gap: 6 }}><ShoppingBag size={16} />לקנות?</span> },
            { v: "year", l: <span className="row" style={{ gap: 6 }}><CalendarDays size={16} />השנה שלי</span> },
          ]}
        />
      </div>
      {tab === "critique" && <CritiqueView onDeeper={() => setTab("report")} />}
      {tab === "report" && <Report />}
      {tab === "chat" && <Chat initial={ask} />}
      {tab === "buy" && <Buy />}
      {tab === "year" && <YearReview />}
    </div>
  );
}

// =====================================================================================
// Monthly report
// =====================================================================================

const VERDICT: Record<CutItem["verdict"], string> = { cut: "לחתוך", reduce: "להקטין", keep: "בסדר", protect: "לשמור!", reconsider: "להחליט" };

function Report() {
  const d = useData();
  const ai = useAI();
  const [globalMonth] = useMonth();
  // open on the newest month that already has a report, else on the month before (the one worth judging)
  const [month, setMonth] = useState(() => {
    if (d.reports[globalMonth]) return globalMonth;
    const prev = addMonths(currentMonth(), -1);
    if (globalMonth === currentMonth() && (d.reports[prev] || d.months[prev]?.txns.length)) return prev;
    return globalMonth;
  });
  const [tone, setTone] = useState<Tone>(d.profile?.tone ?? "honest");
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const r = d.reports[month];
  const s = monthSummary(d, month);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const run = async () => {
    if (!ai) return;
    setBusy(true);
    setSecs(0);
    setErr(null);
    ctl.current = new AbortController();
    try {
      const rep = await generateReport(ai, d, month, tone, { signal: ctl.current.signal });
      await store.saveReport(rep);
      // close last month's commitments using the review
      if (rep.commitmentsReview?.length) {
        const items = d.commitments.map((c) => {
          if (c.month !== month) return c;
          const rv = rep.commitmentsReview!.find((x) => x.text && c.text.includes(x.text.slice(0, 12)));
          const chk = checkCommitment(c, d);
          const status = chk.kept !== undefined ? (chk.kept ? "kept" : "broken") : rv?.status ?? c.status;
          return { ...c, status } as Commitment;
        });
        await store.saveCommitments(items);
      }
    } catch (e) {
      const ae = e as AIError;
      if (ae.code !== "cancelled") setErr(ae.message);
    } finally {
      setBusy(false);
    }
  };

  const adopt = async (sc: NonNullable<MonthReport["suggestedCommitments"]>[number]) => {
    const target = month === currentMonth() ? month : addMonths(month, 1);
    const c: Commitment = {
      id: uid("c"),
      text: sc.text,
      category: sc.category ?? undefined,
      targetAmount: sc.targetAmount ?? undefined,
      month: target,
      status: "open",
      createdAt: Date.now(),
    };
    await store.saveCommitments([...d.commitments, c]);
    toast(`התחייבות ל${monthName(target, false)} נוספה`);
  };

  if (busy) {
    return (
      <div className="reading">
        <div className="scanner" aria-hidden />
        <h2>היועץ עובר על {monthName(month)}</h2>
        <p className="muted">
          {secs < 15 ? "קורא כל תנועה…" : secs < 35 ? "משווה לחודשים קודמים ולעקרונות…" : secs < 60 ? "מחשב כמה אפשר לחסוך ואיפה…" : "כותב את הביקורת…"} <span className="num">{secs}s</span>
        </p>
        <button className="btn" onClick={() => ctl.current?.abort()}>
          עצור
        </button>
      </div>
    );
  }

  const controls = (
    <div className="row wrap">
      <MonthNav value={month} onChange={setMonth} />
      <Seg<Tone> value={tone} onChange={setTone} label="טון" options={(Object.keys(TONE_INFO) as Tone[]).map((t) => ({ v: t, l: TONE_INFO[t].name }))} />
      <button className={`btn ${r ? "" : "accent"}`} onClick={run} disabled={!ai || ai.kind === "none" || s.count === 0}>
        {r ? <RotateCcw size={17} /> : <Sparkles size={17} />} {r ? "הפק מחדש" : "הפק דוח"}
      </button>
    </div>
  );

  if (!r) {
    return (
      <>
        {controls}
        {err && <div className="banner" style={{ marginTop: 12 }}>{err}</div>}
        <div className="empty" style={{ marginTop: 18 }}>
          <h2>{s.count ? `הדוח של ${monthName(month)} עוד לא הופק` : `אין נתונים ל${monthName(month)}`}</h2>
          <p>
            {s.count
              ? `היועץ יעבור על ${s.count} תנועות, ישווה לחודשים הקודמים ולעקרונות הפיננסיים, ויגיד לך בדיוק מה לחתוך, מה להשאיר, ומה שלושת הצעדים לחודש הבא.${month === currentMonth() ? " החודש עוד לא נגמר — הדוח ישפוט לפי הקצב." : ""}`
              : "הוסף קודם תנועות לחודש הזה."}
          </p>
          {ai?.kind === "none" && <p className="small">כדי להפיק דוח צריך לפתוח את האפליקציה מתוך Claude, או להוסיף מפתח API בהגדרות.</p>}
        </div>
      </>
    );
  }

  const history = Object.values(d.reports)
    .sort((a, b) => (a.month < b.month ? -1 : 1))
    .slice(-8);
  const good = r.cuts.filter((c) => c.verdict === "protect" || c.verdict === "keep");
  const bad = r.cuts.filter((c) => c.verdict !== "protect" && c.verdict !== "keep");
  return (
    <>
      {controls}
      {err && <div className="banner" style={{ marginTop: 12 }}>{err}</div>}
      {history.length > 1 && (
        <div className="row wrap" style={{ marginTop: 14, gap: 6 }}>
          <span className="small muted">ציונים:</span>
          {history.map((h) => (
            <button key={h.month} className={`chip ${h.month === month ? "solid" : ""}`} onClick={() => setMonth(h.month)}>
              {monthName(h.month, false)} <b className="num">{h.grade}</b>
            </button>
          ))}
        </div>
      )}
      <div className="verdict" style={{ marginTop: 18 }}>
        <Ring value={r.score} label={r.grade} sub={`${r.score}/100`} dark size={140} />
        <div>
          <h2>{r.headline}</h2>
          <p>{r.verdict}</p>
          {r.potentialMonthly ? (
            <p style={{ marginTop: 14, opacity: 1 }}>
              <span style={{ background: "var(--accent)", color: "var(--on-accent)", padding: "3px 10px", borderRadius: 4, fontWeight: 700 }}>
                אפשר לפנות כ-<span className="money">{ils(r.potentialMonthly)}</span> בחודש · <span className="money">{ils(r.potentialMonthly * 12)}</span> בשנה
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="cols section">
        <section>
          <div className="section-head">
            <h2>מה לעשות עם כל דבר</h2>
          </div>
          {[...bad, ...good].map((c, i) => (
            <div className="cut" key={i}>
              <span className={`vchip v-${c.verdict}`}>{VERDICT[c.verdict] ?? c.verdict}</span>
              <div>
                <b>{c.what}</b>
                <p className="small" style={{ color: "var(--ink-2)", marginTop: 2 }}>
                  {c.why}
                </p>
              </div>
              {c.monthlySaving ? (
                <span className="small good" style={{ whiteSpace: "nowrap" }}>
                  <Money v={c.monthlySaving} sign /> בחודש
                </span>
              ) : (
                <span />
              )}
            </div>
          ))}
        </section>
        <section>
          <div className="section-head">
            <h2>הצעדים לחודש הבא</h2>
          </div>
          <div className="stack">
            {r.actions.map((a, i) => (
              <div key={i} className="panel">
                <div className="spread">
                  <b>{a.title}</b>
                  {a.amount ? (
                    <span className="small good" style={{ whiteSpace: "nowrap" }}>
                      <Money v={a.amount} sign /> בחודש
                    </span>
                  ) : null}
                </div>
                <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>
                  {a.detail}
                </p>
              </div>
            ))}
          </div>
          {!!r.suggestedCommitments?.length && (
            <div style={{ marginTop: 18 }}>
              <h3 style={{ marginBottom: 8 }}>התחייבויות מוצעות</h3>
              <div className="stack" style={{ gap: 8 }}>
                {r.suggestedCommitments.map((sc, i) => {
                  const exists = d.commitments.some((c) => c.text === sc.text);
                  return (
                    <div key={i} className="spread panel line" style={{ padding: 12 }}>
                      <span className="small">
                        {sc.text}
                        {sc.category && sc.targetAmount ? (
                          <span className="muted">
                            {" "}
                            ({catLabel(sc.category)} עד <Money v={sc.targetAmount} />)
                          </span>
                        ) : null}
                      </span>
                      <button className="btn sm" disabled={exists} onClick={() => adopt(sc)}>
                        {exists ? "אומץ" : "אמץ"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="cols even section">
        <section>
          <div className="section-head">
            <h2>מה לא עובד</h2>
          </div>
          {r.problems.length ? (
            r.problems.map((p, i) => (
              <div key={i} className="cut" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                <div>
                  <b>{p.title}</b>
                  <p className="small" style={{ color: "var(--ink-2)" }}>
                    {p.detail}
                  </p>
                </div>
                {p.amount ? <Money v={p.amount} className="bad small" /> : <span />}
              </div>
            ))
          ) : (
            <p className="muted">לא נמצאו בעיות מהותיות.</p>
          )}
        </section>
        <section>
          <div className="section-head">
            <h2>מה כן עובד</h2>
          </div>
          {r.wins.length ? (
            r.wins.map((w, i) => (
              <div key={i} className="cut" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                <div>
                  <b>{w.title}</b>
                  <p className="small" style={{ color: "var(--ink-2)" }}>
                    {w.detail}
                  </p>
                </div>
                {w.amount ? <Money v={w.amount} className="good small" /> : <span />}
              </div>
            ))
          ) : (
            <p className="muted">היועץ לא מצא משהו להחמיא עליו החודש. זה גם מידע.</p>
          )}
        </section>
      </div>

      {(r.patterns.length > 0 || r.investing || (r.israel?.length ?? 0) > 0) && (
        <div className="cols even section">
          <section>
            {r.patterns.length > 0 && (
              <>
                <div className="section-head">
                  <h2>דפוסים</h2>
                </div>
                <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 8 }}>
                  {r.patterns.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </>
            )}
            {r.investing && (
              <>
                <div className="section-head" style={{ marginTop: 26 }}>
                  <h2>חיסכון והשקעות</h2>
                </div>
                <p className="prose">{r.investing}</p>
              </>
            )}
          </section>
          <section>
            {(r.israel?.length ?? 0) > 0 && (
              <>
                <div className="section-head">
                  <h2>הזדמנויות בישראל</h2>
                </div>
                <div className="stack">
                  {r.israel!.map((t, i) => (
                    <div key={i} className="panel small">
                      {t}
                    </div>
                  ))}
                </div>
              </>
            )}
            {!!r.commitmentsReview?.length && (
              <>
                <div className="section-head" style={{ marginTop: 26 }}>
                  <h2>ההתחייבויות שלך</h2>
                </div>
                {r.commitmentsReview.map((c, i) => (
                  <div key={i} className="cut" style={{ gridTemplateColumns: "auto minmax(0,1fr)" }}>
                    <span className={`vchip ${c.status === "kept" ? "v-protect" : c.status === "broken" ? "v-cut" : "v-keep"}`}>
                      {c.status === "kept" ? "עמדת" : c.status === "broken" ? "לא עמדת" : c.status === "partial" ? "חלקית" : "פתוח"}
                    </span>
                    <div>
                      <b>{c.text}</b>
                      <p className="small muted">{c.comment}</p>
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>
        </div>
      )}
      <Commitments />
      <div className="row wrap section">
        <button
          className="btn"
          onClick={async () => {
            const text = [
              `${monthName(month)} — ${r.grade} (${r.score}/100)`,
              r.headline,
              r.verdict,
              "",
              "מה לעשות:",
              ...r.cuts.map((c) => `• ${VERDICT[c.verdict] ?? c.verdict}: ${c.what} — ${c.why}${c.monthlySaving ? ` (+${ils(c.monthlySaving)} בחודש)` : ""}`),
              "",
              "הצעדים לחודש הבא:",
              ...r.actions.map((a) => `• ${a.title}: ${a.detail}`),
            ].join("\n");
            try {
              await navigator.clipboard.writeText(text);
              toast("הדוח הועתק");
            } catch {
              toast("ההעתקה נחסמה בתצוגה הזו");
            }
          }}
        >
          העתקת הדוח כטקסט
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        הופק {new Date(r.createdAt).toLocaleDateString("he-IL")} · טון: {TONE_INFO[r.tone]?.name}. היועץ הוא כלי עזר ולא ייעוץ פיננסי מורשה.
      </p>
    </>
  );
}

function Commitments() {
  const d = useData();
  const list = [...d.commitments].sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, 12);
  if (!list.length) return null;
  const set = (id: string, status: Commitment["status"]) => store.saveCommitments(d.commitments.map((c) => (c.id === id ? { ...c, status } : c)));
  return (
    <section className="section">
      <div className="section-head">
        <h2>כל ההתחייבויות</h2>
        <span className="small muted">
          {d.commitments.filter((c) => c.status === "kept").length} נשמרו מתוך {d.commitments.filter((c) => c.status !== "open").length}
        </span>
      </div>
      {list.map((c) => {
        const chk = checkCommitment(c, d);
        return (
          <div key={c.id} className="cut" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <div>
              <b>{c.text}</b>
              <p className="small muted">
                {monthName(c.month)}
                {chk.spent !== undefined && (
                  <>
                    {" "}
                    · הוצאת <Money v={chk.spent} /> מתוך <Money v={c.targetAmount ?? 0} />
                  </>
                )}
              </p>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button className={`icon-btn ${c.status === "kept" ? "on" : ""}`} onClick={() => set(c.id, "kept")} aria-label="עמדתי">
                <Check size={17} />
              </button>
              <button className={`icon-btn ${c.status === "broken" ? "on" : ""}`} onClick={() => set(c.id, "broken")} aria-label="לא עמדתי">
                <X size={17} />
              </button>
              <button className="icon-btn" onClick={() => store.saveCommitments(d.commitments.filter((x) => x.id !== c.id))} aria-label="מחק">
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

// =====================================================================================
// Chat
// =====================================================================================

const STARTERS = [
  "איפה אני הכי מבזבז בלי לשים לב?",
  "כמה אני יכול להרשות לעצמי לחופשה בקיץ?",
  "מה המנויים והקבועות שלי עולים בשנה, ומה מיותר?",
  "כדאי לי לסגור הלוואה או להשקיע?",
  "תבנה לי תקציב חודשי ריאלי לפי הנתונים",
  "אם הייתי מוריד משלוחים בחצי, כמה זה היה שווה בעוד 10 שנים?",
];

function Chat({ initial }: { initial?: string | null }) {
  const d = useData();
  const ai = useAI();
  const dict = useDictation();
  const [text, setText] = useState("");
  const [live, setLive] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const msgs = d.chat;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs.length, live]);

  // a question handed over from a transaction: put it in the box, the person sends it
  useEffect(() => {
    if (initial) setText(initial);
  }, [initial]);

  useEffect(() => {
    if (!dict) return;
    const a = dict.onFinal((t) => setText((x) => (x ? x + t : t.trimStart())));
    const b = dict.onState((s) => setListening(s === "listening" || s === "starting"));
    return () => {
      a();
      b();
    };
  }, [dict]);

  const send = async (q: string) => {
    if (!ai || !q.trim() || live !== null) return;
    const userMsg = { role: "user" as const, content: q.trim(), at: Date.now() };
    const history = [...msgs, userMsg];
    await store.saveChat(history);
    setText("");
    setLive("");
    ctl.current = new AbortController();
    const turns: Turn[] = [{ role: "user", content: chatRules(d) }, { role: "assistant", content: "הבנתי. אני מוכן לענות לפי הנתונים." }, ...history.slice(-14).map((m) => ({ role: m.role, content: m.content }))];
    try {
      const r = await ai.ask(turns, {
        tools: ai.tools ? chatTools(d) : undefined,
        cache: false,
        signal: ctl.current.signal,
        onText: (t) => setLive(t),
        tier: "default",
      });
      await store.saveChat([...history, { role: "assistant", content: r.text, at: Date.now() }]);
    } catch (e) {
      const ae = e as AIError;
      if (ae.partial) await store.saveChat([...history, { role: "assistant", content: ae.partial + "\n\n(נקטע)", at: Date.now() }]);
      else if (ae.code !== "cancelled") toast(ae.message);
    } finally {
      setLive(null);
    }
  };

  return (
    <div style={{ maxWidth: 860 }}>
      {msgs.length === 0 && live === null && (
        <div className="stack" style={{ marginBottom: 18 }}>
          <p className="muted">שאל כל דבר על הכסף שלך. היועץ רואה את התנועות, הקבועות, החשבונות והיעדים — ומחשב בעצמו.</p>
          <div className="examples">
            {STARTERS.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)} disabled={!ai || ai.kind === "none"}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="chat">
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" ? <Rich text={m.content} /> : m.content}
          </div>
        ))}
        {live !== null && <div className="msg assistant">{live ? <Rich text={live} /> : "חושב…"}</div>}
        <div ref={end} />
      </div>
      <div className="sticky-bar">
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <textarea
            id="chat-q"
            className="textarea"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={ai?.kind === "none" ? "אין חיבור ל-Claude" : "שאלה על הכסף שלך…"}
            disabled={!ai || ai.kind === "none"}
          />
          {dict && (
            <button
              type="button"
              className={`icon-btn mic ${listening ? "live" : ""}`}
              aria-label="הכתבה"
              onClick={() => {
                if (listening) dict.stop();
                else dict.start().catch(() => toast("הכתבה לא זמינה"));
              }}
            >
              <Mic size={20} />
            </button>
          )}
          {live !== null ? (
            <button type="button" className="btn" onClick={() => ctl.current?.abort()}>
              עצור
            </button>
          ) : (
            <button type="submit" className="btn primary" disabled={!text.trim()} aria-label="שלח">
              <Send size={18} />
            </button>
          )}
        </form>
        {msgs.length > 0 && (
          <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => store.saveChat([])}>
            שיחה חדשה
          </button>
        )}
      </div>
    </div>
  );
}

// =====================================================================================
// Should I buy it?
// =====================================================================================

function Buy() {
  const d = useData();
  const ai = useAI();
  const [item, setItem] = useState("");
  const [price, setPrice] = useState<number | undefined>();
  const [inst, setInst] = useState<number | undefined>(1);
  const [why, setWhy] = useState("");
  const [wanted, setWanted] = useState("");
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState<PurchaseVerdict | null>(null);

  const facts = useMemo(() => {
    if (!price) return null;
    const hourly = hourlyRate(d);
    const sts = safeToSpend(d);
    const fv10 = futureValue(price, 0, 0.05, 10);
    const fv20 = futureValue(price, 0, 0.05, 20);
    return {
      hoursOfWork: hourly ? +(price / hourly).toFixed(1) : null,
      shareOfMonthLeft: sts.left > 0 ? +(price / sts.left).toFixed(2) : null,
      leftThisMonth: Math.round(sts.left),
      ifInvested10y: Math.round(fv10),
      ifInvested20y: Math.round(fv20),
      perMonthIfInstallments: inst && inst > 1 ? Math.round(price / inst) : null,
    };
  }, [price, inst, d]);

  const ask = async () => {
    if (!ai || !price || !item) return;
    setBusy(true);
    setV(null);
    try {
      setV(await judgePurchase(ai, d, { item, price, why, wantedFor: wanted, installments: inst ?? 1 }, facts ?? {}));
    } catch (e) {
      toast((e as AIError).message);
    } finally {
      setBusy(false);
    }
  };

  const label = { buy: "קנה", wait: "חכה", skip: "וותר", cheaper: "קנה זול יותר" };
  return (
    <div className="cols">
      <div className="stack">
        <Field label="מה אתה רוצה לקנות?">
          <input id="buy-item" className="input" value={item} onChange={(e) => setItem(e.target.value)} placeholder="למשל: אייפון חדש, אופניים חשמליים, טיסה לאילת" />
        </Field>
        <div className="grid-2">
          <Field label="מחיר (₪)">
            <NumInput id="buy-price" value={price} onChange={setPrice} />
          </Field>
          <Field label="מספר תשלומים">
            <NumInput id="buy-inst" value={inst} onChange={setInst} />
          </Field>
        </div>
        <Field label="למה אתה רוצה את זה?">
          <textarea id="buy-why" className="textarea" style={{ minHeight: 80 }} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="בכנות. זה עוזר להחלטה." />
        </Field>
        <Field label="כמה זמן אתה כבר רוצה את זה?">
          <Seg
            value={wanted || "none"}
            onChange={(x) => setWanted(x === "none" ? "" : x)}
            options={[
              { v: "היום ראיתי", l: "היום" },
              { v: "כמה ימים", l: "כמה ימים" },
              { v: "כמה שבועות", l: "שבועות" },
              { v: "חודשים", l: "חודשים" },
            ]}
          />
        </Field>
        <button className="btn accent" onClick={ask} disabled={!ai || ai.kind === "none" || !price || !item || busy}>
          <Sparkles size={18} /> {busy ? "חושב…" : "מה היועץ אומר?"}
        </button>
      </div>
      <div className="stack">
        {facts && (
          <div className="panel">
            <h3>המספרים לפני הרגש</h3>
            <div className="stack" style={{ gap: 8, fontSize: 15 }}>
              {facts.hoursOfWork !== null && (
                <div className="spread">
                  <span>שעות עבודה שזה עולה לך</span>
                  <b className="num">{facts.hoursOfWork}</b>
                </div>
              )}
              <div className="spread">
                <span>נשאר להוציא החודש</span>
                <Money v={facts.leftThisMonth} />
              </div>
              {facts.shareOfMonthLeft !== null && (
                <div className="spread">
                  <span>חלק ממה שנשאר החודש</span>
                  <b className="num">{Math.round(facts.shareOfMonthLeft * 100)}%</b>
                </div>
              )}
              {facts.perMonthIfInstallments && (
                <div className="spread">
                  <span>חיוב חודשי בתשלומים</span>
                  <Money v={facts.perMonthIfInstallments} />
                </div>
              )}
              <div className="spread">
                <span>אם היה מושקע, בעוד 10 שנים</span>
                <Money v={facts.ifInvested10y} />
              </div>
              <div className="spread">
                <span>בעוד 20 שנים</span>
                <Money v={facts.ifInvested20y} />
              </div>
              <p className="small muted">חישוב לפי תשואה ריאלית של 5% בשנה.</p>
            </div>
          </div>
        )}
        {v && (
          <div className="verdict" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
            <div>
              <span style={{ background: "var(--accent)", color: "var(--on-accent)", padding: "3px 10px", borderRadius: 4, fontWeight: 700 }}>{label[v.verdict]}</span>
              <h2 style={{ marginTop: 12 }}>{v.headline}</h2>
              <ul style={{ margin: "12px 0 0", paddingInlineStart: 18, display: "grid", gap: 6, opacity: 0.9 }}>
                {v.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              {v.alternative && <p style={{ marginTop: 10 }}>חלופה: {v.alternative}</p>}
              {v.waitDays ? <p style={{ marginTop: 6 }}>תחזור לזה בעוד {v.waitDays} ימים.</p> : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
