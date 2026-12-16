/* Platform adapters.
 * Inside a Claude artifact viewer we use the runtime's capabilities (db, sample, dictation,
 * downloads). Anywhere else (local dev, a static host) we fall back to localStorage,
 * the Anthropic API with the person's own key, browser speech and plain downloads.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<Any>; hot?: Any };
    webkitSpeechRecognition?: Any;
    SpeechRecognition?: Any;
  }
}

export const hasClaude = (): boolean => typeof window !== "undefined" && typeof window.claude?.use === "function";

async function use(name: string): Promise<Any | null> {
  if (!hasClaude()) return null;
  try {
    return (await window.claude!.use(name)) ?? null;
  } catch {
    return null;
  }
}

/** Resolve a capability but give up after `ms` (the runtime can take a while to say null). */
function useWithin(name: string, ms: number): Promise<Any | null> {
  return Promise.race([use(name), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

// =====================================================================================
// Document store
// =====================================================================================

export type DocBody = Record<string, unknown>;
export type Docs = Record<string, DocBody>;

export interface DocStore {
  kind: "claude" | "local";
  listen(cb: (docs: Docs, fresh: boolean) => void, onError: (code: string) => void): () => void;
  write(id: string, data: DocBody): Promise<void>;
  remove(id: string): Promise<void>;
}

const COLLECTION = "fin";
const MAX_DOC_BYTES = 250 * 1024;

export class StoreError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function checkSize(id: string, data: DocBody) {
  const bytes = new Blob([JSON.stringify(data)]).size;
  if (bytes > MAX_DOC_BYTES) throw new StoreError("too_large", `המסמך ${id} גדול מדי (${Math.round(bytes / 1024)}KB)`);
}

/** Serialises writes per document and coalesces bursts: only the latest body is written. */
function makeWriter(doWrite: (id: string, data: DocBody) => Promise<void>) {
  const pending = new Map<string, DocBody>();
  const running = new Map<string, Promise<void>>();
  return (id: string, data: DocBody): Promise<void> => {
    checkSize(id, data);
    pending.set(id, data);
    const cur = running.get(id);
    if (cur) return cur;
    const p = (async () => {
      try {
        while (pending.has(id)) {
          const body = pending.get(id)!;
          pending.delete(id);
          await doWrite(id, body);
        }
      } finally {
        running.delete(id);
      }
    })();
    running.set(id, p);
    return p;
  };
}

function claudeStore(db: Any): DocStore {
  const col = db.collection(COLLECTION);
  const setOnce = async (id: string, data: DocBody) => {
    try {
      await col.doc(id).set(data);
    } catch (e: Any) {
      if (e?.code === "unavailable") {
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 800));
        await col.doc(id).set(data);
      } else throw new StoreError(e?.code ?? "unavailable", e?.message ?? "שמירה נכשלה");
    }
  };
  return {
    kind: "claude",
    listen(cb, onError) {
      return col.onSnapshot(
        (snap: Any) => {
          const docs: Docs = {};
          for (const d of snap.docs) docs[d.id] = d.data() as DocBody;
          cb(docs, !snap.metadata?.fromCache);
        },
        (e: Any) => onError(e?.code ?? "unavailable"),
      );
    },
    write: makeWriter(setOnce),
    async remove(id) {
      await col.doc(id).delete();
    },
  };
}

const LS_PREFIX = "matzpen:doc:";

function localStore(): DocStore {
  const readAll = (): Docs => {
    const docs: Docs = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(LS_PREFIX)) continue;
        try {
          docs[k.slice(LS_PREFIX.length)] = JSON.parse(localStorage.getItem(k) || "{}");
        } catch {
          /* skip corrupt */
        }
      }
    } catch {
      /* storage blocked */
    }
    return docs;
  };
  const listeners = new Set<(d: Docs, f: boolean) => void>();
  const emit = () => {
    const d = readAll();
    listeners.forEach((l) => l(d, true));
  };
  return {
    kind: "local",
    listen(cb) {
      listeners.add(cb);
      setTimeout(() => cb(readAll(), true), 0);
      const onStorage = (e: StorageEvent) => {
        if (e.key?.startsWith(LS_PREFIX)) emit();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    write: makeWriter(async (id, data) => {
      try {
        localStorage.setItem(LS_PREFIX + id, JSON.stringify(data));
      } catch {
        throw new StoreError("quota_exceeded", "האחסון המקומי בדפדפן מלא");
      }
    }),
    async remove(id) {
      try {
        localStorage.removeItem(LS_PREFIX + id);
      } catch {
        /* ignore */
      }
    },
  };
}

/** Pick the store: the artifact db when it answers, otherwise this browser. */
export async function openStore(): Promise<DocStore> {
  if (hasClaude()) {
    const db = await useWithin("db", 20000);
    if (db) return claudeStore(db);
  }
  return localStore();
}

export function localSnapshot(): Docs {
  const docs: Docs = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LS_PREFIX)) docs[k.slice(LS_PREFIX.length)] = JSON.parse(localStorage.getItem(k) || "{}");
    }
  } catch {
    /* ignore */
  }
  return docs;
}

