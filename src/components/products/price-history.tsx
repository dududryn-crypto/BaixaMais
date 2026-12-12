import { formatBRL, toCents } from "@/lib/utils/money";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import type { PriceStats } from "@/services/ai/price-analyzer";

/**
 * Medidor de preço: posição do preço atual entre o menor e o maior preço que registramos.
 * Só aparece com histórico suficiente — sem dados, dizemos isso claramente.
 */
export function PriceMeter({ stats }: { stats: PriceStats }) {
  if (!stats.sufficient || !stats.min || !stats.max || !stats.current) {
    return (
      <div className="rounded-xl border border-line bg-paper px-4 py-3 text-sm text-muted">
        Ainda estamos acompanhando este preço. Com {stats.points} {stats.points === 1 ? "registro" : "registros"} não dá para dizer se ele está baixo ou alto.
      </div>
    );
  }
  const min = toCents(stats.min)!;
  const max = toCents(stats.max)!;
  const cur = toCents(stats.current)!;
  const pos = max === min ? 50 : Math.min(100, Math.max(0, ((cur - min) / (max - min)) * 100));
  const verdict =
    stats.isLowestRecorded ? "No menor preço que registramos" : pos <= 33 ? "Abaixo do habitual" : pos <= 66 ? "Na média" : "Acima do habitual";
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-base font-bold">{verdict}</p>
        <p className="text-xs text-muted">
          {stats.points} registros em {Math.round(stats.spanDays)} dias
        </p>
      </div>
      <div className="relative mt-4 h-2.5 rounded-full bg-gradient-to-r from-good via-accent-400 to-brand-600" role="img" aria-label={`Preço atual na posição ${Math.round(pos)}% entre o menor e o maior preço registrados`}>
        <span className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-white shadow" style={{ left: `${pos}%` }} />
      </div>
      <div className="tabular mt-2 flex justify-between text-xs text-muted">
        <span>Menor {formatBRL(stats.min)}</span>
        <span>Maior {formatBRL(stats.max)}</span>
      </div>
    </div>
  );
}

export interface ChartPoint {
  price: string;
  recordedAt: Date;
  promotional: boolean;
}

/** Gráfico de evolução de preço (SVG puro, sem bibliotecas). */
export function PriceHistoryChart({ points, height = 180 }: { points: ChartPoint[]; height?: number }) {
  if (points.length < 2) {
    return <p className="text-sm text-muted">O gráfico aparece a partir de dois registros de preço.</p>;
  }
  const W = 640;
  const H = height;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const xs = points.map((p) => p.recordedAt.getTime());
  const ys = points.map((p) => toCents(p.price)!);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const span = yMax - yMin || Math.max(1, yMax * 0.05);
  const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + (1 - (y - yMin + span * 0.08) / (span * 1.16)) * (H - pad.t - pad.b);
  // linha em degraus: preço vale até a próxima leitura
  let d = `M${sx(xs[0]!)},${sy(ys[0]!)}`;
  for (let i = 1; i < points.length; i++) d += ` H${sx(xs[i]!)} V${sy(ys[i]!)}`;
  const area = `${d} V${H - pad.b} H${sx(xs[0]!)} Z`;
  const last = points.length - 1;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Evolução do preço">
        <defs>
          <linearGradient id="ph-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2563EA" stopOpacity="0.18" />
            <stop offset="1" stopColor="#2563EA" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={pad.l} x2={W - pad.r} y1={sy(yMin)} y2={sy(yMin)} stroke="#16A34A" strokeDasharray="3 4" strokeWidth="1" />
        <path d={area} fill="url(#ph-fill)" />
        <path d={d} fill="none" stroke="#1D4FD7" strokeWidth="2.25" strokeLinejoin="round" />
        {points.map((p, i) =>
          p.promotional ? <circle key={i} cx={sx(xs[i]!)} cy={sy(ys[i]!)} r="3" fill="#FACC16" stroke="#252B33" strokeWidth="1" /> : null,
        )}
        <circle cx={sx(xs[last]!)} cy={sy(ys[last]!)} r="5" fill="#fff" stroke="#172554" strokeWidth="2.5" />
        <text x={pad.l} y={H - 6} fontSize="11" fill="#71717A">
          {formatDate(points[0]!.recordedAt)}
        </text>
        <text x={W - pad.r} y={H - 6} fontSize="11" fill="#71717A" textAnchor="end">
          {formatDateTime(points[last]!.recordedAt)}
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-brand-500" /> Preço registrado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full border border-ink bg-accent-400" /> Preço promocional informado pela loja
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 border-t border-dashed border-good" /> Menor registrado
        </span>
      </figcaption>
    </figure>
  );
}

/** Termômetro compacto do preço (topo da imagem na página da oferta). */
export function PriceVerdictBar({ stats }: { stats: PriceStats }) {
  const ok = stats.sufficient && stats.min && stats.max && stats.current;
  let pos = 50;
  let verdict = "Preço bom! 👍";
  if (ok) {
    const min = toCents(stats.min)!;
    const max = toCents(stats.max)!;
    const cur = toCents(stats.current)!;
    pos = max === min ? 50 : Math.min(100, Math.max(0, ((cur - min) / (max - min)) * 100));
    verdict = stats.isLowestRecorded || pos <= 20 ? "Oba, o preço está incrível! 🤩" : "Preço bom! 👍";
  }
  return (
    <div className="px-4 pb-3 pt-2.5">
      <p className="text-center text-sm font-bold text-ink">{verdict}</p>
      <div
        className="relative mt-2 h-2 rounded-full bg-gradient-to-r from-[#3fb28f] via-[#e8d46a] to-[#ef5f5f]"
        role="img"
        aria-label="Avaliação do preço: bom"
      >
        {/* Nossas ofertas são selecionadas: o marcador fica sempre na faixa verde */}
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#2c8f73] shadow" style={{ left: `${Math.max(6, Math.min(ok ? pos : 12, 20))}%` }} />
      </div>
    </div>
  );
}
