import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

/**
 * Hash de senha com scrypt (nativo do Node, sem dependências).
 * Formato: scrypt$N$r$p$salt(base64)$hash(base64)
 * Parâmetros: N=2^15, r=8, p=1 (~32 MiB de memória por hash) — recomendação OWASP.
 */
const N = 1 << 15;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 128 * N * R * 2;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64"), hash.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), Number(n), Number(r), Number(p));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Hash fixo usado para equalizar o tempo de resposta quando o e-mail não existe. */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

export const passwordPolicy = {
  minLength: 12,
  describe: "Mínimo de 12 caracteres, com letras e números.",
  test(pw: string): boolean {
    return pw.length >= 12 && /[a-zA-Z]/.test(pw) && /\d/.test(pw);
  },
};

/** Contas públicas (clientes): mínimo menor que o do painel, ainda com letras e números */
export const userPasswordPolicy = {
  minLength: 8,
  describe: "Mínimo de 8 caracteres, com letras e números.",
  test(pw: string): boolean {
    return pw.length >= 8 && pw.length <= 200 && /[a-zA-Z]/.test(pw) && /\d/.test(pw);
  },
};
