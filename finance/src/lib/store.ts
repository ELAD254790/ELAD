import { useSyncExternalStore } from "react";
import { mergeInto } from "./dupes";
import type {
  Account,
  AppData,
  ChatMessage,
  Challenge,
  Commitment,
  FixedExpense,
  Goal,
  MerchantRule,
  MonthDoc,
  MonthReport,
  Payslip,
  Profile,
  Settings,
  Txn,
  YearReport,
} from "./types";
import { openStore, type DocBody, type DocStore, type Docs, StoreError } from "./platform";
import { monthOf } from "./format";
import { guessCategory, normalizeMerchant } from "./categories";
import { setHideAmounts } from "./format";

export const DEFAULT_SETTINGS: Settings = {
  accuracy: "complex",
  showCents: false,
  hideAmounts: false,
};

export function emptyData(): AppData {
  return {
    profile: null,
    months: {},
    fixed: [],
    accounts: [],
    goals: [],
    budgets: {},
    rules: {},
    commitments: [],
    challenges: [],
    reports: {},
    years: {},
    chat: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

const LOCAL_SECRET_KEY = "matzpen:apiKey";
const LOCAL_MODEL_KEY = "matzpen:apiModel";

function readLocal(k: string): string | undefined {
  try {
    return localStorage.getItem(k) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Turn stored documents into app data. Unknown docs are ignored. */
export function docsToData(docs: Docs): AppData {
  const d = emptyData();
  for (const [id, body] of Object.entries(docs)) {
    const b = body as Record<string, unknown>;
    if (id === "profile") d.profile = b as unknown as Profile;
    else if (id === "settings") d.settings = { ...DEFAULT_SETTINGS, ...(b as Partial<Settings>) };
    else if (id === "fixed") d.fixed = (b.items as FixedExpense[]) ?? [];
    else if (id === "accounts") d.accounts = (b.items as Account[]) ?? [];
    else if (id === "goals") d.goals = (b.items as Goal[]) ?? [];
    else if (id === "budgets") d.budgets = (b.byCategory as Record<string, number>) ?? {};
    else if (id === "rules") d.rules = (b.merchants as Record<string, MerchantRule>) ?? {};
    else if (id === "commitments") d.commitments = (b.items as Commitment[]) ?? [];
    else if (id === "challenges") d.challenges = (b.items as Challenge[]) ?? [];
    else if (id === "chat") d.chat = (b.messages as ChatMessage[]) ?? [];
    else if (id.startsWith("m-")) {
      const m = b as unknown as MonthDoc;
      if (m.month) d.months[m.month] = { ...m, txns: m.txns ?? [] };
    } else if (id.startsWith("r-")) {
      const r = b as unknown as MonthReport;
      if (r.month) d.reports[r.month] = r;
    } else if (id.startsWith("y-")) {
      const y = b as unknown as YearReport;
      if (y.year) d.years[y.year] = y;
    }
  }
  d.settings.apiKey = readLocal(LOCAL_SECRET_KEY);
  d.settings.apiModel = readLocal(LOCAL_MODEL_KEY);
  return d;
}

/** The inverse, for export/backup. */
export function dataToDocs(d: AppData): Docs {
  const docs: Docs = {};
  if (d.profile) docs.profile = d.profile as unknown as DocBody;
  const { apiKey: _k, apiModel: _m, ...settings } = d.settings;
  void _k;
  void _m;
  docs.settings = settings as unknown as DocBody;
  docs.fixed = { items: d.fixed };
  docs.accounts = { items: d.accounts };
  docs.goals = { items: d.goals };
  docs.budgets = { byCategory: d.budgets };
  docs.rules = { merchants: d.rules };
  docs.commitments = { items: d.commitments };
  docs.challenges = { items: d.challenges };
  docs.chat = { messages: d.chat };
  for (const m of Object.values(d.months)) docs[`m-${m.month}`] = m as unknown as DocBody;
  for (const r of Object.values(d.reports)) docs[`r-${r.month}`] = r as unknown as DocBody;
  for (const y of Object.values(d.years)) docs[`y-${y.year}`] = y as unknown as DocBody;
  return docs;
}

export type Status = "connecting" | "ready" | "error";

interface State {
  status: Status;
  storeKind: "claude" | "local" | null;
  fresh: boolean; // we have heard back from the store at least once
  slow: boolean; // store did not answer within 10 s
  error: string | null;
  data: AppData;
  canUndo: boolean;
  version: number;
}

type UndoEntry = { label: string; docs: [string, DocBody | null][] };

class Store {
  state: State = {
    status: "connecting",
    storeKind: null,
    fresh: false,
    slow: false,
    error: null,
    data: emptyData(),
    canUndo: false,
    version: 0,
  };
  private listeners = new Set<() => void>();
  private db: DocStore | null = null;
  private docs: Docs = {};
  private undoStack: UndoEntry[] = [];
  private overlay = new Map<string, DocBody | null>();
  private writeErrors = new Set<(msg: string) => void>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  get = () => this.state;

  onWriteError(fn: (msg: string) => void) {
    this.writeErrors.add(fn);
    return () => this.writeErrors.delete(fn);
  }

  private set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch, version: this.state.version + 1 };
    setHideAmounts(this.state.data.settings.hideAmounts);
    this.listeners.forEach((l) => l());
  }

  async start(injected?: DocStore) {
    const slowTimer = setTimeout(() => {
      if (!this.state.fresh) this.set({ slow: true });
    }, 10000);
    try {
      this.db = injected ?? (await openStore());
      this.set({ storeKind: this.db.kind });
      this.db.listen(
        (docs, fresh) => {
          this.docs = { ...docs };
          // writes still on their way are newer than any snapshot that does not show them yet
          for (const [id, body] of this.overlay) {
            if (body === null) delete this.docs[id];
            else this.docs[id] = body;
          }
          const data = docsToData(this.docs);
          // keep device-local secrets
          data.settings.apiKey = this.state.data.settings.apiKey ?? data.settings.apiKey;
          data.settings.apiModel = this.state.data.settings.apiModel ?? data.settings.apiModel;
          const becameFresh = fresh || this.state.fresh;
          if (becameFresh) clearTimeout(slowTimer);
          this.set({ data, fresh: becameFresh, slow: becameFresh ? false : this.state.slow, status: "ready" });
        },
        (code) => this.set({ status: this.state.fresh ? "ready" : "error", error: code }),
      );
    } catch (e) {
      clearTimeout(slowTimer);
      this.set({ status: "error", error: (e as Error).message });
    }
  }

  // ------------------------------------------------------------ low-level writes

  private async writeDocs(entries: [string, DocBody | null][], undoLabel?: string) {
    if (!this.db) return;
    if (undoLabel) {
      const prev: [string, DocBody | null][] = entries.map(([id]) => [id, this.docs[id] ?? null]);
      this.undoStack.push({ label: undoLabel, docs: prev });
      if (this.undoStack.length > 25) this.undoStack.shift();
    }
    // optimistic local update, kept on top of incoming snapshots until the write lands
    for (const [id, body] of entries) {
      this.overlay.set(id, body);
      if (body === null) delete this.docs[id];
      else this.docs[id] = body;
    }
    const data = docsToData(this.docs);
    data.settings.apiKey = this.state.data.settings.apiKey;
    data.settings.apiModel = this.state.data.settings.apiModel;
    this.set({ data, canUndo: this.undoStack.length > 0 });
    await Promise.all(
      entries.map(async ([id, body]) => {
        try {
          if (body === null) await this.db!.remove(id);
          else await this.db!.write(id, body);
        } catch (e) {
          const msg = e instanceof StoreError ? e.message : "השמירה נכשלה. בדוק חיבור ונסה שוב.";
          this.writeErrors.forEach((f) => f(msg));
        } finally {
          if (this.overlay.get(id) === body) this.overlay.delete(id);
        }
      }),
    );
  }

  async undo(): Promise<string | null> {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    await this.writeDocs(entry.docs);
    this.set({ canUndo: this.undoStack.length > 0 });
    return entry.label;
  }

  // ------------------------------------------------------------ profile & settings

  saveProfile(p: Profile) {
    return this.writeDocs([["profile", p as unknown as DocBody]]);
  }

  saveSettings(patch: Partial<Settings>) {
    const next = { ...this.state.data.settings, ...patch };
    try {
      if ("apiKey" in patch) {
        if (patch.apiKey) localStorage.setItem(LOCAL_SECRET_KEY, patch.apiKey);
        else localStorage.removeItem(LOCAL_SECRET_KEY);
      }
      if ("apiModel" in patch) {
        if (patch.apiModel) localStorage.setItem(LOCAL_MODEL_KEY, patch.apiModel);
        else localStorage.removeItem(LOCAL_MODEL_KEY);
      }
    } catch {
      /* ignore */
    }
    this.state = { ...this.state, data: { ...this.state.data, settings: next } };
    const { apiKey: _k, apiModel: _m, ...shared } = next;
    void _k;
    void _m;
    return this.writeDocs([["settings", shared as unknown as DocBody]]);
  }

  // ------------------------------------------------------------ transactions

  private monthDoc(month: string): MonthDoc {
    return this.state.data.months[month] ?? { id: `m-${month}`, month, txns: [], updatedAt: Date.now() };
  }

  /** Add or replace transactions (by id), grouped into their month documents. */
  upsertTxns(txns: Txn[], undoLabel = "הוספת תנועות") {
    const byMonth = new Map<string, Txn[]>();
    for (const t of txns) {
      const m = monthOf(t.date);
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m)!.push(t);
    }
    // a txn whose date moved to another month must leave its old month
    const ids = new Set(txns.map((t) => t.id));
    const entries: [string, DocBody | null][] = [];
    const touched = new Set(byMonth.keys());
    for (const m of Object.values(this.state.data.months)) {
      if (m.txns.some((t) => ids.has(t.id))) touched.add(m.month);
    }
    for (const month of touched) {
      const doc = this.monthDoc(month);
      const incoming = byMonth.get(month) ?? [];
      const incomingIds = new Set(incoming.map((t) => t.id));
      const kept = doc.txns.filter((t) => !ids.has(t.id) || incomingIds.has(t.id));
      const map = new Map(kept.map((t) => [t.id, t]));
      for (const t of incoming) map.set(t.id, t);
      const list = [...map.values()].filter((t) => monthOf(t.date) === month);
      list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
      entries.push([`m-${month}`, { ...doc, txns: list, updatedAt: Date.now() } as unknown as DocBody]);
    }
    return this.writeDocs(entries, undoLabel);
  }

  deleteTxns(ids: string[]) {
    const set = new Set(ids);
    const entries: [string, DocBody | null][] = [];
    for (const m of Object.values(this.state.data.months)) {
      if (!m.txns.some((t) => set.has(t.id))) continue;
      entries.push([`m-${m.month}`, { ...m, txns: m.txns.filter((t) => !set.has(t.id)), updatedAt: Date.now() } as unknown as DocBody]);
    }
    return this.writeDocs(entries, ids.length > 1 ? `מחיקת ${ids.length} תנועות` : "מחיקת תנועה");
  }

  /** Remove copies counted twice, in one undoable step; what the removed copies carried (a note, a tag) moves to the kept one. */
  removeDuplicates(groups: { keep: Txn | null; remove: Txn[] }[]) {
    const drop = new Set(groups.flatMap((g) => g.remove.map((t) => t.id)));
    const merged = new Map<string, Txn>();
    for (const g of groups) if (g.keep) merged.set(g.keep.id, mergeInto(merged.get(g.keep.id) ?? g.keep, g.remove));
    const entries: [string, DocBody | null][] = [];
    for (const m of Object.values(this.state.data.months)) {
      if (!m.txns.some((t) => drop.has(t.id) || merged.has(t.id))) continue;
      const txns = m.txns.filter((t) => !drop.has(t.id)).map((t) => merged.get(t.id) ?? t);
      entries.push([`m-${m.month}`, { ...m, txns, updatedAt: Date.now() } as unknown as DocBody]);
    }
    return this.writeDocs(entries, drop.size === 1 ? "הסרת כפילות" : `הסרת ${drop.size} כפילויות`);
  }

  savePayslip(month: string, payslip: Payslip | null) {
    const doc = this.monthDoc(month);
    return this.writeDocs([[`m-${month}`, { ...doc, payslip, updatedAt: Date.now() } as unknown as DocBody]], "עדכון תלוש");
  }

  saveJournal(month: string, journal: string) {
    const doc = this.monthDoc(month);
    return this.writeDocs([[`m-${month}`, { ...doc, journal, updatedAt: Date.now() } as unknown as DocBody]]);
  }

  // ------------------------------------------------------------ learning

  /** Remember how a merchant should be categorised, from the person's own choices. */
  learn(pairs: { merchant: string; category: string; necessity?: Txn["necessity"]; about?: string }[]) {
    if (!pairs.length) return;
    const rules = { ...this.state.data.rules };
    let changed = false;
    for (const p of pairs) {
      const key = normalizeMerchant(p.merchant);
      if (!key || key.length < 2) continue;
      // Bit, PayBox, cash withdrawals: the same name covers anything, so never learn a category for it
      const generic = guessCategory(p.merchant);
      if ((generic === "transfers" || generic === "cash") && p.category !== generic) continue;
      const prev = rules[key];
      const about = p.about?.trim() || prev?.about;
      if (prev && prev.category === p.category && prev.necessity === p.necessity) {
        rules[key] = { ...prev, hits: prev.hits + 1, updatedAt: Date.now(), ...(about ? { about } : {}) };
      } else {
        rules[key] = { category: p.category, necessity: p.necessity, hits: (prev?.hits ?? 0) + 1, updatedAt: Date.now(), ...(about ? { about } : {}) };
      }
      changed = true;
    }
    // cap the rule book
    const keys = Object.keys(rules);
    if (keys.length > 1500) {
      keys
        .sort((a, b) => rules[a].updatedAt - rules[b].updatedAt)
        .slice(0, keys.length - 1500)
        .forEach((k) => delete rules[k]);
    }
    if (changed) return this.writeDocs([["rules", { merchants: rules }]]);
  }

  /** Edit one remembered merchant directly (from the memory page). */
  setRule(key: string, rule: MerchantRule | null) {
    const rules = { ...this.state.data.rules };
    if (rule) rules[key] = { ...rule, updatedAt: Date.now() };
    else delete rules[key];
    return this.writeDocs([["rules", { merchants: rules }]], rule ? "עדכון זיכרון" : "מחיקה מהזיכרון");
  }

  forgetRule(key: string) {
    const rules = { ...this.state.data.rules };
    delete rules[key];
    return this.writeDocs([["rules", { merchants: rules }]], "מחיקת כלל");
  }

  // ------------------------------------------------------------ lists

  saveFixed(items: FixedExpense[], label = "עדכון הוצאות קבועות") {
    return this.writeDocs([["fixed", { items }]], label);
  }
  saveAccounts(items: Account[], label = "עדכון חשבונות") {
    return this.writeDocs([["accounts", { items }]], label);
  }
  saveGoals(items: Goal[], label = "עדכון יעדים") {
    return this.writeDocs([["goals", { items }]], label);
  }
  saveBudgets(byCategory: Record<string, number>) {
    return this.writeDocs([["budgets", { byCategory }]], "עדכון תקציב");
  }
  saveChallenges(items: Challenge[]) {
    return this.writeDocs([["challenges", { items }]], "עדכון אתגרים");
  }

  saveCommitments(items: Commitment[]) {
    return this.writeDocs([["commitments", { items }]], "עדכון התחייבויות");
  }
  saveReport(r: MonthReport) {
    return this.writeDocs([[`r-${r.month}`, r as unknown as DocBody]]);
  }
  saveYear(y: YearReport) {
    return this.writeDocs([[`y-${y.year}`, y as unknown as DocBody]]);
  }
  saveChat(messages: ChatMessage[]) {
    return this.writeDocs([["chat", { messages: messages.slice(-60) }]]);
  }

  // ------------------------------------------------------------ backup

  exportJson(): string {
    return JSON.stringify({ app: "matzpen", version: 1, exportedAt: new Date().toISOString(), docs: dataToDocs(this.state.data) }, null, 1);
  }

  async importJson(text: string, mode: "merge" | "replace") {
    const parsed = JSON.parse(text);
    const docs: Docs = parsed?.docs;
    if (!docs || typeof docs !== "object") throw new Error("הקובץ לא נראה כמו גיבוי של מצפן");
    const entries: [string, DocBody | null][] = [];
    if (mode === "replace") {
      for (const id of Object.keys(this.docs)) if (!(id in docs)) entries.push([id, null]);
    }
    for (const [id, body] of Object.entries(docs)) {
      if (mode === "merge" && id.startsWith("m-") && this.docs[id]) {
        const cur = this.docs[id] as unknown as MonthDoc;
        const inc = body as unknown as MonthDoc;
        const map = new Map(cur.txns.map((t) => [t.id, t]));
        for (const t of inc.txns ?? []) map.set(t.id, t);
        entries.push([id, { ...cur, ...inc, txns: [...map.values()] } as unknown as DocBody]);
      } else entries.push([id, body]);
    }
    await this.writeDocs(entries, "ייבוא גיבוי");
  }

  async wipe() {
    const entries: [string, DocBody | null][] = Object.keys(this.docs).map((id) => [id, null]);
    await this.writeDocs(entries, "מחיקת כל הנתונים");
  }
}

export const store = new Store();
export { Store };

export function useStore(): State {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export function useData(): AppData {
  return useStore().data;
}
