import { useEffect, useRef, useState, type ReactNode } from "react";
import { ils, ilsShort, monthShort, HE_DAYS_SHORT, parseDate, pad } from "../lib/format";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}

function ticks(max: number, count = 4): number[] {
  const out: number[] = [];
  for (let i = 0; i <= count; i++) out.push((max / count) * i);
  return out;
}

const axisLabel = (v: number) => {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(a % 1_000_000 ? 1 : 0)}M`;
  if (a >= 10000) return `${sign}${Math.round(a / 1000)}K`;
  if (a >= 1000) return `${sign}${(a / 1000).toFixed(a % 1000 ? 1 : 0)}K`;
  return `${sign}${Math.round(a)}`;
};

// ===================================================================== spending pace

export interface PaceSeries {
  name: string;
  values: number[]; // cumulative per day (may be shorter than days)
  kind: "main" | "ghost" | "plan";
}

/** Cumulative spend through the month: this month vs last month vs the plan line. */
export function PaceChart({ days, series, height = 230, today }: { days: number; series: PaceSeries[]; height?: number; today?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 8,
    padR = 40,
    padT = 14,
    padB = 26;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const iw = Math.max(10, w - padL - padR);
  const ih = height - padT - padB;
  // RTL: day 1 on the right
  const x = (d: number) => padL + iw - ((d - 1) / Math.max(1, days - 1)) * iw;
  const y = (v: number) => padT + ih - (v / max) * ih;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const main = series.find((s) => s.kind === "main");
  const onMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const d = Math.round(((padL + iw - px) / iw) * (days - 1)) + 1;
    setHover(Math.max(1, Math.min(days, d)));
  };
  return (
    <div className="chart-wrap" ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="קצב ההוצאות המצטבר לאורך החודש">
          {ticks(max).map((t) => (
            <g key={t}>
              <line x1={padL} x2={padL + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={padL + iw + 6} y={y(t) + 4} textAnchor="start">
                {axisLabel(t)}
              </text>
            </g>
          ))}
          {[1, 8, 15, 22, days].map((d) => (
            <text key={d} x={x(d)} y={height - 6} textAnchor="middle">
              {d}
            </text>
          ))}
          {series.map((s) =>
            s.kind === "plan" ? (
              <path key={s.name} d={path(s.values)} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" />
            ) : s.kind === "ghost" ? (
              <path key={s.name} d={path(s.values)} fill="none" stroke="var(--want)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ) : null,
          )}
          {main && main.values.length > 0 && (
            <>
              <path d={`${path(main.values)}L${x(main.values.length)},${y(0)}L${x(1)},${y(0)}Z`} fill="var(--ink)" opacity={0.07} />
              <path d={path(main.values)} fill="none" stroke="var(--ink)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(main.values.length)} cy={y(main.values[main.values.length - 1])} r={5} fill="var(--accent)" stroke="var(--ink)" strokeWidth={2} />
            </>
          )}
          {today && today <= days && <line x1={x(today)} x2={x(today)} y1={padT} y2={padT + ih} stroke="var(--line)" />}
          {hover && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="var(--ink)" strokeWidth={1} opacity={0.4} />
              {series.map((s) =>
                s.values[hover - 1] !== undefined ? <circle key={s.name} cx={x(hover)} cy={y(s.values[hover - 1])} r={4} fill={s.kind === "main" ? "var(--ink)" : "var(--want)"} stroke="var(--bg)" strokeWidth={2} /> : null,
              )}
            </>
          )}
        </svg>
      )}
      {hover && w > 0 && (
        <div className="tip" style={{ left: x(hover), top: padT + 10 }}>
          <div>יום {hover}</div>
          {series.map((s) => (s.values[hover - 1] !== undefined ? <div key={s.name}>{s.name}: {ils(s.values[hover - 1])}</div> : null))}
        </div>
      )}
    </div>
  );
}

// ===================================================================== month columns

export interface MonthCol {
  month: string;
  need: number;
  want: number;
  save: number;
  income: number;
}

/** Where each month's money went (stacked) against the month's income (tick). */
export function MonthColumns({ data, height = 240, onPick, active }: { data: MonthCol[]; height?: number; onPick?: (m: string) => void; active?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padT = 14,
    padB = 26,
    padR = 40;
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.income, d.need + d.want + d.save))));
  const iw = Math.max(10, w - padR);
  const ih = height - padT - padB;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.min(24, slot * 0.55);
  const y = (v: number) => padT + ih - (v / max) * ih;
  // RTL: oldest on the right
  const cx = (i: number) => iw - slot * i - slot / 2;
  return (
    <div className="chart-wrap" ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={height} role="img" aria-label="הכנסות מול לאן הלך הכסף בכל חודש">
          {ticks(max).map((t) => (
            <g key={t}>
              <line x1={0} x2={iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={iw + 6} y={y(t) + 4}>
                {axisLabel(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const segs = [
              { v: d.need, c: "var(--need)" },
              { v: d.want, c: "var(--want)" },
              { v: d.save, c: "var(--save)" },
            ];
            let acc = 0;
            const x0 = cx(i) - bw / 2;
            return (
              <g
                key={d.month}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onClick={() => onPick?.(d.month)}
                style={{ cursor: onPick ? "pointer" : undefined }}
              >
                <rect x={cx(i) - slot / 2} y={padT} width={slot} height={ih} fill={active === d.month ? "var(--plane-2)" : "transparent"} />
                {segs.map((s, k) => {
                  if (s.v <= 0) return null;
                  const top = y(acc + s.v);
                  const h = Math.max(1, y(acc) - top - (acc > 0 ? 2 : 0));
                  acc += s.v;
                  return <rect key={k} x={x0} y={top} width={bw} height={h} fill={s.c} rx={k === 2 || (k === 1 && d.save <= 0) || (k === 0 && d.want <= 0 && d.save <= 0) ? 3 : 0} />;
                })}
                {d.income > 0 && <line x1={cx(i) - bw / 2 - 6} x2={cx(i) + bw / 2 + 6} y1={y(d.income)} y2={y(d.income)} stroke="var(--ink)" strokeWidth={2.5} />}
                <text x={cx(i)} y={height - 6} textAnchor="middle" className={active === d.month ? "lbl" : ""}>
                  {monthShort(d.month)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <div className="tip" style={{ left: cx(hover), top: padT + 6 }}>
          <div>
            <b>{monthShort(data[hover].month)}</b>
          </div>
          <div>הכנסה: {ils(data[hover].income)}</div>
          <div>צרכים: {ils(data[hover].need)}</div>
          <div>רצונות: {ils(data[hover].want)}</div>
          <div>חיסכון והשקעה: {ils(data[hover].save)}</div>
        </div>
      )}
    </div>
  );
}

// ===================================================================== ring

export function Ring({ value, size = 132, label, sub, dark }: { value: number; size?: number; label?: ReactNode; sub?: ReactNode; dark?: boolean }) {
  const r = size / 2 - 9;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`ציון ${Math.round(v)} מתוך 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? "color-mix(in srgb, var(--bg) 22%, transparent)" : "var(--plane)"} strokeWidth={10} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={`${(c * v) / 100} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" className="ring-num" fontSize={size * 0.3} fill={dark ? "var(--bg)" : "var(--ink)"} dy={sub ? -6 : 0}>
        {label ?? Math.round(v)}
      </text>
      {sub && (
        <text x="50%" y="50%" textAnchor="middle" dy={size * 0.2} fontSize={12} fill={dark ? "var(--bg)" : "var(--muted)"} opacity={dark ? 0.7 : 1}>
          {sub}
        </text>
      )}
    </svg>
  );
}

// ===================================================================== sparkline

export function Spark({ values, width = 90, height = 26 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const x = (i: number) => width - (i / (values.length - 1)) * (width - 4) - 2;
  const y = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg width={width} height={height} aria-hidden>
      <path d={d} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3} fill="var(--ink)" />
    </svg>
  );
}

// ===================================================================== area (projection, net worth)

export function AreaChart({
  points,
  height = 220,
  xLabel,
  series,
}: {
  points: { x: number; label: string }[];
  series: { name: string; values: number[]; kind: "main" | "ghost" }[];
  height?: number;
  xLabel?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padT = 14,
    padB = 26,
    padR = 46;
  const vals = series.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  const max = niceMax(Math.max(1, ...vals));
  const min = Math.min(0, ...vals);
  const iw = Math.max(10, w - padR);
  const ih = height - padT - padB;
  const n = points.length;
  const x = (i: number) => iw - (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => padT + ih - ((v - min) / (max - min || 1)) * ih;
  const line = (v: number[]) =>
    v
      .map((p, i) => (Number.isFinite(p) ? `${i && Number.isFinite(v[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}` : ""))
      .join("");
  const labelEvery = Math.ceil(n / 6);
  return (
    <div className="chart-wrap" ref={ref}>
      {w > 0 && (
        <svg
          className="chart"
          width={w}
          height={height}
          role="img"
          aria-label={xLabel}
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGElement).getBoundingClientRect();
            const i = Math.round(((iw - (e.clientX - r.left)) / iw) * (n - 1));
            setHover(Math.max(0, Math.min(n - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {ticks(max - min).map((t) => (
            <g key={t}>
              <line x1={0} x2={iw} y1={y(t + min)} y2={y(t + min)} stroke="var(--grid)" />
              <text x={iw + 6} y={y(t + min) + 4}>
                {axisLabel(t + min)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle">
                {p.label}
              </text>
            ) : null,
          )}
          {series.map((s) => {
            const fin = s.values.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0);
            const a = fin[0] ?? 0,
              b = fin[fin.length - 1] ?? 0;
            return s.kind === "main" ? (
              <g key={s.name}>
                {fin.length > 1 && <path d={`${line(s.values)}L${x(b)},${y(Math.max(min, 0))}L${x(a)},${y(Math.max(min, 0))}Z`} fill="var(--save)" opacity={0.12} />}
                <path d={line(s.values)} fill="none" stroke="var(--save)" strokeWidth={2.25} strokeLinejoin="round" />
              </g>
            ) : (
              <path key={s.name} d={line(s.values)} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" />
            );
          })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="var(--ink)" opacity={0.35} />}
        </svg>
      )}
      {hover !== null && (
        <div className="tip" style={{ left: x(hover), top: padT + 6 }}>
          <div>
            <b>{points[hover].label}</b>
          </div>
          {series.map((s) => (Number.isFinite(s.values[hover]) ? <div key={s.name}>{s.name}: {ils(s.values[hover])}</div> : null))}
        </div>
      )}
    </div>
  );
}

// ===================================================================== HTML bars

export function Bars({
  rows,
  max,
}: {
  rows: { key: string; label: ReactNode; value: number; mark?: number; usual?: number; over?: boolean; soft?: boolean; right?: ReactNode; onClick?: () => void }[];
  max?: number;
}) {
  const m = max ?? Math.max(1, ...rows.map((r) => Math.max(r.value, r.mark ?? 0, r.usual ?? 0)));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.key} onClick={r.onClick} style={r.onClick ? { cursor: "pointer" } : undefined}>
          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</div>
          <div className="bar-track">
            <div className={`bar-fill ${r.over ? "over" : r.soft ? "soft" : ""}`} style={{ width: `${Math.max(0, (r.value / m) * 100)}%` }} />
            {r.usual !== undefined && r.usual > 0 && <div className="bar-mark usual" style={{ insetInlineStart: `${Math.min(100, (r.usual / m) * 100)}%` }} title="הממוצע שלך" />}
            {r.mark !== undefined && r.mark > 0 && <div className="bar-mark" style={{ insetInlineStart: `${Math.min(100, (r.mark / m) * 100)}%` }} title="תקציב" />}
          </div>
          <div className="money" style={{ fontWeight: 500 }}>
            {r.right ?? ilsShort(r.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One whole split into parts (needs / wants / savings). */
export function SegBar({ parts }: { parts: { label: string; value: number; color: string; ink: string }[] }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  if (total <= 0) return null;
  return (
    <div>
      <div className="segbar" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => {
            const share = p.value / total;
            return (
              <div key={p.label} style={{ flex: `${share} 1 0`, background: p.color, color: p.ink }} title={`${p.label}: ${ils(p.value)}`}>
                {share > 0.09 ? `${Math.round(share * 100)}%` : ""}
              </div>
            );
          })}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.label}>
            <i className="swatch" style={{ background: p.color, outline: "1px solid var(--line)" }} />
            {p.label} <span className="money muted">{ils(p.value)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ===================================================================== calendar heatmap

export function Heatmap({ month, daily, onDay }: { month: string; daily: number[]; onDay?: (date: string) => void }) {
  const first = parseDate(`${month}-01`).getDay();
  const max = Math.max(1, ...daily);
  const cells: ReactNode[] = HE_DAYS_SHORT.map((d) => (
    <div key={`h${d}`} className="hd">
      {d}
    </div>
  ));
  for (let i = 0; i < first; i++) cells.push(<div key={`e${i}`} />);
  daily.forEach((v, i) => {
    const t = v / max;
    const bg = v <= 0 ? "var(--plane-3)" : `color-mix(in srgb, var(--ink) ${Math.round(12 + t * 78)}%, var(--bg))`;
    const ink = t > 0.45 ? "var(--bg)" : "var(--ink-2)";
    const date = `${month}-${pad(i + 1)}`;
    cells.push(
      <div key={i} style={{ background: bg, color: ink, cursor: onDay ? "pointer" : undefined }} title={`${i + 1}: ${ils(v)}`} onClick={() => onDay?.(date)}>
        {i + 1}
      </div>,
    );
  });
  return <div className="heat">{cells}</div>;
}
