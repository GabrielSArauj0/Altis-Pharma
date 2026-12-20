import type { ContextoRequisicao, PermissaoInterna, PerfilCliente } from "../db/pool";

export class AcessoNegadoError extends Error {
  readonly status = 403;
  constructor(motivo = "Acesso negado") {
    super(motivo);
  }
}

/** Ação interna: exige usuário da Altis com a permissão específica. */
export function exigirPermissaoInterna(ctx: ContextoRequisicao, permissao: PermissaoInterna): void {
  if (ctx.tipo !== "interno" || !ctx.permissoes.has(permissao)) {
    throw new AcessoNegadoError(`Permissão necessária: ${permissao}`);
  }
}

const PODE_COMPRAR: ReadonlySet<PerfilCliente> = new Set(["cliente_admin", "cliente_comprador"]);

/** Ação de cliente que cria ou confirma pedido. */
export function exigirPodeComprar(ctx: ContextoRequisicao): asserts ctx is Extract<ContextoRequisicao, { tipo: "cliente" }> {
  if (ctx.tipo !== "cliente" || !PODE_COMPRAR.has(ctx.perfil)) {
    throw new AcessoNegadoError("Seu perfil não pode criar pedidos");
  }
}
