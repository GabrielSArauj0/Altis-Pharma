import { randomBytes } from "node:crypto";
import { comSistema } from "@/server/db/pool";
import { assinarSessao, COOKIE_SESSAO } from "@/server/auth/sessao";
import { lerJson } from "@/server/http";

export async function POST(req: Request) {
  try {
    const { firebaseToken } = await lerJson(req);
    const apiKey = process.env.FIREBASE_WEB_API_KEY;
    if (!apiKey || typeof firebaseToken !== "string") return Response.json({ erro: "Sessão Google ausente." }, { status: 401 });
    const validacao = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: firebaseToken }), cache: "no-store",
    });
    if (!validacao.ok) return Response.json({ erro: "Sessão Google inválida ou expirada. Entre novamente." }, { status: 401 });
    const identidade = await validacao.json() as { users?: Array<{ localId: string; email?: string; emailVerified?: boolean }> };
    const googleUser = identidade.users?.[0];
    if (!googleUser?.localId || !googleUser.email || !googleUser.emailVerified) {
      return Response.json({ erro: "Use uma conta Google com e-mail verificado." }, { status: 401 });
    }
    const email = googleUser.email.trim().toLowerCase();
    const emailAdmin = process.env.ALTIS_ADMIN_EMAIL?.trim().toLowerCase();
    if (emailAdmin && email === emailAdmin) {
      const usuarioAdmin = await comSistema(async (db) => {
        let usuario = (await db.query<{ id: string; firebase_uid: string | null; ativo: boolean }>(
          `SELECT id, firebase_uid, ativo FROM usuario WHERE email = $1 FOR UPDATE`, [email],
        )).rows[0];
        if (usuario && (!usuario.ativo || (usuario.firebase_uid && usuario.firebase_uid !== googleUser.localId))) return null;
        if (!usuario) {
          usuario = (await db.query<{ id: string; firebase_uid: string | null; ativo: boolean }>(
            `INSERT INTO usuario (email, hash_senha, firebase_uid) VALUES ($1,$2,$3)
             RETURNING id, firebase_uid, ativo`,
            [email, `firebase:${randomBytes(32).toString("hex")}`, googleUser.localId],
          )).rows[0];
        } else if (!usuario.firebase_uid) {
          await db.query(`UPDATE usuario SET firebase_uid = $2 WHERE id = $1`, [usuario.id, googleUser.localId]);
        }
        const adminUser = usuario;
        if (!adminUser) return null;
        return adminUser.id;
      });
      if (!usuarioAdmin) return Response.json({ erro: "Esta conta não pode acessar o painel Altis." }, { status: 403 });
      const seguro = new URL(req.url).protocol === "https:";
      const resposta = Response.json({ destino: "/admin" });
      resposta.headers.append("Set-Cookie", `${COOKIE_SESSAO}=${assinarSessao(usuarioAdmin)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800${seguro ? "; Secure" : ""}`);
      return resposta;
    }
    const usuario = await comSistema(async (db) => {
      const encontrado = (await db.query<{ id: string; firebase_uid: string | null }>(
      `SELECT u.id, u.firebase_uid
         FROM usuario u
       WHERE u.email = lower($1) AND u.ativo
         AND EXISTS (
           SELECT 1 FROM vinculo_usuario_empresa v
           JOIN empresa e ON e.id = v.empresa_id
           WHERE v.usuario_id = u.id AND v.ativo AND e.tipo = 'cliente' AND e.status = 'aprovado'
         )
       LIMIT 1`, [googleUser.email],
      )).rows[0];
      if (!encontrado || (encontrado.firebase_uid && encontrado.firebase_uid !== googleUser.localId)) return null;
      await db.query(`UPDATE usuario SET firebase_uid = $2 WHERE id = $1 AND firebase_uid IS NULL`, [encontrado.id, googleUser.localId]);
      return encontrado;
    });
    if (!usuario) {
      const pendente = await comSistema(async (db) => (await db.query(
        `SELECT 1 FROM usuario u
         JOIN vinculo_usuario_empresa v ON v.usuario_id = u.id AND v.ativo
         JOIN empresa e ON e.id = v.empresa_id
         WHERE u.email = lower($1) AND u.ativo AND e.tipo = 'cliente' AND e.status <> 'aprovado'
         LIMIT 1`, [googleUser.email],
      )).rowCount);
      if (pendente) return Response.json({ erro: "O cadastro da sua empresa ainda está aguardando aprovação da Altis." }, { status: 403 });
      return Response.json({ erro: "Ainda não encontramos uma empresa aprovada para esta conta Google. Solicite o cadastro primeiro." }, { status: 404 });
    }
    const seguro = new URL(req.url).protocol === "https:";
    const resposta = Response.json({ destino: "/portal" });
    resposta.headers.append("Set-Cookie", `${COOKIE_SESSAO}=${assinarSessao(usuario.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800${seguro ? "; Secure" : ""}`);
    return resposta;
  } catch {
    return Response.json({ erro: "Não foi possível concluir o login Google." }, { status: 500 });
  }
}
