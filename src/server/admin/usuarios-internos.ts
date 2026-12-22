import { randomBytes } from "node:crypto";
import { comContexto, type ContextoRequisicao } from "../db/pool";
import { AcessoNegadoError, exigirPermissaoInterna } from "../auth/permissoes";
import { EntradaInvalidaError } from "../util";

export interface UsuarioInterno { usuarioId: string; email: string; perfil: "superadmin" | "interno" | "tecnico"; ativo: boolean }

export async function listarUsuariosInternos(ctx: ContextoRequisicao): Promise<UsuarioInterno[]> {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  exigirPermissaoInterna(ctx, "usuario.administrar");
  return comContexto(ctx, async (db) => (await db.query<UsuarioInterno>(
    `SELECT u.id AS "usuarioId", u.email, a.perfil, a.ativo
       FROM usuario u JOIN usuario_acesso_interno a ON a.usuario_id = u.id
      ORDER BY a.perfil, u.email`,
  )).rows);
}

export async function concederAcessoInterno(ctx: ContextoRequisicao, emailEntrada: string, perfilEntrada: string) {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  exigirPermissaoInterna(ctx, "usuario.administrar");
  const email = emailEntrada.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new EntradaInvalidaError("Informe um e-mail válido.");
  if (perfilEntrada !== "interno" && perfilEntrada !== "tecnico") throw new EntradaInvalidaError("Perfil inválido.");
  return comContexto(ctx, async (db) => {
    const usuario = (await db.query<{ id: string }>(
      `INSERT INTO usuario (email, hash_senha) VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET ativo = usuario.ativo RETURNING id`,
      [email, `google-managed:${randomBytes(32).toString("hex")}`],
    )).rows[0];
    if (!usuario) throw new Error("Não foi possível criar o usuário.");
    await db.query(
      `INSERT INTO usuario_acesso_interno (usuario_id, perfil, ativo, criado_por) VALUES ($1,$2,true,$3)
       ON CONFLICT (usuario_id) DO UPDATE SET perfil = EXCLUDED.perfil, ativo = true, criado_por = EXCLUDED.criado_por`,
      [usuario.id, perfilEntrada, ctx.usuarioId],
    );
    return { ok: true };
  });
}

export async function revogarAcessoInterno(ctx: ContextoRequisicao, usuarioId: string) {
  if (ctx.tipo !== "interno") throw new AcessoNegadoError();
  exigirPermissaoInterna(ctx, "usuario.administrar");
  if (!/^[0-9a-f-]{36}$/i.test(usuarioId) || usuarioId === ctx.usuarioId) throw new EntradaInvalidaError("Não é possível revogar este acesso.");
  return comContexto(ctx, async (db) => {
    await db.query(`UPDATE usuario_acesso_interno SET ativo = false WHERE usuario_id = $1 AND perfil <> 'superadmin'`, [usuarioId]);
    return { ok: true };
  });
}
