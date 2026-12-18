import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  Baby,
  Banknote,
  Bike,
  Briefcase,
  Car,
  ChartLine,
  CircleDashed,
  Coins,
  Dumbbell,
  FileText,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  Percent,
  Plane,
  Plus,
  Repeat,
  Repeat2,
  Scissors,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sofa,
  Ticket,
  TrendingUp,
  UtensilsCrossed,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { ils } from "../lib/format";
import { catColor } from "../lib/categories";

const CAT_ICONS: Record<string, LucideIcon> = {
  housing: House,
  utilities: Zap,
  telecom: Smartphone,
  groceries: ShoppingCart,
  dining: UtensilsCrossed,
  delivery: Bike,
  transport: Car,
  health: HeartPulse,
  insurance: Shield,
  subscriptions: Repeat,
  fitness: Dumbbell,
  shopping: ShoppingBag,
  clothing: Shirt,
  home: Sofa,
  entertainment: Ticket,
  travel: Plane,
  education: GraduationCap,
  personal_care: Scissors,
  gifts: Gift,
  kids: Baby,
  pets: PawPrint,
  fees: Percent,
  debt: Landmark,
  taxes: FileText,
  cash: Banknote,
  transfers: ArrowLeftRight,
  other: CircleDashed,
  invest: TrendingUp,
  salary: Briefcase,
  side_income: Coins,
  benefits: HandCoins,
  investment_income: ChartLine,
  gift_income: Gift,
  other_income: Plus,
  internal: Repeat2,
};

export function CatIcon({ id, size = 18 }: { id: string; size?: number }) {
  const I = CAT_ICONS[id] ?? CircleDashed;
  return <I size={size} strokeWidth={1.9} aria-hidden />;
}

/** The category's icon on its own color. */
export function CatBadge({ id, small }: { id: string; small?: boolean }) {
  return (
    <span className={`cat-badge ${small ? "sm" : ""}`} style={{ ["--c" as string]: catColor(id) }}>
      <CatIcon id={id} size={small ? 15 : 19} />
    </span>
  );
}

export function Money({ v, cents, sign, className = "" }: { v: number; cents?: boolean; sign?: boolean; className?: string }) {
  return <span className={`money ${className}`}>{ils(v, { cents, sign })}</span>;
}

export function Delta({ now, before, goodWhenDown = true, label = "מהרגיל" }: { now: number; before: number; goodWhenDown?: boolean; label?: string }) {
  if (!before || !Number.isFinite(before)) return null;
  const diff = now - before;
  const pct = Math.round((diff / Math.abs(before)) * 100);
  if (Math.abs(pct) < 2) return <span className="muted">כרגיל</span>;
  const good = goodWhenDown ? diff < 0 : diff > 0;
  return (
    <span className={good ? "good" : "bad"}>
      <span className="num">{pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`}</span> {label}
    </span>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const first = ref.current?.querySelector<HTMLElement>("input,select,textarea,button:not(.icon-btn)");
    first?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // rendered on <body>: a sheet opened from inside an animated card must not be trapped in that card's box
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" ref={ref} style={wide ? { width: "min(760px,100%)" } : undefined}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="סגור">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

/** Number input that keeps its own text while typing. */
export function NumInput({ value, onChange, id, placeholder, step }: { value: number | undefined; onChange: (v: number | undefined) => void; id?: string; placeholder?: string; step?: string }) {
  const [text, setText] = useState(value === undefined || Number.isNaN(value) ? "" : String(value));
  useEffect(() => {
    const cur = text === "" ? undefined : Number(text.replace(/,/g, ""));
    if (cur !== value) setText(value === undefined || Number.isNaN(value) ? "" : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      id={id}
      className="input num"
      inputMode="decimal"
      placeholder={placeholder}
      step={step}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,-]/g, "");
        setText(t);
        const n = Number(t.replace(/,/g, ""));
        onChange(t === "" || Number.isNaN(n) ? undefined : n);
      }}
    />
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- toasts

type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
let toastId = 0;
const toastListeners = new Set<(t: Toast[]) => void>();
let toasts: Toast[] = [];

export function toast(text: string, action?: Toast["action"], ms = 5000) {
  const t = { id: ++toastId, text, action };
  toasts = [...toasts.slice(-2), t];
  toastListeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastListeners.forEach((l) => l(toasts));
  }, ms);
}

export function Toasts() {
  const [list, setList] = useState<Toast[]>(toasts);
  useEffect(() => {
    toastListeners.add(setList);
    return () => {
      toastListeners.delete(setList);
    };
  }, []);
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                toasts = toasts.filter((x) => x.id !== t.id);
                toastListeners.forEach((l) => l(toasts));
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Brand({ size = 30 }: { size?: number }) {
  // A compass rose drawn as a square monogram.
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--brand-tile, #0d3a2d)" />
      <path d="M16 5 L19.2 16 L16 27 L12.8 16 Z" fill="var(--brand-needle, #ffffff)" />
      <path d="M16 5 L19.2 16 L12.8 16 Z" fill="var(--brand-tip, #bdf563)" />
      <circle cx="16" cy="16" r="1.8" fill="var(--brand-tile, #0d3a2d)" />
    </svg>
  );
}
