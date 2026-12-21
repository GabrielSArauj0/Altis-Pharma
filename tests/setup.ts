import { Client, Pool } from "pg";
import { migrar } from "../scripts/migrar";
import { setPoolForTests, type ContextoRequisicao } from "@/server/db/pool";

const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://rebecasales@localhost:5432/altis_teste";
const APP = process.env.TEST_DATABASE_URL ?? "postgres://altis_app:troque-esta-senha@localhost:5432/altis_teste";

/** Recria o banco de teste do zero e aplica as migrações. */
export async function prepararBanco(): Promise<{ admin: Pool; app: Pool }> {
  const url = new URL(ADMIN);
  const nome = url.pathname.slice(1);
  const manut = new URL(ADMIN);
  manut.pathname = "/postgres";
  const c = new Client({ connectionString: manut.toString() });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`);
  await c.query(`CREATE DATABASE ${nome}`);
  await c.end();

  await migrar(ADMIN);

  const admin = new Pool({ connectionString: ADMIN, max: 4 });
  const app = new Pool({ connectionString: APP, max: 20 });
  setPoolForTests(app);
  return { admin, app };
}

let seq = 0;
const cnpj = () => String(10_000_000_000_000 + Date.now() % 1_000_000 * 1000 + ++seq).slice(0, 14).padStart(14, "1");

export interface Cenario {
  empresaA: string;
  empresaB: string;
  usuarioA: string;
  usuarioB: string;
  cd: string;
  produto: string;
}

/** Dados mínimos: 2 empresas aprovadas, 1 CD, 1 produto liberado para venda. Inserido como admin (ignora RLS). */
export async function criarCenario(admin: Pool): Promise<Cenario> {
  const q = async (sql: string, p: unknown[] = []) => (await admin.query(sql, p)).rows[0];
  const empresaA = (await q(`INSERT INTO empresa (tipo, cnpj, razao_social, status) VALUES ('cliente',$1,'Farmácia A','aprovado') RETURNING id`, [cnpj()])).id;
  const empresaB = (await q(`INSERT INTO empresa (tipo, cnpj, razao_social, status) VALUES ('cliente',$1,'Farmácia B','aprovado') RETURNING id`, [cnpj()])).id;
  const usuarioA = (await q(`INSERT INTO usuario (email, hash_senha) VALUES ($1,'x') RETURNING id`, [`a${seq}@teste.br`])).id;
  const usuarioB = (await q(`INSERT INTO usuario (email, hash_senha) VALUES ($1,'x') RETURNING id`, [`b${seq}@teste.br`])).id;
  const cat = (await q(`INSERT INTO categoria (nome) VALUES ($1) RETURNING id`, [`Cat ${seq}`])).id;
  const produto = (await q(
    `INSERT INTO produto (sku, descricao, categoria_id, peso_g, altura_cm, largura_cm, comprimento_cm, liberado_venda)
     VALUES ($1,'Produto teste',$2,100,10,10,10,true) RETURNING id`, [`SKU${seq}`, cat])).id;
  const cd = (await q(`INSERT INTO centro_distribuicao (codigo, nome, cep, endereco) VALUES ($1,'CD Teste','60000000','Rua X') RETURNING id`, [`CD${seq}`])).id;
  return { empresaA, empresaB, usuarioA, usuarioB, cd, produto };
}

export async function criarLote(admin: Pool, c: Cenario, diasValidade: number, fisico: number): Promise<string> {
  const lote = (await admin.query(
    `INSERT INTO lote (produto_id, numero, validade) VALUES ($1, $2, current_date + $3::int) RETURNING id`,
    [c.produto, `L${++seq}`, diasValidade])).rows[0].id;
  const saldo = (await admin.query(
    `INSERT INTO saldo (cd_id, lote_id, fisico) VALUES ($1,$2,$3) RETURNING id`, [c.cd, lote, fisico])).rows[0].id;
  return saldo as string;
}

export async function criarPedidoRascunho(admin: Pool, c: Cenario, empresa: "A" | "B", quantidade: number, precoCentavos = 1000): Promise<string> {
  const empresaId = empresa === "A" ? c.empresaA : c.empresaB;
  const usuarioId = empresa === "A" ? c.usuarioA : c.usuarioB;
  const pedido = (await admin.query(
    `INSERT INTO pedido (empresa_id, usuario_id, cd_id, subtotal_centavos) VALUES ($1,$2,$3,$4) RETURNING id`,
    [empresaId, usuarioId, c.cd, quantidade * precoCentavos])).rows[0].id;
  await admin.query(
    `INSERT INTO pedido_item (pedido_id, empresa_id, produto_id, quantidade, preco_unitario_centavos) VALUES ($1,$2,$3,$4,$5)`,
    [pedido, empresaId, c.produto, quantidade, precoCentavos]);
  return pedido as string;
}

export const ctxCliente = (c: Cenario, empresa: "A" | "B"): ContextoRequisicao => ({
  tipo: "cliente",
  usuarioId: empresa === "A" ? c.usuarioA : c.usuarioB,
  empresaId: empresa === "A" ? c.empresaA : c.empresaB,
  perfil: "cliente_comprador",
});
