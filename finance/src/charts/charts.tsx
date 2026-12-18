import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
              <path d={`${path(main.values)}L${x(main.values.length)},${y(0)}L${x(1)},${y(0)}Z`} fill="var(--chart)" opacity={0.1} />
              <path d={path(main.values)} fill="none" stroke="var(--chart)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(main.values.length)} cy={y(main.values[main.values.length - 1])} r={5} fill="var(--accent)" stroke="var(--chart)" strokeWidth={2} />
            </>
          )}
          {today && today <= days && <line x1={x(today)} x2={x(today)} y1={padT} y2={padT + ih} stroke="var(--line)" />}
          {hover && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="var(--ink)" strokeWidth={1} opacity={0.4} />
              {series.map((s) =>
                s.values[hover - 1] !== undefined ? <circle key={s.name} cx={x(hover)} cy={y(s.values[hover - 1])} r={4} fill={s.kind === "main" ? "var(--chart)" : "var(--want)"} stroke="var(--bg)" strokeWidth={2} /> : null,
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
      <path d={d} fill="none" stroke="var(--chart)" strokeWidth={1.75} strokeLinejoin="round" opacity={0.85} />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3} fill="var(--chart)" />
    </svg>
  );
}

/** A soft, full-width area sparkline in a category's own color. Newest value on the left (RTL time). */
export function SparkArea({ values, color = "var(--forest-2)", height = 44 }: { values: number[]; color?: string; height?: number }) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return <div style={{ height }} />;
  const W = 100;
  const max = Math.max(...values, 1);
  const x = (i: number) => W - (i / (values.length - 1)) * W;
  const y = (v: number) => height - 2 - (v / max) * (height - 8);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join("");
  const last = values.length - 1;
  return (
    <svg className="spark-area" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }} aria-hidden>
      <defs>
        <linearGradient id={`sa${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.35} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line}L0,${height}L${W},${height}Z`} fill={`url(#sa${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <line x1={x(last)} x2={x(last)} y1={y(values[last])} y2={height} stroke={color} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" opacity={0.6} />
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
  const max = niceMax(Math.max(100, ...vals));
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
  rows: { key: string; label: ReactNode; value: number; mark?: number; usual?: number; over?: boolean; soft?: boolean; right?: ReactNode; onClick?: () => void; color?: string }[];
  max?: number;
}) {
  const m = max ?? Math.max(1, ...rows.map((r) => Math.max(r.value, r.mark ?? 0, r.usual ?? 0)));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.key} onClick={r.onClick} style={r.onClick ? { cursor: "pointer" } : undefined}>
          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</div>
          <div className="bar-track">
            <div
              className={`bar-fill ${r.over ? "over" : r.soft ? "soft" : ""}`}
              style={{ width: `${Math.max(0, (r.value / m) * 100)}%`, ...(r.color && !r.over ? { background: r.color } : {}) }}
            />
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
    const bg = v <= 0 ? "var(--plane-3)" : `color-mix(in srgb, var(--chart) ${Math.round(14 + t * 80)}%, var(--surface))`;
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


// ===================================================================== donut

export function Donut({
  parts,
  size = 190,
  center,
  sub,
  active,
  onPick,
}: {
  parts: { key: string; value: number; color: string; label: string }[];
  size?: number;
  center?: ReactNode;
  sub?: ReactNode;
  active?: string | null;
  onPick?: (key: string) => void;
}) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 3 : 0;
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / (total || 1)) * 100)}%`).join(", ")}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={22} />
      {total > 0 &&
        parts.map((p) => {
          const len = (Math.max(0, p.value) / total) * c;
          const dash = Math.max(0, len - gap);
          const el = (
            <circle
              key={p.key}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={active === p.key ? 28 : 22}
              strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-acc}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ cursor: onPick ? "pointer" : undefined, transition: "stroke-width .2s" }}
              onClick={() => onPick?.(p.key)}
            >
              <title>{`${p.label}: ${ils(p.value)}`}</title>
            </circle>
          );
          acc += len;
          return el;
        })}
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" dy={sub ? -9 : 0} fontSize={size * 0.13} fontWeight={800} fill="var(--ink)" style={{ fontFamily: "var(--font)" }}>
        {center}
      </text>
      {sub && (
        <text x="50%" y="50%" textAnchor="middle" dy={size * 0.11} fontSize={12.5} fill="var(--muted)" style={{ fontFamily: "var(--font)" }}>
          {sub}
        </text>
      )}
    </svg>
  );
}

// ===================================================================== gauge: are we fine or overspending?

/** value: spend pace relative to plan, -0.5 (well under) … 0 (on plan) … +0.5 (well over). */
export function Gauge({ value, size = 150, label }: { value: number; size?: number; label?: ReactNode }) {
  const v = Math.max(-0.5, Math.min(0.5, value));
  const w = size;
  const h = size * 0.62;
  const cx = w / 2;
  const cy = h - 8;
  const r = w / 2 - 14;
  // RTL reading: "under plan" (good) on the right, "over plan" (bad) on the left
  const angle = (t: number) => Math.PI * (1 - (0.5 - t)); // t in [-0.5, 0.5] -> PI..0 mirrored
  const pt = (t: number, rr = r) => {
    const a = Math.PI - angle(t);
    return [cx + rr * Math.cos(Math.PI - a), cy - rr * Math.sin(Math.PI - a)];
  };
  const arc = (t0: number, t1: number) => {
    const [x0, y0] = pt(t0);
    const [x1, y1] = pt(t1);
    return `M${x0},${y0} A${r},${r} 0 0 ${t1 > t0 ? 0 : 1} ${x1},${y1}`;
  };
  const [nx, ny] = pt(v, r - 16);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={typeof label === "string" ? label : "מד חריגה"}>
      <path d={arc(-0.5, -0.08)} stroke="#22b573" strokeWidth={12} fill="none" strokeLinecap="round" />
      <path d={arc(-0.06, 0.1)} stroke="#f5b82e" strokeWidth={12} fill="none" />
      <path d={arc(0.12, 0.5)} stroke="#ff5a4e" strokeWidth={12} fill="none" strokeLinecap="round" />
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--ink)" strokeWidth={4} strokeLinecap="round" style={{ transition: "all .8s cubic-bezier(.2,.7,.2,1)" }} />
      <circle cx={cx} cy={cy} r={8} fill="var(--ink)" />
      <circle cx={cx} cy={cy} r={3} fill="var(--surface)" />
    </svg>
  );
}

