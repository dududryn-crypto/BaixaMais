import { PrismaClient } from "@prisma/client";

/**
 * Instância única do Prisma (evita múltiplas conexões no hot reload do Next).
 * Todas as consultas usam a API parametrizada do Prisma — nenhuma SQL é montada
 * por concatenação de strings, o que elimina SQL injection.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Erros são lançados como exceções e tratados/logados pela aplicação;
    // o log interno "prisma:error" só duplicaria as mensagens.
    log: ["warn"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