// =====================================================================================
// AI
// =====================================================================================

export interface AITool {
  name: string;
  description: string;
  inputSchema?: { type: "object"; properties?: Record<string, unknown>; required?: string[] };
  execute(input: Record<string, unknown>): unknown | Promise<unknown>;
}

export interface AskOptions {
  images?: Blob[];
  tier?: "quick" | "default" | "complex";
  onText?: (text: string) => void;
  signal?: AbortSignal;
  tools?: AITool[];
  webSearch?: boolean;
  cache?: boolean | { gcTime: number; refresh?: boolean };
}

export type Turn = { role: "user" | "assistant"; content: string };
export type AskInput = string | Turn[];

export interface AskResult {
  text: string;
  truncated?: boolean;
  sources?: { url: string; title: string }[];
}

export class AIError extends Error {
  code: string;
  partial?: string;
  constructor(code: string, message: string, partial?: string) {
    super(message);
    this.code = code;
    this.partial = partial;
  }
}

const AI_MESSAGES: Record<string, string> = {
  not_granted: "לא אושרה גישה ל-Claude מהעמוד הזה. אפשר לאשר בפעם הבאה שתתבקש.",
  sampling_disabled: "Claude לא זמין לחשבון הזה כרגע.",
  rate_limited: "הגעת למגבלת השימוש הזמנית. נסה שוב בעוד כמה דקות.",
  session_expired: "צריך להתחבר מחדש ל-Claude.",
  image_rejected: "אחת התמונות לא התקבלה (גודל או פורמט). נסה צילום מסך אחר.",
  images_unavailable: "העלאת תמונות לא זמינה בתצוגה הזו. אפשר להדביק טקסט במקום.",
  refused: "Claude סירב לבקשה הזו. נסה לנסח אחרת.",
  empty_completion: "לא התקבלה תשובה. נסה שוב עם פחות תוכן.",
  invalid_json: "התשובה לא הגיעה בפורמט הנכון. נסה שוב.",
  prompt_too_large: "יותר מדי מידע בבת אחת. נסה פחות צילומים או חודש אחד.",
  cancelled: "בוטל.",
  no_ai: "אין חיבור ל-AI. פתח את האפליקציה בתוך Claude, או הוסף מפתח API בהגדרות.",
  upstream_error: "תקלה זמנית בחיבור ל-Claude. נסה שוב.",
};

export function aiMessage(code: string): string {
  return AI_MESSAGES[code] ?? AI_MESSAGES.upstream_error;
}

function toAIError(e: Any): AIError {
  if (e instanceof AIError) return e;
  const code = typeof e?.code === "string" ? e.code : "upstream_error";
  return new AIError(code, aiMessage(code), typeof e?.text === "string" ? e.text : undefined);
}

/** Tolerant JSON parse: whole text, a fenced block, or first {/[ to last }/]. */
export function parseJsonLoose<T = unknown>(text: string): T {
  const t = text.trim();
  try {
    return JSON.parse(t) as T;
  } catch {
    /* continue */
  }
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1]) as T;
    } catch {
      /* continue */
    }
  }
  const a = Math.min(...["{", "["].map((c) => t.indexOf(c)).filter((i) => i >= 0));
  const b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (Number.isFinite(a) && b > a) {
    return JSON.parse(t.slice(a, b + 1)) as T;
  }
  throw new AIError("invalid_json", aiMessage("invalid_json"), text);
}

export interface AI {
  kind: "claude" | "api" | "none";
  images: boolean;
  maxImages: number;
  webSearch: boolean;
  tools: boolean;
  ask(input: AskInput, opts?: AskOptions): Promise<AskResult>;
  json<T>(input: AskInput, opts?: AskOptions): Promise<T>;
}

