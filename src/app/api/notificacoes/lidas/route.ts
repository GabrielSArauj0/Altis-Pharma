import { obterContexto } from "@/server/auth/sessao";
import { marcarNotificacoesLidas } from "@/server/ofertas/ofertas";
import { responderErro } from "@/server/http";

export async function POST(req: Request) {
  try {
    await marcarNotificacoesLidas(await obterContexto(req));
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
