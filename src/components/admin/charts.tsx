import { formatNumber } from "@/lib/utils/format";
import type { DailyPoint } from "@/services/analytics/reports";

/** Gráfico de barras agrupadas (visualizações x cliques) em SVG puro, acessível. */
export function TrafficChart({ data, height = 220 }: { data: DailyPoint[]; height?: number }) {
  const W = 720;
  const H = height;
  const pad = { l: 36, r: 8, t: 12, b: 26 };
  const max = Math.max(1, ...data.map((d) => Math.max(d.views, d.clicks)));
  const nice = Math.ceil(max / 5) * 5 || 5;
  const bw = (W - pad.l - pad.r) / Math.max(1, data.length);
  const y = (v: number) => pad.t + (1 - v / nice) * (H - pad.t - pad.b);
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.ceil(data.length / 8);
  const totalViews = data.reduce((a, d) => a + d.views, 0);
  const totalClicks = data.reduce((a, d) => a + d.clicks, 0);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${formatNumber(totalViews)} visualizações e ${formatNumber(totalClicks)} cliques no período`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#E4E4E7" strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={pad.l - 6} y={y(t) + 4} fontSize="10" textAnchor="end" fill="#71717A">
              {formatNumber(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * bw;
          const inner = Math.max(2, bw * 0.7);
          const half = inner / 2;
          return (
            <g key={d.day}>
              <title>{`${d.day}: ${d.views} visualizações, ${d.clicks} cliques`}</title>
              <rect x={x + (bw - inner) / 2} y={y(d.views)} width={half - 1} height={Math.max(0, H - pad.b - y(d.views))} rx="2" fill="#BBD0FB" />
              <rect x={x + (bw - inner) / 2 + half} y={y(d.clicks)} width={half - 1} height={Math.max(0, H - pad.b - y(d.clicks))} rx="2" fill="#2563EA" />
              {i % labelEvery === 0 && (
                <text x={x + bw / 2} y={H - 8} fontSize="10" textAnchor="middle" fill="#71717A">
                  {d.day.slice(8, 10)}/{d.day.slice(5, 7)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#BBD0FB]" /> Visualizações</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-500" /> Cliques</span>
      </figcaption>
    </figure>
  );
}

export function BarList({ items, valueLabel }: { items: Array<{ label: string; value: number }>; valueLabel?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex justify-between text-sm">
            <span className="truncate pr-3">{i.label}</span>
            <span className="tabular font-semibold">
              {formatNumber(i.value)}
              {valueLabel ? ` ${valueLabel}` : ""}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
