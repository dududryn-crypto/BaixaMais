/** Constantes compartilhadas com o middleware (Edge) — sem imports de Node aqui. */

/**
 * Cookies de sessão: em https usamos o prefixo __Host- (exige Secure); em http — rodando no
 * computador (localhost ou IP da rede) — o navegador RECUSA cookies Secure, e o login "não
 * entrava". Por isso o nome/flag dependem do protocolo da requisição, e quem lê aceita os dois.
 */
export const SESSION_COOKIE_SECURE = "__Host-faisca_admin";
export const SESSION_COOKIE_PLAIN = "faisca_admin";
export const SESSION_COOKIES = [SESSION_COOKIE_SECURE, SESSION_COOKIE_PLAIN] as const;
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_IDLE_SECONDS = 12 * 60 * 60;

/** Conta pública (clientes do site) — cookie separado do painel */
export const USER_COOKIE_SECURE = "__Host-bm_user";
export const USER_COOKIE_PLAIN = "bm_user";
export const USER_COOKIES = [USER_COOKIE_SECURE, USER_COOKIE_PLAIN] as const;
export const USER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
