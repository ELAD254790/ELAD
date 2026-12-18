import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck, Check, ClipboardPaste, ImagePlus, Mic, PenLine, ScanText, Sparkles, X, CircleAlert, Copy, Repeat, Layers, FileText, Sheet as SheetIcon, HelpCircle } from "lucide-react";
import { ACCEPT, chunkText, fileKind, normalizeImage, preparePdf, prepareSheet, type PreparedFile } from "../lib/files";
import { store, useData } from "../lib/store";
import { useAI, useDictation, takeIntent } from "../lib/services";
import { extract, draftToTxn, planJobs, type ExtractResult } from "../lib/ai";
import { AIError, aiMessage, hotRestore, hotSnapshot } from "../lib/platform";
import type { Draft, Payslip, Txn } from "../lib/types";
import { catLabel, CAT, CATEGORIES, guessCategory, normalizeMerchant } from "../lib/categories";
import { isKnown } from "../lib/memory";
import { CatButton, searchCategories } from "../components/CategoryPicker";
import { CatBadge, CatIcon, Money, toast, Empty } from "../components/ui";
import { TxnEditor, KIND_LABEL } from "../components/TxnEditor";
import { ils, shortDate, todayStr, uid, monthOf, monthName, currentMonth } from "../lib/format";
import { allTxns, safeToSpend } from "../lib/analytics";
import { matchExisting } from "../lib/dupes";
import { Bars } from "../charts/charts";
import { WorthQuick } from "../components/WorthQuick";

const EXAMPLES = [
  "ה-ביט של 150 זה החזר לדני על ארוחה, לא הוצאה שלי",
  "שופרסל של 420 — קניות לשבוע + מתנה לאמא בערך 100",
  "אתמול 45 על פלאפל ו-120 דלק",
  "הוולט של יום חמישי היה לכל המשרד, החזירו לי 200",
];

const STEPS = ["מזהה את סוג המסמך", "קורא כל שורה", "מסווג לפי החוקים שלך", "בודק כפילויות ותשלומים"];

type Phase = "compose" | "reading" | "review" | "done";