function claudeAI(sample: Any, limits: Any): AI {
  const build = (opts: AskOptions = {}) => {
    const o: Any = {};
    if (opts.images?.length) o.images = opts.images;
    if (opts.tier) o.modelTier = opts.tier;
    if (opts.signal) o.signal = opts.signal;
    if (opts.onText) {
      const f = opts.onText;
      o.onText = ({ text }: { text: string }) => f(text);
    }
    if (opts.tools?.length) {
      o.tools = opts.tools.map((t) => ({
        name: t.name,
        description: t.description,
        ...(t.inputSchema ? { inputSchema: t.inputSchema } : {}),
        execute: (input: Record<string, unknown>) => t.execute(input),
      }));
    } else if (opts.cache !== undefined) o.cache = opts.cache;
    if (opts.webSearch && limits?.webSearch && !opts.tools?.length) o.webSearch = true;
    return o;
  };
  return {
    kind: "claude",
    images: !!limits?.images,
    maxImages: limits?.images?.maxCount ?? 0,
    webSearch: !!limits?.webSearch,
    tools: !!limits?.tools,
    async ask(input, opts) {
      try {
        const r = await sample(input, build(opts));
        return { text: r.text, truncated: r.truncated, sources: r.sources };
      } catch (e) {
        throw toAIError(e);
      }
    },
    async json<T>(input: AskInput, opts?: AskOptions) {
      try {
        return (await sample.json(input, build(opts))) as T;
      } catch (e) {
        throw toAIError(e);
      }
    },
  };
}

// ---------- standalone fallback: Anthropic API with the person's own key ----------

async function blobToBase64Jpeg(blob: Blob, maxSide = 1800): Promise<{ data: string; media: string }> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const url = canvas.toDataURL("image/jpeg", 0.88);
  return { data: url.split(",")[1], media: "image/jpeg" };
}

function apiAI(apiKey: string, model: string): AI {
  const effortFor = (tier?: string) => (tier === "quick" ? "low" : tier === "complex" ? "high" : "medium");
  const run = async (input: AskInput, opts: AskOptions = {}): Promise<AskResult> => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const turns: Turn[] = typeof input === "string" ? [{ role: "user", content: input }] : input;
    const messages: Any[] = turns.map((t) => ({ role: t.role, content: t.content }));
    if (opts.images?.length) {
      const imgs = await Promise.all(opts.images.map((b) => blobToBase64Jpeg(b)));
      const last = messages[messages.length - 1];
      last.content = [
        ...imgs.map((i) => ({ type: "image", source: { type: "base64", media_type: i.media, data: i.data } })),
        { type: "text", text: last.content },
      ];
    }
    const tools = opts.tools?.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema ?? { type: "object", properties: {} },
    }));
    let full = "";
    for (let round = 0; round < 6; round++) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 32000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: effortFor(opts.tier) },
          messages,
          ...(tools?.length ? { tools } : {}),
        } as Any,
        { signal: opts.signal },
      );
      let roundText = "";
      stream.on("text", (delta: string) => {
        roundText += delta;
        opts.onText?.(full + (full && roundText ? "\n\n" : "") + roundText);
      });
      let msg: Any;
      try {
        msg = await stream.finalMessage();
      } catch (e: Any) {
        if (opts.signal?.aborted) throw new AIError("cancelled", aiMessage("cancelled"), full);
        const status = e?.status;
        const code = status === 429 ? "rate_limited" : status === 401 ? "session_expired" : "upstream_error";
        throw new AIError(code, status === 401 ? "מפתח ה-API לא תקין." : aiMessage(code), full);
      }
      if (msg.stop_reason === "refusal") throw new AIError("refused", aiMessage("refused"));
      if (roundText) full = full ? `${full}\n\n${roundText}` : roundText;
      const uses = (msg.content as Any[]).filter((b) => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || !uses.length || !opts.tools) {
        if (!full.trim()) throw new AIError("empty_completion", aiMessage("empty_completion"));
        return { text: full, truncated: msg.stop_reason === "max_tokens" };
      }
      messages.push({ role: "assistant", content: msg.content });
      const results = await Promise.all(
        uses.map(async (u: Any) => {
          const tool = opts.tools!.find((t) => t.name === u.name);
          try {
            const out = tool ? await tool.execute(u.input ?? {}) : `Unknown tool ${u.name}`;
            return { type: "tool_result", tool_use_id: u.id, content: typeof out === "string" ? out : JSON.stringify(out) };
          } catch (err: Any) {
            return { type: "tool_result", tool_use_id: u.id, is_error: true, content: String(err?.message ?? err) };
          }
        }),
      );
      messages.push({ role: "user", content: results });
    }
    return { text: full };
  };
  return {
    kind: "api",
    images: true,
    maxImages: 20,
    webSearch: false,
    tools: true,
    ask: run,
    async json<T>(input: AskInput, opts?: AskOptions) {
      const r = await run(input, opts);
      return parseJsonLoose<T>(r.text);
    },
  };
}

