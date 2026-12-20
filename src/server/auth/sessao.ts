import type { ContextoRequisicao } from "../db/pool";

export class NaoAutenticadoError extends Error {
  readonly status = 401;
  constructor() {
    super("Não autenticado");
  }
}

/**
 * Monta o contexto da requisição a partir da sessão no servidor.
 *
 * PONTO DE INTEGRAÇÃO (Fase 1): ligar ao provedor de autenticação escolhido
 * (ex.: Auth.js, Clerk, Cognito ou solução própria com Argon2id + MFA).
 * Requisitos:
 *   - cookie de sessão Secure, HttpOnly, SameSite=Lax ou Strict;
 *   - empresaId e perfil lidos do banco (vinculo_usuario_empresa), nunca do corpo
 *     da requisição ou de parâmetros de URL;
 *   - usuário desativado ou vínculo inativo perde acesso na próxima requisição.
 */
export async function obterContexto(_req: Request): Promise<ContextoRequisicao> {
  throw new NaoAutenticadoError();
}
