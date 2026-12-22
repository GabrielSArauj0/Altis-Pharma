import { obterContexto } from "@/server/auth/sessao";
import { concederAcessoInterno, listarUsuariosInternos, revogarAcessoInterno } from "@/server/admin/usuarios-internos";
import { lerJson, responderErro } from "@/server/http";

export async function GET(req: Request) {
  try { return Response.json(await listarUsuariosInternos(await obterContexto(req))); }
  catch (e) { return responderErro(e); }
}

export async function POST(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const body = await lerJson(req);
    await concederAcessoInterno(ctx, String(body.email ?? ""), String(body.perfil ?? "interno"));
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) { return responderErro(e); }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await obterContexto(req);
    const body = await lerJson(req);
    return Response.json(await revogarAcessoInterno(ctx, String(body.usuarioId ?? "")));
  } catch (e) { return responderErro(e); }
}
