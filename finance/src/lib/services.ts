import { useEffect, useState, useSyncExternalStore } from "react";
import { openAI, openDictation, type AI, type Dictation } from "./platform";
import { store } from "./store";
import { currentMonth } from "./format";

// ---------------------------------------------------------------- AI (resolved once per key)

let aiKey = "\u0000";
let aiValue: AI | null = null;
const aiListeners = new Set<() => void>();

function ensureAI() {
  const s = store.get().data.settings;
  const key = `${s.apiKey ?? ""}|${s.apiModel ?? ""}`;
  if (key === aiKey) return;
  aiKey = key;
  openAI(s).then((ai) => {
    if (key !== aiKey) return;
    aiValue = ai;
    aiListeners.forEach((l) => l());
  });
}

export function useAI(): AI | null {
  const settings = useSyncExternalStore(store.subscribe, () => store.get().data.settings);
  useEffect(() => {
    ensureAI();
  }, [settings.apiKey, settings.apiModel]);
  return useSyncExternalStore(
    (fn) => {
      aiListeners.add(fn);
      return () => aiListeners.delete(fn);
    },
    () => aiValue,
  );
}

// ---------------------------------------------------------------- dictation

let dictPromise: Promise<Dictation | null> | null = null;
export function useDictation(): Dictation | null {
  const [d, setD] = useState<Dictation | null>(null);
  useEffect(() => {
    dictPromise ??= openDictation();
    let alive = true;
    dictPromise.then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, []);
  return d;
}

// ---------------------------------------------------------------- selected month (shared by pages)

let month = currentMonth();
const monthListeners = new Set<() => void>();
export function setMonth(m: string) {
  month = m;
  monthListeners.forEach((l) => l());
}
export function useMonth(): [string, (m: string) => void] {
  const m = useSyncExternalStore(
    (fn) => {
      monthListeners.add(fn);
      return () => monthListeners.delete(fn);
    },
    () => month,
  );
  return [m, setMonth];
}

// ---------------------------------------------------------------- hash routing

export const ROUTES = ["home", "add", "activity", "insights", "advisor", "plan", "wealth", "learn", "settings", "categories", "memory"] as const;
export type Route = (typeof ROUTES)[number];

function readRoute(): Route {
  const h = (typeof location !== "undefined" ? location.hash : "").replace(/^#/, "");
  return (ROUTES as readonly string[]).includes(h) ? (h as Route) : "home";
}

let route: Route = readRoute();
const routeListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    route = readRoute();
    routeListeners.forEach((l) => l());
    window.scrollTo({ top: 0 });
  });
}

export function go(r: Route) {
  if (r === route) return;
  try {
    location.hash = r;
  } catch {
    route = r;
    routeListeners.forEach((l) => l());
  }
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (fn) => {
      routeListeners.add(fn);
      return () => routeListeners.delete(fn);
    },
    () => route,
  );
}

// a tiny message bus between pages (e.g. "open the editor for this transaction")
type Intent =
  | { type: "edit-txn"; id: string }
  | { type: "filter"; category?: string; date?: string }
  | { type: "prefill"; text: string }
  | { type: "ask"; text: string }
  | { type: "category"; id: string }
  | { type: "plan-tab"; tab: string }
  | { type: "dups" };
let intent: Intent | null = null;
export function setIntent(i: Intent) {
  intent = i;
}
/** Take the intent only if it is a plan tab — leaves other intents alone. */
export function takeIntentTab(): string | null {
  if (intent?.type !== "plan-tab") return null;
  const t = intent.tab;
  intent = null;
  return t;
}
export function takeIntent(): Intent | null {
  const i = intent;
  intent = null;
  return i;
}
