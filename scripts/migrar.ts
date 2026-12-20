/**
 * Aplica as migrações de db/migrations em ordem, uma vez cada.
 * Uso: DATABASE_ADMIN_URL=postgres://... npm run db:migrar
 * (precisa de um usuário dono do banco; a aplicação roda com o papel altis_app.)
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

export async function migrar(connectionString: string, pasta = join(process.cwd(), "db/migrations")) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS _migracoes (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())`);
    const arquivos = (await readdir(pasta)).filter((f) => f.endsWith(".sql")).sort();
    for (const nome of arquivos) {
      const ja = await client.query(`SELECT 1 FROM _migracoes WHERE nome = $1`, [nome]);
      if (ja.rowCount) continue;
      const sql = await readFile(join(pasta, nome), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO _migracoes (nome) VALUES ($1)`, [nome]);
        await client.query("COMMIT");
        console.log(`✔ ${nome}`);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`Falha em ${nome}: ${(e as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith("migrar.ts")) {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    console.error("Defina DATABASE_ADMIN_URL");
    process.exit(1);
  }
  migrar(url).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
