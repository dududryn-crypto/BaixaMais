import Link from "next/link";
import { siteConfig } from "@/config/site";

/**
 * Marca BaixaMais: o "+" (mais) cuja haste desce e vira uma seta (baixa), em degradê
 * de branco para azul vivo, sobre um quadrado em azul profundo.
 */
export function LogoMark({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id="bm-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1F2B5E" />
          <stop offset="1" stopColor="#0A1131" />
        </linearGradient>
        <linearGradient id="bm-stem" x1="0.75" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#F6F8FF" />
          <stop offset="0.5" stopColor="#9DBBFF" />
          <stop offset="1" stopColor="#2563EA" />
        </linearGradient>
        <linearGradient id="bm-bar" x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0" stopColor="#2563EA" />
          <stop offset="0.55" stopColor="#7FA3F7" />
          <stop offset="1" stopColor="#F1F5FF" />
        </linearGradient>
        <linearGradient id="bm-fold" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#1E4FD6" />
          <stop offset="1" stopColor="#4F7FF3" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#bm-bg)" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" fill="none" stroke="#FFFFFF" strokeOpacity="0.1" />
      <rect x="11" y="24" width="42" height="12" rx="6" fill="url(#bm-bar)" />
      <path d="M26.2 14.6a5.8 5.8 0 0 1 11.6 0V40h5.3c1.8 0 2.7 2.1 1.5 3.4L33.5 55.6a2 2 0 0 1-3 0L19.4 43.4c-1.2-1.3-.3-3.4 1.5-3.4h5.3z" fill="url(#bm-stem)" />
      <path d="M26.2 36 37.8 24v6.4L26.2 42.4z" fill="url(#bm-fold)" />
    </svg>
  );
}

/** "Baixa" + "Mais": no fundo escuro, "Mais" em amarelo; no claro, em azul vivo. */
export function Wordmark({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const name = siteConfig.name;
  const m = /^(Baixa)(Mais)$/.exec(name);
  const base = tone === "dark" ? "text-white" : "text-brand-900";
  const second = tone === "dark" ? "text-accent-400" : "text-brand-500";
  return (
    <span className={`font-display font-extrabold leading-none tracking-[-0.035em] ${base} ${className}`}>
      {m ? (
        <>
          {m[1]}
          <span className={second}>{m[2]}</span>
        </>
      ) : (
        name
      )}
    </span>
  );
}

export function Logo({ href = "/", tone = "light", size = 34 }: { href?: string; tone?: "light" | "dark"; size?: number }) {
  return (
    <Link href={href} className="group inline-flex shrink-0 items-center gap-2.5" aria-label={`${siteConfig.name} — página inicial`}>
      <LogoMark size={size} className="transition-transform duration-300 group-hover:-translate-y-0.5" />
      <Wordmark tone={tone} className="text-[1.4rem]" />
    </Link>
  );
}
