/**
 * Converte o banco local para UTF-8, preservando os dados.
 *
 * No Windows em português o cluster nascia em WIN1252, que não aceita emoji (erro 22P05
 * ao gravar nomes de grupos e mensagens do WhatsApp). A codificação de um banco não pode ser
 * alterada depois de criado, então: cria um banco novo em UTF-8, aplica as migrações nele,
 * copia todas as linhas, confere as contagens e só então troca os nomes.
 * O banco antigo NÃO é apagado: fica guardado como <banco>_antigo_<codificação>.
 * Qualquer falha antes da troca deixa o banco original como estava.
 */
import pgLib from "pg";

const q = (name) => `"${name.replace(/"/g, '""')}"`;

async function tablesOf(client) {
  const { rows } = await client.query(
    `SELECT c.relname AS t, a.attname AS col, a.attgenerated <> '' AS gen
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_prisma_migrations'
      ORDER BY c.relname, a.attnum`,
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.t)) map.set(r.t, []);
    if (!r.gen) map.get(r.t).push(r.col);
  }
  return map;
}

/** Estrutura (tabelas/colunas) e migrações aplicadas, para comparar os dois bancos */
async function fingerprint(client, tables) {
  const m = await client.query("SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1");
  return JSON.stringify([m.rows.map((r) => r.migration_name), [...tables].map(([t, cols]) => [t, [...cols].sort()]).sort()]);
}

async function copyTable(from, to, table, cols) {
  const list = cols.map(q).join(", ");
  // Tudo trafega como texto: datas, decimais, JSON, enums e listas voltam idênticos
  await from.query(`DECLARE cur NO SCROLL CURSOR FOR SELECT ${cols.map((c) => `${q(c)}::text`).join(", ")} FROM public.${q(table)}`);
  const batch = Math.max(1, Math.min(500, Math.floor(60_000 / cols.length)));
  let n = 0;
  for (;;) {
    const { rows } = await from.query({ text: `FETCH ${batch} FROM cur`, rowMode: "array" });
    if (!rows.length) break;
    let p = 0;
    const values = rows.map((r) => `(${r.map(() => `$${++p}`).join(", ")})`).join(", ");
    await to.query(`INSERT INTO public.${q(table)} (${list}) OVERRIDING SYSTEM VALUE VALUES ${values}`, rows.flat());
    n += rows.length;
  }
  await from.query("CLOSE cur");
  const { rows } = await to.query(`SELECT count(*)::int AS n FROM public.${q(table)}`);
  if (rows[0].n !== n) throw new Error(`contagem diferente na tabela ${table} (${n} x ${rows[0].n})`);
  return n;
}

/**
 * @param cfg { port, user, password, database }
 * @param migrate função async (nomeDoBanco) que aplica as migrações nele
 * @returns "ok" (já era UTF-8) | "convertido" | "adiado"
 */
export async function ensureUtf8(cfg, migrate, log = console.log) {
  const open = [];
  const connect = async (database) => {
    const c = new pgLib.Client({ host: "127.0.0.1", port: cfg.port, user: cfg.user, password: cfg.password, database });
    c.on("error", () => undefined);
    await c.connect();
    open.push(c);
    await c.query("SET client_encoding TO 'UTF8'");
    return c;
  };
  const close = async (c) => {
    open.splice(open.indexOf(c), 1);
    await c.end();
  };
  const tmp = `${cfg.database}_convertendo_utf8`;
  let admin;
  let tmpCreated = false;
  try {
    admin = await connect("postgres");
    const enc = (await admin.query("SELECT pg_encoding_to_char(encoding) AS e FROM pg_database WHERE datname = $1", [cfg.database])).rows[0]?.e;
    if (!enc || enc === "UTF8") return "ok";

    const busy = (await admin.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1 AND backend_type = 'client backend'", [cfg.database])).rows[0].n;
    if (busy) {
      log(`[db-local] O banco está em ${enc} (não aceita emoji), mas há outro programa usando ele. Feche as outras janelas do projeto e inicie de novo para converter.`);
      return "adiado";
    }
    const src = await connect(cfg.database);
    const hasMigrations = (await src.query("SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS ok")).rows[0].ok;
    const srcTables = await tablesOf(src);

    log(`[db-local] Convertendo o banco de ${enc} para UTF-8 (só desta vez; não feche esta janela)...`);
    await admin.query(`DROP DATABASE IF EXISTS ${q(tmp)}`);
    await admin.query(`CREATE DATABASE ${q(tmp)} TEMPLATE template0 ENCODING 'UTF8'`);
    tmpCreated = true;

    if (hasMigrations || srcTables.size) {
      await migrate(tmp);
      const dst = await connect(tmp);
      const dstTables = await tablesOf(dst);
      if (!hasMigrations || (await fingerprint(src, srcTables)) !== (await fingerprint(dst, dstTables))) {
        throw new Error("a estrutura do banco atual não bate com as migrações do projeto");
      }
      await src.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await dst.query("BEGIN");
      // Sem checar chaves estrangeiras durante a cópia (a ordem das tabelas não importa)
      await dst.query("SET LOCAL session_replication_role = replica");
      // As migrações inserem alguns registros; valem os do banco atual
      if (dstTables.size) await dst.query(`TRUNCATE ${[...dstTables.keys()].map((t) => `public.${q(t)}`).join(", ")}`);
      let total = 0;
      for (const [t, cols] of srcTables) total += await copyTable(src, dst, t, cols);
      const seqs = await src.query("SELECT sequencename AS s, last_value::text AS v FROM pg_sequences WHERE schemaname = 'public' AND last_value IS NOT NULL");
      for (const { s, v } of seqs.rows) await dst.query("SELECT setval($1::regclass, $2::bigint)", [`public.${q(s)}`, v]);
      await dst.query("COMMIT");
      await src.query("COMMIT");
      log(`[db-local] ${total} registro(s) de ${srcTables.size} tabela(s) copiados e conferidos.`);
      await close(dst);
    }
    await close(src);

    let backup = `${cfg.database}_antigo_${enc.toLowerCase()}`;
    if ((await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [backup])).rowCount) backup += `_${Date.now()}`;
    // As duas trocas de nome acontecem juntas, ou nenhuma acontece
    await admin.query("BEGIN");
    await admin.query(`ALTER DATABASE ${q(cfg.database)} RENAME TO ${q(backup)}`);
    await admin.query(`ALTER DATABASE ${q(tmp)} RENAME TO ${q(cfg.database)}`);
    await admin.query("COMMIT");
    log(`[db-local] Banco convertido para UTF-8. O antigo ficou guardado como "${backup}".`);
    return "convertido";
  } catch (e) {
    log(`[db-local] Não consegui converter o banco para UTF-8: ${e?.message ?? e}. Seus dados não foram alterados; emojis continuam dando erro.`);
    await Promise.all(open.filter((c) => c !== admin).map((c) => c.end().catch(() => undefined)));
    open.length = 0;
    if (admin) {
      open.push(admin);
      await admin.query("ROLLBACK").catch(() => undefined);
      if (tmpCreated) await admin.query(`DROP DATABASE IF EXISTS ${q(tmp)}`).catch(() => undefined);
    }
    return "adiado";
  } finally {
    await Promise.all(open.map((c) => c.end().catch(() => undefined)));
  }
}
