import { randomBytes } from "node:crypto";
import { Client } from "pg";

const email = process.argv[2]?.trim().toLowerCase();
const connectionString = process.env.DATABASE_ADMIN_URL;
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Uso: npm run admin:bootstrap -- pessoa@empresa.com");
if (!connectionString) throw new Error("Defina DATABASE_ADMIN_URL no .env para executar o bootstrap.");

const db = new Client({ connectionString });
await db.connect();
try {
  await db.query("BEGIN");
  let usuario = (await db.query<{ id: string }>(`SELECT id FROM usuario WHERE email=$1 FOR UPDATE`, [email])).rows[0];
  if (!usuario) usuario = (await db.query<{ id: string }>(`INSERT INTO usuario(email,hash_senha) VALUES($1,$2) RETURNING id`, [email, `google-managed:${randomBytes(32).toString("hex")}`])).rows[0];
  if (!usuario) throw new Error("Não foi possível preparar o usuário.");
  await db.query(`INSERT INTO usuario_acesso_interno(usuario_id,perfil,ativo) VALUES($1,'superadmin',true)
    ON CONFLICT(usuario_id) DO UPDATE SET perfil='superadmin',ativo=true`, [usuario.id]);
  await db.query("COMMIT");
  console.log(`Acesso superadmin concedido a ${email}. Entre com essa conta Google.`);
} catch (error) {
  await db.query("ROLLBACK");
  throw error;
} finally { await db.end(); }
