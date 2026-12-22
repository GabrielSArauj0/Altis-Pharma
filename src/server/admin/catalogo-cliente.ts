import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { listarCatalogoClienteComoAdmin, type ProdutoCliente } from "../catalogo/catalogo";

export interface EmpresaClienteAdmin { id: string; razaoSocial: string; email: string | null; status: string; }

function validar(ctx: ContextoRequisicao) {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  exigirPermissaoInterna(ctx, "cliente.aprovar");
}

export async function listarEmpresasClienteAdmin(ctx: ContextoRequisicao): Promise<EmpresaClienteAdmin[]> {
  validar(ctx);
  return comContexto(ctx, async (db) => (await db.query<EmpresaClienteAdmin>(
    `SELECT id, razao_social AS "razaoSocial", email_contato AS email, status::text
       FROM empresa WHERE tipo = 'cliente' AND status = 'aprovado' ORDER BY razao_social`,
  )).rows);
}

export async function listarCatalogoDaEmpresa(ctx: ContextoRequisicao, empresaId: string): Promise<{ empresa: EmpresaClienteAdmin; produtos: ProdutoCliente[] }> {
  validar(ctx);
  const empresa = await comContexto(ctx, async (db) => (await db.query<EmpresaClienteAdmin>(
      `SELECT id, razao_social AS "razaoSocial", email_contato AS email, status::text FROM empresa WHERE id = $1 AND tipo = 'cliente'`, [empresaId],
    )).rows[0]);
  if (!empresa) throw new AcessoNegadoError("Cliente não encontrado");
  return { empresa, produtos: await listarCatalogoClienteComoAdmin(ctx, empresaId) };
}
