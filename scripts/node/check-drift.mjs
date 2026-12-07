#!/usr/bin/env node
/**
 * Compara as migrações com o schema.prisma usando um banco descartável (SHADOW_DATABASE_URL).
 * Substitui o uso de "$SHADOW_DATABASE_URL" no package.json, que não funciona no Windows.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { ROOT, envValue } from "./env.mjs";

const shadow = envValue("SHADOW_DATABASE_URL");
if (!shadow) {
  console.error("Defina SHADOW_DATABASE_URL (no .env ou no ambiente) apontando para um banco descartável.");
  process.exit(1);
}
const require = createRequire(import.meta.url);
const prismaBin = require.resolve("prisma/build/index.js", { paths: [ROOT] });
const r = spawnSync(
  process.execPath,
  [prismaBin, "migrate", "diff", "--from-migrations", "prisma/migrations", "--to-schema-datamodel", "prisma/schema.prisma", "--shadow-database-url", shadow, "--exit-code"],
  { cwd: ROOT, stdio: "inherit" },
);
if (r.status === 0) console.log("Sem diferenças: as migrações correspondem ao schema.");
else if (r.status === 2) console.error("Há diferenças entre as migrações e o schema. Gere uma migração: npx prisma migrate dev --name ajuste");
process.exit(r.status ?? 1);
