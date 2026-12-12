/**
 * Define uma senha NOVA para o administrador e mostra na tela (uma vez).
 * Cria o administrador se ele não existir. Encerra as sessões antigas dele.
 *
 *   npm.cmd run admin:senha                       (admin@faisca.local ou ADMIN_EMAIL do .env)
 *   npm.cmd run admin:senha -- voce@email.com     (outro e-mail)
 */
import "../src/lib/load-env";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword, passwordPolicy } from "../src/lib/auth/password";

const prisma = new PrismaClient();

async function main() {
  const arg = process.argv.slice(2).find((a) => a.includes("@"));
  const email = (arg ?? process.env.ADMIN_EMAIL ?? "admin@faisca.local").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`E-mail inválido: ${email}`);
  let password = "";
  while (!passwordPolicy.test(password)) password = `Bm${randomBytes(12).toString("base64url")}7`;
  const passwordHash = await hashPassword(password);
  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    await prisma.admin.update({ where: { id: existing.id }, data: { passwordHash, active: true } });
    await prisma.adminSession.deleteMany({ where: { adminId: existing.id } });
  } else {
    await prisma.admin.create({ data: { email, name: "Administrador", passwordHash, role: "OWNER", active: true } });
  }
  console.log("");
  console.log("==============================================");
  console.log(` Painel: http://localhost:${process.env.PORT || 3210}/admin/login`);
  console.log(` E-mail: ${email}`);
  console.log(` Senha:  ${password}`);
  console.log("==============================================");
  console.log(existing ? "Senha do administrador trocada." : "Administrador criado (perfil OWNER).");
  console.log("Se o site estiver aberto, não precisa reiniciar. Copie a senha agora: ela não fica salva em lugar nenhum.");
}

main()
  .catch((e) => {
    console.error(`Não foi possível definir a senha: ${(e as Error).message}`);
    console.error("O banco precisa estar ligado: deixe o `npm.cmd run start:local` rodando em outro terminal.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