// ===================================================================== monthly index line + over/under bars

export function TrendLine({ points, height = 170, max = 100, min = 0, color = "var(--forest-2)", fmt = (v: number) => String(Math.round(v)), goal }: { points: { label: string; value: number | null }[]; height?: number; max?: number; min?: number; color?: string; fmt?: (v: number) => string; goal?: { value: number; label: string } }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const uid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const padT = 16,
    padB = 24,
    padX = 14;
  const n = points.length;
  const iw = Math.max(10, w - padX * 2);
  const ih = height - padT - padB;
  const x = (i: number) => padX + iw - (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => padT + ih - ((Math.max(min, Math.min(max, v)) - min) / (max - min || 1)) * ih;
  const fin = points.map((p, i) => (p.value === null ? null : ([x(i), y(p.value)] as const)));
  const d = fin.map((p, i) => (p ? `${i && fin[i - 1] ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}` : "")).join("");
  const firstI = fin.findIndex(Boolean);
  const lastI = fin.length - 1 - [...fin].reverse().findIndex(Boolean);
  const gid = `tl${uid}`;
  return (
    <div className="chart-wrap" ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={height} role="img" aria-label="מדד לאורך זמן" onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity={0.28} />
              <stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((t) => (
            <line key={t} x1={padX} x2={padX + iw} y1={padT + ih - t * ih} y2={padT + ih - t * ih} stroke="var(--grid)" />
          ))}
          {goal && (
            <g>
              <line x1={padX} x2={padX + iw} y1={y(goal.value)} y2={y(goal.value)} stroke="var(--muted)" strokeDasharray="4 4" />
              <text x={padX + 2} y={y(goal.value) - 5} textAnchor="start" style={{ fontSize: 10.5 }}>
                {goal.label}
              </text>
            </g>
          )}
          {min < 0 && <line x1={padX} x2={padX + iw} y1={y(0)} y2={y(0)} stroke="var(--line)" />}
          {firstI >= 0 && lastI > firstI && <path d={`${d}L${x(lastI)},${padT + ih}L${x(firstI)},${padT + ih}Z`} fill={`url(#${gid})`} />}
          <path d={d} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          {fin.map((p, i) =>
            p ? (
              <g key={i} onPointerEnter={() => setHover(i)}>
                <circle cx={p[0]} cy={p[1]} r={14} fill="transparent" />
                <circle cx={p[0]} cy={p[1]} r={i === lastI ? 6 : 4} fill={i === lastI ? "var(--lime)" : "var(--surface)"} stroke={color} strokeWidth={2.5} />
              </g>
            ) : null,
          )}
          {points.map((p, i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle">
              {p.label}
            </text>
          ))}
        </svg>
      )}
      {hover !== null && fin[hover] && (
        <div className="tip" style={{ left: fin[hover]![0], top: fin[hover]![1] - 6 }}>
          {points[hover].label}: <b>{fmt(points[hover].value!)}</b>
        </div>
      )}
    </div>
  );
}

/** Over (+) or under (−) plan per month, as bars from a middle line. */
export function OverUnder({ points, height = 170 }: { points: { label: string; value: number | null; amount?: number }[]; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const padT = 10,
    padB = 24;
  const n = points.length;
  const max = Math.max(0.2, ...points.map((p) => Math.abs(p.value ?? 0)));
  const ih = height - padT - padB;
  const mid = padT + ih / 2;
  const slot = (w || 1) / Math.max(1, n);
  const bw = Math.min(26, slot * 0.55);
  const cx = (i: number) => (w || 0) - slot * i - slot / 2;
  return (
    <div className="chart-wrap" ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={height} role="img" aria-label="חריגה מהתוכנית לפי חודש">
          <line x1={0} x2={w} y1={mid} y2={mid} stroke="var(--line)" strokeWidth={1.5} />
          {points.map((p, i) => {
            if (p.value === null) return null;
            const h = (Math.abs(p.value) / max) * (ih / 2);
            const over = p.value > 0;
            return (
              <g key={i}>
                <rect x={cx(i) - bw / 2} y={over ? mid - h : mid} width={bw} height={Math.max(2, h)} rx={6} fill={over ? "#ff5a4e" : "#22b573"}>
                  <title>{`${p.label}: ${over ? "חריגה" : "מתחת לתוכנית"} ${Math.round(Math.abs(p.value) * 100)}%${p.amount !== undefined ? ` (${ils(Math.abs(p.amount))})` : ""}`}</title>
                </rect>
                <text x={cx(i)} y={over ? mid - h - 4 : mid + h + 12} textAnchor="middle" className="lbl" style={{ fontSize: 11 }}>
                  {`${over ? "+" : "−"}${Math.round(Math.abs(p.value) * 100)}%`}
                </text>
              </g>
            );
          })}
          {points.map((p, i) => (
            <text key={`l${i}`} x={cx(i)} y={height - 6} textAnchor="middle">
              {p.label}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}
