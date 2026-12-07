/**
 * Utilitários monetários. Valores trafegam como string decimal ("1299.90") ou
 * centavos inteiros para cálculo — nunca como float acumulado.
 */

export type DecimalLike = { toString(): string } | string | number | null | undefined;

/** Converte para centavos inteiros. Retorna null se inválido. */
export function toCents(value: DecimalLike): number | null {
  if (value === null || value === undefined || value === "") return null;
  const str = typeof value === "number" ? value.toFixed(2) : value.toString().trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(str)) return null;
  const [intPart, fracPart = ""] = str.split(".");
  const negative = intPart!.startsWith("-");
  const frac = (fracPart + "00").slice(0, 2);
  const roundDigit = Number(fracPart.charAt(2) || "0");
  let cents = Math.abs(Number(intPart)) * 100 + Number(frac);
  if (roundDigit >= 5) cents += 1;
  return negative ? -cents : cents;
}

export function centsToDecimalString(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const str = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return negative ? `-${str}` : str;
}

/** Desconto percentual com 2 casas, ou null se não for um desconto válido. */
export function discountPercent(original: DecimalLike, current: DecimalLike): number | null {
  const o = toCents(original);
  const c = toCents(current);
  if (o === null || c === null || o <= 0 || c <= 0 || c >= o) return null;
  return Math.round(((o - c) / o) * 10000) / 100;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(value: DecimalLike): string {
  const cents = toCents(value);
  if (cents === null) return "—";
  return brl.format(cents / 100);
}

/** Aceita "1.299,90", "1299.90", "1299,9" e devolve "1299.90" ou null. */
export function parseMoneyInput(input: string): string | null {
  const s = input.trim().replace(/[R$\s]/g, "");
  if (!s) return null;
  let normalized = s;
  if (s.includes(",")) normalized = s.replace(/\./g, "").replace(",", ".");
  const cents = toCents(normalized);
  if (cents === null || cents < 0) return null;
  return centsToDecimalString(cents);
}
