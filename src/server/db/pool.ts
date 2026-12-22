import { Pool, type PoolClient } from "pg";

/**
 * Contexto de quem faz a requisição. É montado no servidor a partir da sessão
 * autenticada — NUNCA a partir de parâmetros enviados pelo navegador.
 */
export type ContextoRequisicao =
  | { tipo: "cliente"; usuarioId: string; empresaId: string; perfil: PerfilCliente }
  | { tipo: "interno"; usuarioId: string; permissoes: ReadonlySet<PermissaoInterna> };

export type PerfilCliente = "cliente_admin" | "cliente_comprador" | "cliente_financeiro" | "cliente_consulta";

export type PermissaoInterna =
  | "estoque.ajustar"
  | "estoque.transferir"
  | "produto.liberar_venda"
  | "cliente.aprovar"
  | "pedido.aprovar"
  | "pedido.cancelar"
  | "auditoria.ler"
  | "pagamento.confirmar"
  | "oferta.publicar"
  | "usuario.administrar";

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL não definida");
    pool = new Pool({ connectionString, max: Number(process.env.DB_POOL_MAX ?? 20) });
  }
  return pool;
}

export function setPoolForTests(p: Pool) {
  pool = p;
}

/**
 * Executa `fn` numa transação com o contexto da empresa aplicado ao Postgres.
 * O RLS usa esses valores como segunda barreira: mesmo que um serviço esqueça
 * um filtro por empresa_id, o banco não devolve dados de outra empresa.
 *
 * `set_config(..., true)` vale só para a transação atual, então a conexão volta
 * limpa para o pool.
 */
export async function comContexto<T>(ctx: ContextoRequisicao, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT set_config('app.usuario_id', $1, true),
              set_config('app.empresa_id', $2, true),
              set_config('app.interno', $3, true)`,
      [ctx.usuarioId, ctx.tipo === "cliente" ? ctx.empresaId : "", ctx.tipo === "interno" ? "true" : "false"],
    );
    const resultado = await fn(client);
    await client.query("COMMIT");
    return resultado;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Contexto do próprio sistema, para operações sem usuário logado que precisam
 * passar pelo RLS: carregar a sessão e receber uma solicitação de cadastro.
 * Use só em funções de servidor revisadas; nunca exponha diretamente a uma rota.
 */
export function comSistema<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  return comContexto({ tipo: "interno", usuarioId: "", permissoes: new Set() }, fn);
}
