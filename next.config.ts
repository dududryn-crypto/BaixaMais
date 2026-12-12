import type { NextConfig } from "next";
import path from "node:path";

/**
 * Cabeçalhos de segurança aplicados a todas as rotas.
 * A CSP permite imagens das CDNs oficiais das lojas (mlstatic) e do próprio domínio.
 * Scripts inline são necessários para a hidratação do Next.js ('unsafe-inline' em script-src
 * é evitado em produção via nonce em versões futuras; documentado no README).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "img-src 'self' data: https://*.mlstatic.com https://*.mercadolivre.com.br https://*.mercadolibre.com https://m.media-amazon.com https://images-na.ssl-images-amazon.com https://*.susercontent.com",
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Fixa a raiz do projeto: evita que o Next "adivinhe" a raiz pelo package-lock.json
  // de uma pasta acima (ex.: C:\Users\<usuario>\package-lock.json).
  outputFileTracingRoot: path.resolve(__dirname),
  poweredByHeader: false,
  // O site usa <img> com imagens das lojas; o otimizador de imagens (sharp) não é usado
  images: { unoptimized: true },
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  serverExternalPackages: ["bullmq", "ioredis"],
  // Upload de banners pelo painel (até 2 imagens de 3 MB por envio)
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