const noAI: AI = {
  kind: "none",
  images: false,
  maxImages: 0,
  webSearch: false,
  tools: false,
  async ask() {
    throw new AIError("no_ai", aiMessage("no_ai"));
  },
  async json() {
    throw new AIError("no_ai", aiMessage("no_ai"));
  },
};

export async function openAI(settings: { apiKey?: string; apiModel?: string }): Promise<AI> {
  if (hasClaude()) {
    const sample = await useWithin("sample", 20000);
    if (sample) {
      const limits = await sample.limits?.().catch(() => null);
      return claudeAI(sample, limits);
    }
  }
  if (settings.apiKey) return apiAI(settings.apiKey, settings.apiModel || "claude-opus-5-5");
  return noAI;
}

// =====================================================================================
// Dictation
// =====================================================================================

export interface Dictation {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(cb: (t: string) => void): () => void;
  onFinal(cb: (t: string) => void): () => void;
  onState(cb: (s: string, reason?: string) => void): () => void;
}

function browserDictation(): Dictation | null {
  const SR = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  if (!SR) return null;
  const partial = new Set<(t: string) => void>();
  const final = new Set<(t: string) => void>();
  const state = new Set<(s: string, r?: string) => void>();
  let rec: Any = null;
  return {
    start() {
      rec = new SR();
      rec.lang = "he-IL";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev: Any) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) final.forEach((f) => f(" " + r[0].transcript.trim()));
          else interim += r[0].transcript;
        }
        partial.forEach((f) => f(interim));
      };
      rec.onstart = () => state.forEach((f) => f("listening"));
      rec.onend = () => state.forEach((f) => f("idle", "stopped"));
      rec.onerror = (e: Any) => state.forEach((f) => f("idle", e?.error === "not-allowed" ? "not_granted" : "upstream_error"));
      rec.start();
      return Promise.resolve();
    },
    async stop() {
      rec?.stop();
    },
    onPartial: (cb) => (partial.add(cb), () => partial.delete(cb)),
    onFinal: (cb) => (final.add(cb), () => final.delete(cb)),
    onState: (cb) => (state.add(cb), () => state.delete(cb)),
  };
}

export async function openDictation(): Promise<Dictation | null> {
  if (hasClaude()) {
    const d = await useWithin("dictation", 15000);
    if (!d) return null;
    return {
      start: () => d.start(),
      stop: () => d.stop(),
      onPartial: (cb) => d.onPartial(({ text }: { text: string }) => cb(text)),
      onFinal: (cb) => d.onFinal(({ text }: { text: string }) => cb(text)),
      onState: (cb) => d.onState(({ state, reason }: { state: string; reason?: string }) => cb(state, reason)),
    };
  }
  return browserDictation();
}

// =====================================================================================
// Downloads
// =====================================================================================

export async function saveFile(filename: string, data: string | Blob): Promise<"saved" | "declined" | "unavailable"> {
  if (hasClaude()) {
    const dl = await useWithin("downloads", 8000);
    if (!dl) return "unavailable";
    try {
      await dl.save({ filename, data });
      return "saved";
    } catch (e: Any) {
      return e?.code === "declined" ? "declined" : "unavailable";
    }
  }
  const blob = typeof data === "string" ? new Blob([data], { type: "application/octet-stream" }) : data;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
  return "saved";
}

// =====================================================================================
// Hot state (survives a republish while the page is open)
// =====================================================================================

export function hotSnapshot(get: () => unknown) {
  try {
    window.claude?.hot?.snapshot?.(get);
  } catch {
    /* ignore */
  }
}

export function hotRestore(cb: (data: Any) => void) {
  try {
    const hot = window.claude?.hot;
    if (hot?.ready) hot.ready(cb);
    else cb(hot?.data ?? {});
  } catch {
    cb({});
  }
}

// =====================================================================================
// Desktop app (installed from the Claude desktop app)
// =====================================================================================

export async function openDesktop(): Promise<Any | null> {
  if (!hasClaude()) return null;
  return useWithin("desktop", 12000);
}

/** The app icon: the compass needle on an ink tile, drawn at 256 px. */
export function drawAppIcon(): string {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "#111110";
  x.beginPath();
  x.roundRect(0, 0, 256, 256, 52);
  x.fill();
  const needle = (color: string, pts: [number, number][]) => {
    x.fillStyle = color;
    x.beginPath();
    pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
    x.closePath();
    x.fill();
  };
  needle("#ffffff", [[128, 36], [154, 128], [128, 220], [102, 128]]);
  needle("#ffe600", [[128, 36], [154, 128], [102, 128]]);
  x.fillStyle = "#111110";
  x.beginPath();
  x.arc(128, 128, 13, 0, Math.PI * 2);
  x.fill();
  return c.toDataURL("image/png");
}
