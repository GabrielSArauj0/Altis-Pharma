import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { comSistema, type ContextoRequisicao, type PerfilCliente, type PermissaoInterna } from "../db/pool";

export const COOKIE_SESSAO = "altis_sessao";

export class NaoAutenticadoError extends Error {
  readonly status = 401;
  constructor() {
    super("Não autenticado");
  }
}

function segredo(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET ausente ou curto (mínimo 32 caracteres)");
  return s;
}

/** Valor do cookie: id do usuário + assinatura HMAC, para não aceitar cookie forjado. */
export function assinarSessao(usuarioId: string): string {
  const sig = createHmac("sha256", segredo()).update(usuarioId).digest("base64url");
  return `${usuarioId}.${sig}`;
}

export function verificarSessao(valor: string | undefined): string | null {
  if (!valor) return null;
  const i = valor.lastIndexOf(".");
  if (i <= 0) return null;
  const usuarioId = valor.slice(0, i);
  const recebida = Buffer.from(valor.slice(i + 1));
  const esperada = Buffer.from(createHmac("sha256", segredo()).update(usuarioId).digest("base64url"));
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return null;
  return usuarioId;
}

const PERMISSOES_POR_PERFIL: Record<string, PermissaoInterna[]> = {
  superadmin: [
    "estoque.ajustar", "estoque.transferir", "produto.liberar_venda", "cliente.aprovar",
    "pedido.aprovar", "pedido.cancelar", "auditoria.ler", "pagamento.confirmar", "oferta.publicar", "usuario.administrar",
  ],
  tecnico: ["produto.liberar_venda", "auditoria.ler"],
  interno: ["estoque.ajustar", "estoque.transferir", "cliente.aprovar", "pedido.aprovar", "pedido.cancelar", "pagamento.confirmar", "oferta.publicar"],
};

/**
 * Lê o vínculo do usuário no banco a cada requisição: usuário desativado ou
 * vínculo removido perde o acesso na hora, sem esperar o cookie expirar.
 */
export async function contextoDoUsuario(usuarioId: string): Promise<ContextoRequisicao | null> {
  return comSistema(async (db) => {
    const acessoInterno = (await db.query<{ perfil: string }>(
      `SELECT a.perfil FROM usuario_acesso_interno a JOIN usuario u ON u.id = a.usuario_id
        WHERE a.usuario_id = $1 AND a.ativo AND u.ativo`, [usuarioId],
    )).rows[0];
    if (acessoInterno) {
      return { tipo: "interno", usuarioId, permissoes: new Set(PERMISSOES_POR_PERFIL[acessoInterno.perfil] ?? []) };
    }
    const { rows } = await db.query<{ empresa_id: string; perfil: string }>(
      `SELECT v.empresa_id, v.perfil::text
         FROM usuario u JOIN vinculo_usuario_empresa v ON v.usuario_id = u.id AND v.ativo
         JOIN empresa e ON e.id = v.empresa_id
        WHERE u.id = $1 AND u.ativo AND e.tipo = 'cliente' AND e.status = 'aprovado'
        LIMIT 1`,
      [usuarioId],
    );
    const v = rows[0];
    if (!v) return null;
    return { tipo: "cliente", usuarioId, empresaId: v.empresa_id, perfil: v.perfil as PerfilCliente };
  });
}

export async function obterContextoOpcional(): Promise<ContextoRequisicao | null> {
  const valor = (await cookies()).get(COOKIE_SESSAO)?.value;
  const usuarioId = verificarSessao(valor);
  if (!usuarioId) return null;
  return contextoDoUsuario(usuarioId);
}

/**
 * Contexto da requisição a partir do cookie de sessão.
 *
 * O cookie é criado pela autenticação Google/Firebase; esta função valida o
 * vínculo persistido e as permissões atuais em cada requisição.
 */
export async function obterContexto(_req?: Request): Promise<ContextoRequisicao> {
  const ctx = await obterContextoOpcional();
  if (!ctx) throw new NaoAutenticadoError();
  return ctx;
}