export default function Capture() {
  const d = useData();
  // the newest transaction that came from a statement: where the next upload should start
  const lastSaved = useMemo(
    () =>
      allTxns(d)
        .filter((t) => t.source === "screenshot" || t.source === "import")
        .reduce((m, t) => (t.date > m ? t.date : m), ""),
    [d],
  );
  const ai = useAI();
  const dict = useDictation();
  const [phase, setPhase] = useState<Phase>("compose");
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [partial, setPartial] = useState("");
  const [listening, setListening] = useState(false);
  const [over, setOver] = useState(false);
  const [step, setStep] = useState(0);
  const [found, setFound] = useState(0);
  const [job, setJob] = useState("");
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Txn[]>([]);
  const [manual, setManual] = useState(false);
  const [view, setView] = useState<"all" | "check" | "dups">("all");
  const [abouts, setAbouts] = useState<Record<string, string>>({});
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const ctl = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => (fileKind(f) === "image" ? URL.createObjectURL(f) : "")), [files]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);

  // restore work in progress after a page refresh by a new version
  useEffect(() => {
    hotRestore((h) => {
      if (h?.capture?.drafts?.length) {
        setDrafts(h.capture.drafts);
        setResult(h.capture.result);
        setPhase("review");
      } else if (h?.capture?.note) setNote(h.capture.note);
    });
    const i = takeIntent();
    if (i?.type === "prefill") setNote(i.text);
  }, []);
  useEffect(() => {
    hotSnapshot(() => ({ capture: { note, drafts: phase === "review" ? drafts : [], result: phase === "review" ? result : null } }));
  }, [note, drafts, phase, result]);

  // dictation wiring
  useEffect(() => {
    if (!dict) return;
    const a = dict.onPartial((t) => setPartial(t));
    const b = dict.onFinal((t) => {
      setPartial("");
      setNote((n) => (n ? n + t : t.trimStart()));
    });
    const c = dict.onState((s, reason) => {
      setListening(s === "listening" || s === "starting");
      if (s === "idle" && reason && !["stopped", "viewer_stopped", "hidden"].includes(reason)) {
        toast(reason === "not_granted" ? "אין הרשאה למיקרופון. אפשר להקליד." : "ההכתבה נעצרה.");
      }
    });
    return () => {
      a();
      b();
      c();
    };
  }, [dict]);

  const addFiles = useCallback((list: FileList | File[]) => {
    const ok = [...list].filter((f) => fileKind(f));
    if (!ok.length) {
      toast("אפשר להעלות צילומי מסך, PDF או קובצי Excel/CSV");
      return;
    }
    if (ok.length < [...list].length) toast("חלק מהקבצים לא נתמכים ודולגו");
    setFiles((cur) => [...cur, ...ok].slice(0, 30));
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const fl = e.clipboardData?.files;
      if (fl && fl.length && phase === "compose") {
        e.preventDefault();
        addFiles(fl);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [addFiles, phase]);

  const toggleMic = () => {
    if (!dict) return;
    if (listening) {
      dict.stop();
      return;
    }
    dict.start().catch((e: { code?: string }) => {
      setListening(false);
      if (e?.code === "not_granted") toast("ההכתבה לא אושרה. אפשר להקליד.");
      else if (e?.code === "unavailable") toast("הכתבה לא זמינה כאן.");
    });
  };

  const read = async () => {
    if (!ai) return;
    if (!files.length && !note.trim()) {
      toast("צרף צילום מסך או כתוב מה הוצאת");
      return;
    }
    if (listening) await dict?.stop();
    setError(null);
    setPhase("reading");
    setStep(0);
    setFound(0);
    setJob("");
    const timer = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), files.length ? 6000 : 2500);
    ctl.current = new AbortController();
    try {
      const prepared: PreparedFile[] = [];
      for (const f of files) {
        const k = fileKind(f);
        if (k === "pdf") prepared.push(await preparePdf(f, 12, (p) => setJob(`${f.name}: ${p}`)));
        else if (k === "sheet") {
          setJob(`קורא את ${f.name}`);
          prepared.push(await prepareSheet(f));
        } else prepared.push({ name: f.name, kind: "image", images: [await normalizeImage(f)] });
      }
      const jobs = planJobs(prepared, ai.images ? ai.maxImages : 0, (t) => chunkText(t));
      if (!ai.images && jobs.some((j) => j.images.length)) throw new AIError("images_unavailable", aiMessage("images_unavailable"));
      let done = 0,
        cur = 0;
      const r = await extract(ai, d, jobs, note, {
        signal: ctl.current.signal,
        tier: d.settings.accuracy,
        onJob: (i, n) => {
          done += cur;
          cur = 0;
          if (n > 1) setJob(`חלק ${i} מתוך ${n}`);
        },
        onText: (t) => {
          cur = (t.match(/"date"\s*:/g) ?? []).length;
          setFound(done + cur);
        },
      });
      if (!r.drafts.length && !r.payslip && !r.balances.length) {
        // nothing to review: back to the files and words, so one more line of explanation can fix it
        setError(`לא מצאתי תנועות${r.summary ? ` (${r.summary})` : ""}. נסה צילום חד יותר, או כתוב בשורה מה הוצאת.`);
        setPhase("compose");
        return;
      }
      setResult(r);
      setDrafts(r.drafts);
      setView("all");
      setPhase("review");
    } catch (e) {
      const err = e as AIError;
      if (err.code === "cancelled") setPhase("compose");
      else {
        setError(err.message || aiMessage(err.code));
        setPhase("compose");
      }
    } finally {
      clearInterval(timer);
    }
  };

  // while reviewing, the books can change under us (another window saved the same statement): re-check
  useEffect(() => {
    if (phase !== "review") return;
    const open = drafts.filter((x) => !x.duplicateOf && x.include);
    if (!open.length) return;
    const hits = matchExisting(open, allTxns(d), d);
    const sure = [...hits].filter(([, h]) => h.sure);
    if (!sure.length) return;
    const byKey = new Map(sure.map(([i, h]) => [open[i].key, h]));
    setDrafts((list) => list.map((x) => (byKey.has(x.key) ? { ...x, include: false, duplicateOf: byKey.get(x.key)!.of.id, dupReason: byKey.get(x.key)!.reason, dupSure: true } : x)));
    toast(`${sure.length} מהשורות נשמרו בינתיים ממקום אחר — הוצאתי אותן כדי שלא ייספרו פעמיים`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, phase]);

  const include = drafts.filter((x) => x.include);
  const totals = useMemo(() => {
    let spend = 0,
      income = 0;
    for (const x of include) {
      if (x.kind === "expense") spend += x.amount;
      else if (x.kind === "refund") spend -= x.amount;
      else if (x.kind === "income") income += x.amount;
    }
    return { spend, income };
  }, [include]);

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await doSave();
    } finally {
      setSaving(false);
    }
  };
  const doSave = async () => {
    const batch = uid("b");
    const src: Txn["source"] = files.length ? "screenshot" : "text";
    // last look at the books as they are NOW: another window or device may have saved the same statement meanwhile
    const fresh = store.state.data;
    const open = include.filter((x) => !x.duplicateOf);
    const late = new Set<string>();
    for (const [i, hit] of matchExisting(open, allTxns(fresh), fresh)) if (hit.sure) late.add(open[i].key);
    const keep = include.filter((x) => !late.has(x.key));
    const txns = keep.map((x) => draftToTxn(x, src, batch));
    if (txns.length) await store.upsertTxns(txns, `הוספת ${txns.length} תנועות`);
    await store.learn(keep.filter((x) => x.kind === "expense" || x.kind === "refund").map((x) => ({ merchant: x.merchant, category: x.category, necessity: x.necessity, about: abouts[normalizeMerchant(x.merchant)] })));
    if (result?.payslip) {
      const m = txns.find((t) => t.kind === "income" && t.category === "salary")?.date ?? todayStr();
      await store.savePayslip(monthOf(m), result.payslip);
    }
    setSaved(txns);
    setPhase("done");
    setFiles([]);
    setNote("");
    toast(`נשמרו ${txns.length} תנועות${late.size ? ` · ${late.size} כבר היו שמורות ולא נוספו שוב` : ""}`, {
      label: "בטל",
      run: async () => {
        await store.undo();
        setPhase("compose");
      },
    });
  };

  const setDraft = (key: string, patch: Partial<Draft>) => setDrafts((list) => list.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  /** A category fix applies to every row of the same merchant in this batch (rows with their own explanation keep theirs). */
  const patchMerchant = (x: Draft, patch: Partial<Draft>) => {
    if (!("category" in patch)) return setDraft(x.key, patch);
    const key = normalizeMerchant(x.merchant);
    const generic = ["transfers", "cash"].includes(guessCategory(x.merchant) ?? "");
    const same = generic ? [] : drafts.filter((y) => y.key !== x.key && normalizeMerchant(y.merchant) === key && !y.note && y.kind === x.kind && y.category !== patch.category);
    setDrafts((list) => list.map((y) => (y.key === x.key || same.some((z) => z.key === y.key) ? { ...y, ...patch } : y)));
    if (same.length) toast(`עודכנו גם ${same.length} שורות נוספות של ${x.merchant}`);
  };

  // --------------------------------------------------------------------------------- views

  if (phase === "reading") {
    return (
      <div className="page">
        <div className="reading">
          <div className="scanner" aria-hidden />
          <h2>Claude קורא{files.length ? ` ${files.length === 1 ? "קובץ אחד" : `${files.length} קבצים`}` : " את מה שכתבת"}</h2>
          <div className="steps" aria-live="polite">
            {STEPS.map((s, i) => (
              <div key={s} className={i < step ? "done" : i === step ? "on" : "muted"}>
                {s}
              </div>
            ))}
          </div>
          {job && <p className="small">{job}</p>}
          <p className="muted">{found > 0 ? `זוהו ${found} תנועות עד עכשיו…` : "קריאה מדויקת לוקחת בדרך כלל 20–60 שניות."}</p>
          <button className="btn" onClick={() => ctl.current?.abort()}>
            עצור
          </button>
        </div>
      </div>
    );
  }

  if (phase === "done") {
    const months = [...new Set(saved.map((t) => monthOf(t.date)))];
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <h1>נשמר. {saved.length} תנועות בפנים.</h1>
            <p>{months.map((m) => monthName(m)).join(", ")}</p>
          </div>
          <div className="row wrap">
            <button className="btn accent" onClick={() => setPhase("compose")}>
              <ImagePlus size={18} /> עוד צילומים
            </button>
            <a className="btn" href="#home">
              לסקירה
            </a>
          </div>
        </div>
        <DoneSummary saved={saved} />
        <WorthQuick txns={saved} />
      </div>
    );
  }

  if (phase === "review") {
    const low = drafts.filter((x) => x.include && ((x.confidence ?? 1) < 0.7 || x.question));
    const dups = drafts.filter((x) => x.duplicateOf);
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <h1>בדיקה מהירה</h1>
            <p>{result?.summary || "זה מה שמצאתי. תקן מה שצריך ואשר."}</p>
          </div>
          <button className="btn ghost" onClick={() => setPhase("compose")}>
            חזרה
          </button>
        </div>

        {(result?.warnings?.length ?? 0) > 0 && (
          <div className="banner" style={{ marginBottom: 12 }}>
            <span>
              <CircleAlert size={16} style={{ verticalAlign: "-3px" }} /> {result!.warnings.join(" · ")}
            </span>
          </div>
        )}
        {error && <div className="banner">{error}</div>}

        <div className="row wrap" style={{ marginBottom: 12 }}>
          <button className={`chip ${view === "all" ? "solid" : ""}`} onClick={() => setView("all")}>
            {include.length} לשמירה
          </button>
          {low.length > 0 && (
            <button className={`chip warn ${view === "check" ? "solid" : ""}`} onClick={() => setView(view === "check" ? "all" : "check")}>
              {low.length} כדאי לבדוק
            </button>
          )}
          {dups.length > 0 && (
            <button className={`chip plane ${view === "dups" ? "solid" : ""}`} onClick={() => setView(view === "dups" ? "all" : "dups")}>
              <Copy size={13} /> {dups.length} כפילויות סוננו
            </button>
          )}
          {result?.statementTotal ? <Reconcile total={result.statementTotal} drafts={drafts} /> : null}
        </div>

        {(() => {
          const saved = drafts.filter((x) => x.duplicateOf && x.duplicateOf !== "card" && x.dupSure !== false && !drafts.some((y) => y.key === x.duplicateOf));
          if (saved.length < 3 || saved.length < drafts.length * 0.6) return null;
          const fresh = drafts.filter((x) => !x.duplicateOf).length;
          return (
            <div className="banner info" style={{ marginBottom: 14 }}>
              <Copy size={18} />
              <span>
                <b>נראה שהדף הזה כבר הועלה.</b> {saved.length} מתוך {drafts.length} השורות כבר שמורות אצלך, אז הוצאתי אותן.{" "}
                {fresh ? `נשארו ${fresh} חדשות לשמירה.` : "אין כאן שום דבר חדש."}
              </span>
            </div>
          );
        })()}
        <AskUnknown
          drafts={drafts}
          answered={answered}
          abouts={abouts}
          onAnswer={(x, category, about) => {
            const key = normalizeMerchant(x.merchant);
            setDrafts((list) => list.map((y) => (normalizeMerchant(y.merchant) === key ? { ...y, category, necessity: CAT[category]?.necessity, confidence: 1, question: null } : y)));
            if (about !== undefined) setAbouts((a) => ({ ...a, [key]: about }));
            setAnswered((a) => ({ ...a, [key]: true }));
          }}
        />
        {result?.payslip && <PayslipCard p={result.payslip} />}
        {result?.balances?.length ? <BalancesCard balances={result.balances} /> : null}

        <div className="review">
          {drafts
            .filter((x) => (view === "check" ? x.include && ((x.confidence ?? 1) < 0.7 || x.question) : view === "dups" ? x.duplicateOf : true))
            .map((x) => (
              <DraftRow key={x.key} x={x} onToggle={() => setDraft(x.key, { include: !x.include })} onEdit={() => setEditing(x)} onPatch={(p) => patchMerchant(x, p)} />
            ))}
        </div>

        <div className="sticky-bar">
          <div className="spread">
            <div className="small">
              <div>
                הוצאות: <Money v={totals.spend} />
                {totals.income > 0 && (
                  <>
                    {" "}
                    · הכנסות: <Money v={totals.income} />
                  </>
                )}
              </div>
              <div className="muted">התיקונים שלך נלמדים לפעם הבאה</div>
            </div>
            <button className="btn accent" onClick={save} disabled={saving || (!include.length && !result?.payslip)}>
              <Check size={18} /> {saving ? "שומר…" : "אשר ושמור"}
            </button>
          </div>
        </div>

        {editing && (
          <TxnEditor
            title="תיקון"
            value={editing}
            onClose={() => setEditing(null)}
            onDelete={() => {
              setDraft(editing.key, { include: false });
              setEditing(null);
            }}
            onSave={(v) => {
              setDraft(editing.key, { ...v, include: true, question: null, confidence: 1 });
              setEditing(null);
            }}
          />
        )}
      </div>
    );
  }

  // compose
  const canImages = ai ? ai.images : true;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>מה הוצאת?</h1>
          <p>צילומי מסך מהבנק, מהאשראי, מביט או קבלות — ושורה אחת של הסבר. Claude עושה את השאר.</p>
          {lastSaved && (
            <p className="updated-to">
              <CalendarCheck size={15} /> עודכן עד <b>{shortDate(lastSaved)}</b> — העלה מהתאריך הזה והלאה. חפיפה לא מזיקה: מה שכבר שמור מסונן לבד.
            </p>
          )}
        </div>
        <button className="btn ghost" onClick={() => setManual(true)}>
          <PenLine size={18} /> הוספה ידנית
        </button>
      </div>

      {ai?.kind === "none" && (
        <div className="banner" style={{ marginBottom: 14 }}>
          <span>אין חיבור ל-Claude בתצוגה הזו. פתח את האפליקציה מתוך Claude, או הוסף מפתח API בהגדרות. עד אז — הוספה ידנית.</span>
          <a className="btn sm" href="#settings">
            הגדרות
          </a>
        </div>
      )}
      {error && (
        <div className="banner" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          {canImages && (
            <div
              className={`drop ${over ? "over" : ""}`}
              role="button"
              tabIndex={0}
              onClick={() => fileInput.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <ScanText size={40} strokeWidth={1.5} />
              <h2>גרור לכאן צילומי מסך או דף חיוב</h2>
              <p className="muted">צילומים, PDF מהבנק או מחברת האשראי, Excel/CSV שהורדת מהאתר · אפשר גם להדביק (Ctrl+V)</p>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {files.length > 0 && (
            <div className="thumbs">
              {files.map((f, i) => (
                <div className="thumb" key={i}>
                  {fileKind(f) === "image" ? (
                    <img src={urls[i]} alt={`צילום ${i + 1}`} />
                  ) : (
                    <div className="file-tile">
                      {fileKind(f) === "pdf" ? <FileText size={26} /> : <SheetIcon size={26} />}
                      <span>{f.name}</span>
                    </div>
                  )}
                  <button onClick={() => setFiles((x) => x.filter((_, k) => k !== i))} aria-label="הסר">
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="compose">
            <label className="sr" htmlFor="cap-note">
              הסבר
            </label>
            <textarea
              id="cap-note"
              className="textarea"
              value={note + (partial ? (note ? " " : "") + partial : "")}
              onChange={(e) => {
                setPartial("");
                setNote(e.target.value);
              }}
              placeholder={files.length ? "ספר במילים שלך על מה היו ההוצאות. למשל: ה-ביט של 150 זה החזר לחבר, השופרסל כולל מתנה לאמא…" : "או פשוט תכתוב/תגיד: ״אתמול 45 על פלאפל, 120 דלק, ו-300 מתנה ליום הולדת של נועה״"}
            />
            {dict && (
              <button className={`icon-btn mic ${listening ? "live" : ""}`} onClick={toggleMic} aria-label={listening ? "עצור הכתבה" : "הכתבה קולית"} title="הכתבה קולית">
                <Mic size={20} />
              </button>
            )}
          </div>

          <div className="examples">
            {EXAMPLES.map((e) => (
              <button key={e} className="chip" onClick={() => setNote((n) => (n ? `${n}\n${e}` : e))}>
                {e}
              </button>
            ))}
          </div>

          <button className="btn primary" style={{ minHeight: 52, fontSize: 16 }} onClick={read} disabled={!ai || ai.kind === "none" || (!files.length && !note.trim())}>
            <Sparkles size={19} /> {files.length ? (files.length === 1 ? "קרא את הקובץ" : `קרא ${files.length} קבצים`) : "פענח את הטקסט"}
          </button>
        </div>

        <aside className="stack">
          <div className="panel">
            <h3>טיפים לדיוק מקסימלי</h3>
            <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 8, fontSize: 15 }}>
              <li>צלם את כל הרשימה, גם אם זה כמה צילומים חופפים — כפילויות מסוננות אוטומטית.</li>
              <li>כתוב הסבר רק על מה שלא ברור מהמסך: העברות ביט, החזרים, קניות משותפות.</li>
              <li>דף חיוב של כרטיס אשראי + דף עו״ש? החיוב החודשי של הכרטיס בבנק מסומן כהעברה פנימית ולא נספר פעמיים.</li>
              <li>אפשר להעלות גם תלוש שכר — תקבל בדיקה שלו, כולל נקודות זיכוי.</li>
            </ul>
          </div>
          <details className="panel line">
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>איך מורידים דף חיוב או קובץ Excel?</summary>
            <ul style={{ margin: "10px 0 0", paddingInlineStart: 18, display: "grid", gap: 6, fontSize: 14.5 }}>
              <li>באתר או באפליקציה של חברת האשראי: נכנסים לפירוט העסקאות של החודש ומחפשים „ייצוא לאקסל”, „הורדה” או סמל של קובץ. גם ה-PDF של דף החיוב החודשי עובד.</li>
              <li>בבנק: תנועות בעו״ש → ייצוא/הדפסה לאקסל או PDF.</li>
              <li>באפליקציה בטלפון: צילומי מסך של רשימת העסקאות, מלמעלה למטה, עם קצת חפיפה בין צילומים.</li>
              <li>ביט ופייבוקס: צילום של היסטוריית ההעברות + שורה על מה כל העברה.</li>
            </ul>
          </details>
          <div className="panel line">
            <div className="row" style={{ marginBottom: 6 }}>
              <Layers size={18} />
              <b>המערכת זוכרת</b>
            </div>
            <p className="small muted">
              {Object.keys(d.rules).length ? `${Object.keys(d.rules).length} בתי עסק כבר מסווגים לפי התיקונים שלך.` : "כל תיקון שלך נשמר כחוק ומשפר את הקריאה הבאה."}
            </p>
            {d.fixed.length > 0 && (
              <p className="small muted" style={{ marginTop: 6 }}>
                <Repeat size={13} style={{ verticalAlign: "-2px" }} /> {d.fixed.length} הוצאות קבועות מזוהות אוטומטית.
              </p>
            )}
          </div>
          <button className="btn ghost" onClick={async () => {
            try {
              const items = await navigator.clipboard.read?.();
              if (!items) throw new Error();
              const got: File[] = [];
              for (const it of items) for (const t of it.types) if (t.startsWith("image/")) got.push(new File([await it.getType(t)], "paste.png", { type: t }));
              if (got.length) addFiles(got);
              else toast("אין תמונה בלוח");
            } catch {
              toast("הדבק עם Ctrl+V / ⌘V");
            }
          }}>
            <ClipboardPaste size={18} /> הדבק מהלוח
          </button>
        </aside>
      </div>

      {manual && (
        <TxnEditor
          title="הוספה ידנית"
          value={{ date: todayStr(), amount: 0, kind: "expense" as const, merchant: "", category: "groceries", necessity: "need" as const }}
          onClose={() => setManual(false)}
          onSave={async (v) => {
            if (!v.amount || !v.merchant) {
              toast("צריך סכום ותיאור");
              return;
            }
            const t: Txn = { ...v, id: uid("t"), source: "manual", createdAt: Date.now() };
            await store.upsertTxns([t], "הוספת תנועה");
            await store.learn(v.kind === "expense" ? [{ merchant: v.merchant, category: v.category, necessity: v.necessity }] : []);
            setManual(false);
            toast(`נוספה: ${v.merchant} ${ils(v.amount)}`, { label: "בטל", run: () => store.undo() });
          }}
        />
      )}
    </div>
  );
}

function DraftRow({ x, onToggle, onEdit, onPatch }: { x: Draft; onToggle: () => void; onEdit: () => void; onPatch: (p: Partial<Draft>) => void }) {
  const d = useData();
  const known = (x.kind === "expense" || x.kind === "refund") && isKnown(d, x.merchant);
  const low = (x.confidence ?? 1) < 0.7;
  const [answer, setAnswer] = useState("");
  const sign = x.kind === "income" || x.kind === "refund" ? 1 : -1;
  return (
    <div className={`rv ${x.include ? "" : "off"} ${low && x.include ? "low" : ""}`}>
      <button className="check" role="checkbox" aria-checked={x.include} onClick={onToggle} aria-label={x.include ? "הסר מהשמירה" : "כלול"}>
        {x.include && <Check size={16} strokeWidth={3} />}
      </button>
      <button onClick={onEdit} style={{ all: "unset", cursor: "pointer", minWidth: 0 }}>
        <div className="li-title">{x.merchant}</div>
        <div className="meta">
          <CatIcon id={x.category} size={14} />
          <span className="small muted num">{shortDate(x.date)}</span>
          {x.kind !== "expense" && <span className="chip">{KIND_LABEL[x.kind]}</span>}
          {x.installment && (
            <span className="chip">
              תשלום {x.installment.index}/{x.installment.total}
            </span>
          )}
          {x.originalCurrency && x.originalAmount ? (
            <span className="chip">
              <span className="num">
                {x.originalAmount} {x.originalCurrency}
              </span>
            </span>
          ) : null}
          {x.tags?.map((tg) => (
            <span key={tg} className="chip">
              #{tg}
            </span>
          ))}
          {x.share !== undefined && x.share < 1 && <span className="chip">החלק שלי {Math.round(x.share * 100)}%</span>}
          {x.fixedMatch && <span className="chip">קבועה</span>}
          {x.learned ? <span className="chip good">מהזיכרון</span> : known ? <span className="chip good">מוכר</span> : null}
          {x.duplicateOf && <span className="chip warn">{x.duplicateOf === "card" ? "חיוב כרטיס — כבר בפירוט" : x.dupSure === false ? "אולי כפול" : "כבר קיים"}</span>}
          {low && <span className="chip warn">לא בטוח</span>}
          {x.note && <span className="small muted">· {x.note}</span>}
        </div>
        {x.duplicateOf && x.dupReason && !x.include && <div className="small muted dup-why">{x.dupReason}</div>}
      </button>
      <div style={{ textAlign: "end" }}>
        <Money v={sign * x.amount} className={sign > 0 ? "good" : ""} />
        <div>
          <div style={{ marginTop: 4 }}>
            <CatButton id={x.category} kind={x.kind} compact onChange={(c) => onPatch({ category: c, necessity: CAT[c]?.necessity, learned: false })} />
          </div>
        </div>
      </div>
      {x.question && x.include && (
        <div className="q">
          <b>שאלה: </b>
          {x.question}
          <div className="row" style={{ marginTop: 8 }}>
            <input className="input" style={{ minHeight: 38 }} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="תשובה קצרה (נשמרת כהערה)" />
            <button className="btn sm" onClick={() => onPatch({ note: answer || x.note, question: null, confidence: 1 })}>
              אישור
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Does what we read add up to the total printed on the statement? */
function Reconcile({ total, drafts }: { total: number; drafts: Draft[] }) {
  const read = drafts.reduce((a, x) => a + (x.kind === "expense" ? x.amount : x.kind === "refund" ? -x.amount : 0), 0);
  const diff = Math.round((total - read) * 100) / 100;
  if (Math.abs(diff) <= 1)
    return (
      <span className="chip good">
        <Check size={13} /> תואם לסה״כ בדף (<Money v={total} />)
      </span>
    );
  return (
    <span className="chip warn" title="ייתכן שחסרה שורה, או שהסה״כ כולל עמלות או חיובים מחודש אחר">
      הפרש של <Money v={Math.abs(diff)} /> מול הסה״כ בדף (<Money v={total} />)
    </span>
  );
}

function PayslipCard({ p }: { p: Payslip }) {
  const rows: [string, number | undefined][] = [
    ["ברוטו", p.gross],
    ["נטו", p.net],
    ["מס הכנסה", p.incomeTax],
    ["ביטוח לאומי ובריאות", p.nationalInsurance],
    ["פנסיה (עובד)", p.pensionEmployee],
    ["פנסיה (מעסיק)", p.pensionEmployer],
    ["קרן השתלמות (עובד)", p.hishtalmutEmployee],
    ["קרן השתלמות (מעסיק)", p.hishtalmutEmployer],
  ];
  return (
    <div className="panel" style={{ marginBottom: 14 }}>
      <h3>תלוש שכר</h3>
      <div className="grid-2" style={{ gap: 6 }}>
        {rows
          .filter(([, v]) => v !== undefined)
          .map(([l, v]) => (
            <div key={l} className="spread small">
              <span className="muted">{l}</span>
              <Money v={v!} />
            </div>
          ))}
        {p.creditPoints !== undefined && (
          <div className="spread small">
            <span className="muted">נקודות זיכוי</span>
            <span className="num">{p.creditPoints}</span>
          </div>
        )}
      </div>
      {p.notes?.length ? (
        <ul style={{ margin: "12px 0 0", paddingInlineStart: 18, fontSize: 14.5 }}>
          {p.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
      <p className="small muted" style={{ marginTop: 8 }}>
        יישמר יחד עם התנועות לחודש של המשכורת.
      </p>
    </div>
  );
}

function BalancesCard({ balances }: { balances: ExtractResult["balances"] }) {
  const d = useData();
  const apply = () => {
    const accounts = [...d.accounts];
    const today = todayStr();
    for (const b of balances) {
      const match = accounts.find((a) => a.name === b.name || (b.provider && a.provider === b.provider && a.type === b.type));
      if (match) {
        match.balance = b.balance;
        match.history = [...(match.history ?? []).filter((h) => h.date !== today), { date: today, balance: b.balance }];
      } else {
        const type = (["checking", "savings", "brokerage", "pension", "hishtalmut", "gemel", "loan"].includes(b.type) ? b.type : "other_asset") as never;
        accounts.push({
          id: uid("a"),
          name: b.name,
          type,
          provider: b.provider,
          balance: Math.abs(b.balance),
          liquid: b.type === "checking" || b.type === "savings",
          history: [{ date: today, balance: Math.abs(b.balance) }],
        });
      }
    }
    store.saveAccounts(accounts, "עדכון יתרות");
    toast("היתרות עודכנו בהון והשקעות");
  };
  return (
    <div className="panel" style={{ marginBottom: 14 }}>
      <div className="spread">
        <h3 style={{ margin: 0 }}>יתרות שזוהו</h3>
        <button className="btn sm" onClick={apply}>
          עדכן בחשבונות
        </button>
      </div>
      <div className="stack" style={{ gap: 4, marginTop: 10 }}>
        {balances.map((b, i) => (
          <div key={i} className="spread small">
            <span>{b.name}</span>
            <Money v={b.balance} />
          </div>
        ))}
      </div>
    </div>
  );
}

function DoneSummary({ saved }: { saved: Txn[] }) {
  const d = useData();
  const month = monthOf(saved[0]?.date ?? todayStr());
  const sts = safeToSpend(d, month);
  const byCat = new Map<string, number>();
  for (const t of saved) if (t.kind === "expense" || t.kind === "refund") byCat.set(t.category, (byCat.get(t.category) ?? 0) + (t.kind === "refund" ? -t.amount : t.amount));
  const spent = [...byCat.values()].reduce((a, v) => a + v, 0);
  const rows = [...byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  return (
    <div className="cols" style={{ marginBottom: 8 }}>
      <section>
        <div className="section-head">
          <h2>
            בקבוצה הזו: <Money v={spent} />
          </h2>
        </div>
        <Bars rows={rows.map(([c, v]) => ({ key: c, label: catLabel(c), value: v }))} />
      </section>
      {month === currentMonth() && (
        <div className="hero-figure" style={{ minHeight: 0 }}>
          <span className="label">נשאר להוציא החודש, אחרי העדכון</span>
          <div className="big money" style={{ fontSize: 56 }}>
            {ils(sts.left)}
          </div>
          <span className="label">
            <span className="money">{ils(sts.perDay)}</span> ליום · {sts.daysLeft} ימים
          </span>
        </div>
      )}
    </div>
  );
}

export function EmptyCapture() {
  return <Empty title="אין עדיין תנועות" action={<a className="btn accent" href="#add">הוסף צילום מסך ראשון</a>} />;
}

const EXPENSE_POOL = CATEGORIES.filter((c) => c.kind === "expense");

/** Businesses the app has never seen and could not place with confidence: ask once, remember forever. */
function AskUnknown({ drafts, answered, abouts, onAnswer }: { drafts: Draft[]; answered: Record<string, boolean>; abouts: Record<string, string>; onAnswer: (x: Draft, category: string, about?: string) => void }) {
  const d = useData();
  const unknown = useMemo(() => {
    const seen = new Set<string>();
    const out: Draft[] = [];
    for (const x of drafts) {
      if (!x.include || x.kind !== "expense") continue;
      const key = normalizeMerchant(x.merchant);
      if (!key || seen.has(key) || answered[key]) continue;
      const generic = ["transfers", "cash"].includes(guessCategory(x.merchant) ?? "");
      if (generic || isKnown(d, x.merchant)) continue;
      if ((x.confidence ?? 1) >= 0.85 && !x.question && !["other", "transfers"].includes(x.category)) continue;
      seen.add(key);
      out.push(x);
    }
    return out;
  }, [drafts, answered, d]);
  if (!unknown.length) return null;
  return (
    <div className="ask-card" style={{ marginBottom: 14 }}>
      <div>
        <b>
          <HelpCircle size={17} style={{ verticalAlign: "-3px" }} /> לא הכרתי {unknown.length === 1 ? "בית עסק אחד" : `${unknown.length} בתי עסק`} — מה הם?
        </b>
        <p className="small muted">תענה פעם אחת. מהפעם הבאה הם יזוהו לבד, גם בסניף אחר.</p>
      </div>
      {unknown.map((x) => (
        <UnknownRow key={x.key} x={x} about={abouts[normalizeMerchant(x.merchant)] ?? ""} onAnswer={onAnswer} />
      ))}
    </div>
  );
}

function UnknownRow({ x, about, onAnswer }: { x: Draft; about: string; onAnswer: (x: Draft, category: string, about?: string) => void }) {
  const [text, setText] = useState(about);
  // what the person wrote ("מספרה", "מכולת ליד הבית") already points at a category
  const fromText = text.trim().length >= 2 ? [guessCategory(text) ?? "", ...searchCategories(text, EXPENSE_POOL).slice(0, 2).map((c) => c.id)].filter(Boolean) : [];
  const quick = [...new Set([...fromText, x.category, guessCategory(x.merchant) ?? "", "dining", "groceries", "shopping", "personal_care", "health"].filter((c) => c && c !== "other" && c !== "transfers"))].slice(0, 5);
  const best = fromText[0];
  return (
    <div className="panel" style={{ padding: 14 }}>
      <div className="spread" style={{ marginBottom: 8 }}>
        <b>{x.merchant}</b>
        <Money v={x.amount} />
      </div>
      {x.question && <p className="small" style={{ marginBottom: 8 }}>{x.question}</p>}
      <input
        className="input unknown-what"
        style={{ minHeight: 40, marginBottom: 8 }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && best) onAnswer(x, best, text || undefined);
        }}
        placeholder="מה זה? למשל: המספרה שלי, מכולת ליד הבית"
      />
      {best && (
        <p className="small muted" style={{ margin: "-2px 0 8px" }}>
          נשמע כמו <b style={{ color: "var(--ink)" }}>{catLabel(best)}</b> — Enter לאישור, או בחר אחרת.
        </p>
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        {quick.map((c) => (
          <button key={c} className={`chip ${c === best ? "solid" : ""}`} onClick={() => onAnswer(x, c, text || undefined)}>
            <CatBadge id={c} small /> {catLabel(c)}
          </button>
        ))}
        <CatButton id={x.category} kind="expense" compact onChange={(c) => onAnswer(x, c, text || undefined)} />
      </div>
    </div>
  );
}
