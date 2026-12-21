import { comSistema } from "@/server/db/pool";
import { assinarSessao, COOKIE_SESSAO } from "@/server/auth/sessao";
import { lerJson, responderErro } from "@/server/http";

/**
 * LOGIN DE TESTE — só existe com ALLOW_DEV_LOGIN=true.
 * Entra como um dos usuários de demonstração criados pelo `npm run db:seed`.
 * Deve ser REMOVIDO quando o login real (senha + MFA) for implementado.
 */
const USUARIOS_DEMO: Record<string, string> = {
  cliente: "ana@farmaciaexemplo.com.br",
  altis: "carla@altispharma.com.br",
};

export async function POST(req: Request) {
  if (process.env.ALLOW_DEV_LOGIN !== "true") return Response.json({ erro: "Indisponível" }, { status: 404 });
  try {
    const { perfil } = await lerJson(req);
    const email = USUARIOS_DEMO[String(perfil)];
    if (!email) return Response.json({ erro: "Perfil inválido" }, { status: 400 });
    const usuario = await comSistema(async (db) =>
      (await db.query<{ id: string }>(`SELECT id FROM usuario WHERE email = $1 AND ativo`, [email])).rows[0],
    );
    if (!usuario) return Response.json({ erro: "Usuário de demonstração não existe. Rode npm run db:seed." }, { status: 404 });

    const seguro = new URL(req.url).protocol === "https:";
    const res = Response.json({ ok: true, destino: perfil === "altis" ? "/admin" : "/portal" });
    res.headers.append(
      "Set-Cookie",
      `${COOKIE_SESSAO}=${assinarSessao(usuario.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800${seguro ? "; Secure" : ""}`,
    );
    return res;
  } catch (e) {
    return responderErro(e);
  }
}
